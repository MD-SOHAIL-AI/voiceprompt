import { CircuitBoard, Cpu, X } from "lucide-react";
import { differences } from "../lib/differences";
import { useApp } from "../store";
import type { Comparison } from "../types";
import { Button, useAction } from "./ui";

const names = {
  cpu: "Processor",
  full: "Graphics",
  careful: "Graphics, careful way",
};

/** Lets this laptop show whether its graphics chip hears what the processor hears. */
export function DeviceCompare() {
  const action = useAction();
  const comparison = useApp((s) => s.runtime?.comparison);
  const working = useApp((s) => s.runtime?.working ?? false);
  const recent = useApp((s) => s.runtime?.canRetryRecent ?? false);
  const note = useApp((s) => s.runtime?.speechNote);
  const running = comparison?.state === "running";
  return (
    <div className="compare">
      {note && !comparison && (
        <p className="compare-note" role="status">
          {note}.
        </p>
      )}
      {comparison && <Result comparison={comparison} />}
      <div className="compare-actions">
        {running ? (
          <Button onClick={() => void action.run("record.cancel")}>
            Stop the test
          </Button>
        ) : (
          <Button
            disabled={working || action.pending}
            onClick={() => void action.run("models.compare")}
          >
            <CircuitBoard size={16} />
            {comparison ? "Test again" : "Test both on this computer"}
          </Button>
        )}
        {comparison && !running && (
          <Button
            tone="ghost"
            onClick={() => void action.run("models.compare.dismiss")}
          >
            <X size={16} />
            Close
          </Button>
        )}
      </div>
      {!comparison && (
        <small>
          {recent
            ? "Both read your last recording, and you see which words differ. "
            : "Both read a short sample, or your last recording if you make one first. "}
          It takes a minute or two, and nothing leaves your computer.
        </small>
      )}
    </div>
  );
}

function Result({ comparison }: { comparison: Comparison }) {
  const { rows, state, step, message, seconds, source } = comparison;
  const right = rows.find((row) => row.way === "cpu")?.text ?? "";
  const slowest = Math.max(...rows.map((row) => row.seconds), 0.1);
  return (
    <div className="compare-result" aria-live="polite">
      <p className="compare-verdict">{state === "running" ? step : message}</p>
      <ul>
        {rows.map((row) => (
          <li key={row.way} data-way={row.way}>
            <header>
              {row.way === "cpu" ? (
                <Cpu size={18} />
              ) : (
                <CircuitBoard size={18} />
              )}
              <strong>{names[row.way]}</strong>
              <span>
                {row.problem
                  ? "Stopped"
                  : `${row.seconds.toFixed(1)} s for ${Math.round(seconds)} s of ${source === "sample" ? "the sample" : "your voice"}`}
              </span>
            </header>
            <i
              style={{ transform: `scaleX(${row.seconds / slowest})` }}
              aria-hidden="true"
            />
            {row.problem ? (
              <p>{row.problem}</p>
            ) : (
              <p>
                {row.way === "cpu"
                  ? row.text || "It heard no words."
                  : differences(right, row.text).map((piece, i) =>
                      piece.other ? (
                        <mark key={i}>{piece.text} </mark>
                      ) : (
                        <span key={i}>{piece.text} </span>
                      ),
                    )}
              </p>
            )}
            {row.way !== "cpu" && !row.problem && (
              <small>
                {row.wrong === 0
                  ? "Every word is the same."
                  : `${row.wrong} ${row.wrong === 1 ? "word differs" : "words differ"} from the processor.`}
              </small>
            )}
          </li>
        ))}
        {state === "running" && rows.length < 2 && (
          <li className="compare-waiting" aria-hidden="true">
            <span />
          </li>
        )}
      </ul>
    </div>
  );
}
