import { useEffect, useId, useRef, useState } from "react";
import { Keyboard, RotateCcw, X } from "lucide-react";
import { act } from "../lib/backend";
import { hotkeyName } from "../lib/format";
import { useRuntime } from "../lib/runtime";
import { useApp } from "../store";
import type { HotkeyRole } from "../types";
import { Button, Keys, useAction } from "./ui";

const usual = "right_ctrl";

/** Click it, press the keys, and they are kept. The engine reads the keyboard,
 * because Windows never tells a page about keys such as Win or Caps Lock. */
export function HotkeyField({
  role,
  label,
  hint,
  value: saved,
  disabled = false,
}: {
  role: HotkeyRole;
  label: string;
  hint?: string;
  value: string;
  disabled?: boolean;
}) {
  const action = useAction(),
    capture = useRuntime("hotkeyCapture"),
    recording = useApp((s) => s.runtime?.recording ?? false);
  // The engine confirms a moment later. Show the new key straight away.
  const [kept, setKept] = useState<string | null>(null);
  useEffect(() => setKept(null), [saved]);
  const value = kept ?? saved;
  const [mine, setMine] = useState(false),
    [offer, setOffer] = useState({ value: "", warning: "" });
  const button = useRef<HTMLButtonElement>(null),
    seen = useRef(false),
    id = useId();
  const listening = mine && capture?.state === "listening";
  const save = async (keys: string) => {
    setOffer({ value: "", warning: "" });
    if (await action.run("settings.save", { settings: { [role]: keys } }))
      setKept(keys);
  };
  const stop = () => {
    if (!mine) return;
    setMine(false);
    seen.current = false;
    void act("hotkey.capture.stop").catch(() => undefined);
  };
  const start = async () => {
    setOffer({ value: "", warning: "" });
    seen.current = false;
    if (await action.run("hotkey.capture", { role })) setMine(true);
  };
  useEffect(() => {
    if (!mine || !capture) return;
    if (capture.state === "listening") {
      seen.current = true;
      return;
    }
    // An answer to an earlier question may still be on its way out.
    if (!seen.current) return;
    if (capture.state === "done") {
      if (capture.warning && capture.value !== value)
        setOffer({ value: capture.value, warning: capture.warning });
      else if (capture.value !== value) void save(capture.value);
    }
    stop();
    button.current?.focus();
  }, [mine, capture]);
  useEffect(() => {
    if (!mine) return;
    window.addEventListener("blur", stop);
    return () => {
      window.removeEventListener("blur", stop);
      void act("hotkey.capture.stop").catch(() => undefined);
    };
  }, [mine]);
  return (
    <div className="hotkey-field" role="group" aria-labelledby={id}>
      <div>
        <span id={id}>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="hotkey-choice">
        <button
          type="button"
          ref={button}
          className={`hotkey-box ${listening ? "listening" : ""}`}
          aria-pressed={listening}
          disabled={disabled || action.pending || recording}
          onClick={() => (listening ? stop() : void start())}
        >
          {listening ? (
            capture?.keys ? (
              <Keys keys={capture.keys} down />
            ) : (
              <span className="hotkey-ask">Press your keys</span>
            )
          ) : value ? (
            <Keys keys={offer.value || value} />
          ) : offer.value ? (
            <Keys keys={offer.value} />
          ) : (
            <span className="hotkey-ask">
              <Keyboard size={16} />
              Choose a key
            </span>
          )}
        </button>
        {!listening && role !== "hotkey" && value && (
          <Button
            tone="ghost"
            aria-label={`Remove the key for ${label.toLowerCase()}`}
            disabled={action.pending}
            onClick={() => void save("")}
          >
            <X size={15} />
          </Button>
        )}
        {!listening && role === "hotkey" && value !== usual && (
          <Button
            tone="ghost"
            disabled={action.pending}
            onClick={() => void save(usual)}
          >
            <RotateCcw size={15} />
            Back to {hotkeyName(usual)}
          </Button>
        )}
      </div>
      <div className="hotkey-note" role="status">
        {listening ? (
          <small className={capture?.problem ? "problem" : ""}>
            {capture?.problem ||
              "One key, or several together. Esc keeps the old one."}
          </small>
        ) : offer.value ? (
          <>
            <small>{offer.warning}</small>
            <span className="button-row">
              <Button onClick={() => void save(offer.value)}>
                Use {hotkeyName(offer.value)}
              </Button>
              <Button tone="ghost" onClick={() => void start()}>
                Pick another
              </Button>
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}
