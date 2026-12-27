import { useEffect, useState } from "react";
import { Copy, Search, Trash2 } from "lucide-react";
import { clockTime, dayName, plural, wordCount } from "../lib/format";
import { request } from "../lib/backend";
import { useApp, notify } from "../store";
import type { HistoryItem } from "../types";
import { Button, Empty, Modal, useAction } from "../components/ui";
import { AppIcon } from "../components/AppIcon";

const sources: Record<string, string> = {
  whisper: "Whisper",
  moonshine: "Moonshine",
  parakeet: "Parakeet",
  nemotron: "Nemotron",
  cohere: "Cohere Nano",
  compact: "Parakeet 110M",
};
export function HistoryPage() {
  const [query, setQuery] = useState(""),
    [items, setItems] = useState<HistoryItem[]>([]),
    [total, setTotal] = useState(0),
    [offset, setOffset] = useState(0),
    [previous, setPrevious] = useState<number[]>([]),
    [clear, setClear] = useState(false),
    [detail, setDetail] = useState<HistoryItem | null>(null),
    [revision, setRevision] = useState(0);
  const action = useAction();
  const limit = useApp((s) => s.settings?.max_history ?? 0);
  // A dictation finished while this page is open belongs in the list.
  const newest = useApp((s) => s.runtime?.latestText ?? "");
  useEffect(() => {
    if (offset && offset >= total) {
      setOffset(0);
      setPrevious([]);
    }
  }, [offset, total]);
  useEffect(() => {
    let alive = true;
    const timeout = setTimeout(() => {
      void request<{ items: HistoryItem[]; total: number }>("history.list", {
        query,
        offset,
      })
        .then((result) => {
          if (alive) {
            setItems(result.items);
            setTotal(result.total);
          }
        })
        .catch((error) => {
          if (alive) notify(String(error));
        });
    }, 180);
    return () => {
      alive = false;
      clearTimeout(timeout);
    };
  }, [query, offset, revision, newest]);
  const copy = async (item: HistoryItem) => {
    const full = item.truncated
      ? await action.run<HistoryItem>("history.item", { id: item.id })
      : item;
    if (full && (await action.run("clipboard.copy", { text: full.text })))
      notify("Text copied.");
  };
  const now = Date.now() / 1000;
  const days: { name: string; items: HistoryItem[] }[] = [];
  for (const item of items) {
    const at = Date.parse(item.created_at) / 1000;
    const name = Number.isFinite(at) ? dayName(at, now) : "Earlier";
    if (days.at(-1)?.name === name) days.at(-1)!.items.push(item);
    else days.push({ name, items: [item] });
  }
  return (
    <section>
      <header className="page-heading">
        <h1>History</h1>
        <Button
          tone="ghost"
          disabled={action.pending || (!total && !query)}
          onClick={() => setClear(true)}
        >
          <Trash2 size={16} />
          Clear history
        </Button>
      </header>
      <div className="search-field">
        <Search size={18} />
        <input
          type="search"
          aria-label="Search history"
          placeholder="Search everything you've said"
          value={query}
          onChange={(e) => {
            setOffset(0);
            setPrevious([]);
            setQuery(e.target.value);
          }}
        />
      </div>
      {!limit && (
        <p className="notice">
          New transcripts are not being saved. Existing history stays until you
          clear it.
        </p>
      )}
      {days.map((day) => (
        <section className="history-day" key={day.name}>
          <h2>{day.name}</h2>
          {day.items.map((item) => (
            <article className="history-item" key={item.id}>
              <time dateTime={item.created_at}>
                {Number.isFinite(Date.parse(item.created_at))
                  ? clockTime(Date.parse(item.created_at) / 1000)
                  : ""}
              </time>
              <div>
                <p>
                  <Highlighted text={item.text} query={query} />
                  {item.truncated && "…"}
                </p>
                <small className="numeric">
                  {item.app && (
                    <>
                      <AppIcon name={item.app} size={14} />
                      {item.app},{" "}
                    </>
                  )}
                  {!item.truncated &&
                    `${plural(wordCount(item.text), "word")} in `}
                  {Math.round(item.duration_seconds)} s with{" "}
                  {sources[item.source] ?? item.source}
                </small>
                {item.truncated && (
                  <Button
                    disabled={action.pending}
                    onClick={async () => {
                      const full = await action.run<HistoryItem>(
                        "history.item",
                        { id: item.id },
                      );
                      if (full) setDetail(full);
                    }}
                  >
                    Show full transcript
                  </Button>
                )}
              </div>
              <div className="row-actions">
                <Button
                  disabled={action.pending}
                  onClick={() => void copy(item)}
                >
                  <Copy size={15} />
                  Copy
                </Button>
                <Button
                  tone="ghost"
                  aria-label="Delete transcript"
                  title="Delete transcript"
                  disabled={action.pending}
                  onClick={async () => {
                    if (await action.run("history.delete", { id: item.id }))
                      setRevision((r) => r + 1);
                  }}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </article>
          ))}
        </section>
      ))}
      {!items.length && (
        <Empty title={query ? "No matching transcripts" : "Nothing said yet"}>
          {query
            ? "Try a shorter word, or clear the search."
            : "Everything you dictate is kept here, on this computer only."}
        </Empty>
      )}
      {(offset > 0 || offset + items.length < total) && (
        <div className="pagination">
          <Button
            disabled={!offset}
            onClick={() => {
              setOffset(previous.at(-1) ?? 0);
              setPrevious(previous.slice(0, -1));
            }}
          >
            Newer
          </Button>
          <span className="numeric">
            {offset + 1}–{Math.min(offset + items.length, total)} of {total}
          </span>
          <Button
            disabled={!items.length || offset + items.length >= total}
            onClick={() => {
              setPrevious([...previous, offset]);
              setOffset(offset + items.length);
            }}
          >
            Older
          </Button>
        </div>
      )}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title="Saved transcript"
        description="The complete transcript stored on this device."
      >
        <p className="transcript-text full">{detail?.text}</p>
      </Modal>
      <Modal
        open={clear}
        onClose={() => setClear(false)}
        title="Clear saved transcripts?"
        description="This removes transcript history from this computer. Your tasks, settings, and models are kept."
      >
        <div className="button-row">
          <Button
            tone="danger"
            disabled={action.pending}
            onClick={async () => {
              if (await action.run("history.clear")) {
                setClear(false);
                setOffset(0);
                setRevision((r) => r + 1);
              }
            }}
          >
            Clear history
          </Button>
          <Button onClick={() => setClear(false)}>Cancel</Button>
        </div>
      </Modal>
    </section>
  );
}

function Highlighted({ text, query }: { text: string; query: string }) {
  const wanted = query.trim().toLowerCase();
  const at = wanted ? text.toLowerCase().indexOf(wanted) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + wanted.length)}</mark>
      {text.slice(at + wanted.length)}
    </>
  );
}
