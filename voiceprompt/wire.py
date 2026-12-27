"""One open connection to a cloud provider, ready before it is needed.

Reaching a far server takes several round trips before the first sound can
leave. Those happen while the person is still speaking, and a provider that
takes plain sound gets it as it is spoken, so that letting go of the key only
leaves the wait for the words.
"""
from __future__ import annotations

import http.client
import io
import queue
import select
import socket
import ssl
import threading
import time
import urllib.error
import urllib.request

MOST = 4_000_000  # Bytes of an answer that are worth reading.
IDLE = 45  # Seconds after which a server has probably hung up.
BROKEN = (OSError, http.client.HTTPException, ValueError, AttributeError)  # The last two: closed from another thread.

_context: ssl.SSLContext | None = None
_context_lock = threading.Lock()


def tls() -> ssl.SSLContext:
    """Reading Windows' certificates takes a while, so it happens once."""
    global _context
    with _context_lock:
        if _context is None:
            _context = ssl.create_default_context()
        return _context


def direct(host: str) -> bool:
    """False when this computer reaches the internet through a proxy."""
    return not urllib.request.getproxies().get("https") or bool(urllib.request.proxy_bypass(host))


class Line:
    """Sends requests to one host over one connection. Redirects are refused."""

    def __init__(self, host: str, *, connect=None):
        self.host = host
        self._connect = connect or (lambda timeout: http.client.HTTPSConnection(host, timeout=timeout, context=tls()))
        self._connection: http.client.HTTPConnection | None = None
        self._last = 0.0
        self.lock = threading.Lock()

    def warm(self) -> None:
        """Connect in the background. It sends nothing."""
        threading.Thread(target=self._warm, name="cloud-connect", daemon=True).start()

    def _warm(self) -> None:
        if self.lock.acquire(blocking=False):
            try:
                self.ready(10)
            except BROKEN:
                self.close()  # The request itself will say what is wrong.
            finally:
                self.lock.release()

    def ready(self, timeout: float) -> tuple[http.client.HTTPConnection, bool]:
        """An open connection, and whether it was open before. Hold the lock."""
        connection = self._connection
        if connection is not None and connection.sock is not None:
            if time.monotonic() - self._last < IDLE and not select.select([connection.sock], [], [], 0)[0]:
                connection.sock.settimeout(timeout)
                return connection, True
            self.close()
        connection = self._connect(timeout)
        connection.connect()
        connection.sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self._connection, self._last = connection, time.monotonic()
        return connection, False

    def read(self, connection: http.client.HTTPConnection, url: str):
        reply = connection.getresponse()
        raw = reply.read(MOST)
        self._last = time.monotonic()
        if not reply.isclosed() or reply.will_close:
            self.close()
        if reply.status >= 300:
            raise urllib.error.HTTPError(url, reply.status, "refused", reply.headers, io.BytesIO(raw))
        return reply.status, dict(reply.headers), raw

    def __call__(self, request: urllib.request.Request, timeout: float):
        end = time.monotonic() + timeout
        with self.lock:
            while True:
                connection, old = self.ready(max(0.5, end - time.monotonic()))
                try:
                    connection.request(request.get_method(), request.selector, request.data, dict(request.header_items()))
                    return self.read(connection, request.full_url)
                except urllib.error.HTTPError:
                    raise
                except BROKEN as exc:
                    self.close()
                    # The server may have hung up while nobody was talking.
                    if not old or isinstance(exc, TimeoutError):
                        raise
                except BaseException:
                    self.close()
                    raise

    def hang_up(self) -> None:
        """End whatever is going on, from any thread."""
        connection = self._connection
        sock = connection.sock if connection is not None else None
        if sock is not None:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except BROKEN:
                pass

    def close(self) -> None:
        connection, self._connection = self._connection, None
        if connection is not None:
            try:
                connection.close()
            except BROKEN:
                pass


class Upload:
    """One request whose body is still being spoken."""

    def __init__(self, line: Line, request: urllib.request.Request, before: bytes = b"", after: bytes = b""):
        self._line, self._request, self._before, self._after = line, request, before, after
        self._waiting: queue.SimpleQueue[bytes | None] = queue.SimpleQueue()
        self._done = threading.Event()
        self._dropped = False
        self._answer = None
        self._error: BaseException | None = None
        threading.Thread(target=self._run, name="cloud-upload", daemon=True).start()

    def add(self, data: bytes) -> None:
        if data:
            self._waiting.put(data)

    def end(self) -> None:
        self._waiting.put(None)

    def result(self, timeout: float):
        if not self._done.wait(timeout):
            self.drop()
            raise TimeoutError
        if self._error is not None:
            raise self._error
        return self._answer

    def drop(self) -> None:
        """Stop. A request that is not finished gets no answer and no charge."""
        self._dropped = True
        self._waiting.put(None)
        if not self._done.is_set():
            self._line.hang_up()

    @property
    def failed(self) -> bool:
        return self._error is not None

    def _run(self) -> None:
        line = self._line
        try:
            with line.lock:
                if self._dropped:
                    raise ConnectionAbortedError
                connection, _ = line.ready(20)
                try:
                    connection.putrequest("POST", self._request.selector)
                    for name, value in {**dict(self._request.header_items()), "Transfer-Encoding": "chunked"}.items():
                        connection.putheader(name, value)
                    connection.endheaders()
                    self._speak(connection)
                    connection.sock.settimeout(60)
                    self._answer = line.read(connection, self._request.full_url)
                except urllib.error.HTTPError:
                    raise
                except BaseException:
                    line.close()
                    raise
        except BaseException as exc:
            self._error = exc
        finally:
            self._done.set()

    def _speak(self, connection) -> None:
        def send(data):
            if data:
                connection.send(b"%x\r\n%b\r\n" % (len(data), data))
        try:
            send(self._before)
            while (data := self._waiting.get()) is not None:
                if self._dropped:
                    raise ConnectionAbortedError
                send(data)
            if self._dropped:
                raise ConnectionAbortedError
            send(self._after)
            connection.send(b"0\r\n\r\n")
        except (BrokenPipeError, ConnectionResetError):
            pass  # The server answered early, and its answer says why.
