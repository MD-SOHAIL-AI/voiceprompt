// Asks the main page of a running app how it is, over the inspector, and leaves.
// Usage: node page-state.cjs <port> state|prepare|break|larger|normal
const [, , port, step = "state"] = process.argv;
const inspect = `http://127.0.0.1:${port}/json`;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function target() {
  for (let i = 0; i < 40; i++) {
    const pages = await fetch(inspect)
      .then((answer) => answer.json())
      .catch(() => []);
    const main = pages.find(
      (page) => page.type === "page" && !page.url.includes("surface=island"),
    );
    if (main) return main;
    await pause(300);
  }
  throw new Error("The main page is not there");
}
const steps = {
  prepare: `(() => {
    localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify({
      version: 2, theme: "aurora", followWindows: false, dayTheme: "metro",
      islandTheme: "same", motion: "full", islandEnabled: true,
      islandPinned: true, islandTransparency: 0 }));
    setTimeout(() => location.reload(), 50);
    return {};
  })()`,
  // A fault in one part of the page, as a program error would cause it.
  break: `(() => {
    const fail = () => { throw new RangeError("made up for this check"); };
    Object.defineProperty(Intl.DateTimeFormat.prototype, "format", { get: fail });
    for (const name of ["toLocaleTimeString", "toLocaleDateString", "toLocaleString"])
      Date.prototype[name] = fail;
    [...document.querySelectorAll("nav button")]
      .find((button) => button.textContent.trim() === "History").click();
    return {};
  })()`,
  larger: `window.__TAURI_INTERNALS__.invoke("contents_size", { size: 1.15 })`,
  normal: `window.__TAURI_INTERNALS__.invoke("contents_size", { size: 1 })`,
  state: `(async () => {
    let frames = 0;
    const count = () => { frames++; requestAnimationFrame(count); };
    requestAnimationFrame(count);
    await new Promise((done) => setTimeout(done, 400));
    return {
      frames,
      hidden: document.hidden,
      parts: document.getElementById("root").childElementCount,
      zoom: devicePixelRatio,
      stopped: document.body.innerText.includes("This page stopped"),
    };
  })()`,
};
(async () => {
  const { webSocketDebuggerUrl } = await target();
  const socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = () => fail(new Error("The page did not answer"));
  });
  const answer = await new Promise((done, fail) => {
    setTimeout(() => fail(new Error("The page did not answer in time")), 8000);
    socket.onmessage = ({ data }) => {
      const value = JSON.parse(data);
      if (value.id === 1) done(value);
    };
    socket.send(
      JSON.stringify({
        id: 1,
        method: "Runtime.evaluate",
        params: {
          expression: steps[step],
          awaitPromise: true,
          returnByValue: true,
        },
      }),
    );
  });
  if (answer.error || answer.result.exceptionDetails)
    throw new Error(JSON.stringify(answer).slice(0, 400));
  console.log(JSON.stringify(answer.result.result.value));
  process.exit(0);
})().catch((error) => {
  console.error(String(error));
  process.exit(1);
});
