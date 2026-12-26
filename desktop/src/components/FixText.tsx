import { useState } from "react";
import { Check } from "lucide-react";
import { corrections, type Correction } from "../lib/corrections";
import { notify, useApp } from "../store";
import { Button, Toggle, useAction } from "./ui";

/** Correct the last text, and let the dictionary learn from it. */
export function FixText({
  text,
  session,
  onClose,
}: {
  text: string;
  session: number;
  onClose: () => void;
}) {
  const action = useAction();
  const [draft, setDraft] = useState(text),
    [choices, setChoices] = useState<Record<string, boolean>>({});
  const dictionary = useApp((s) => s.settings?.replacements) ?? {};
  const learned = corrections(text, draft).filter(
    ({ from, to }) => dictionary[from] !== to,
  );
  // Names and terms are safe to learn. "their" for "there" is up to the user.
  const chosen = ({ from, to }: Correction) =>
    choices[from] ?? /[\p{Lu}\d_+#]/u.test(to);
  const wanted = learned.filter(chosen);
  return (
    <form
      className="fix-text"
      onSubmit={async (event) => {
        event.preventDefault();
        const saved = await action.run("dictation.correct", {
          sessionId: session,
          text: draft,
        });
        if (!saved) return;
        if (wanted.length)
          await action.run("settings.save", {
            settings: {
              replacements: {
                ...dictionary,
                ...Object.fromEntries(wanted.map(({ from, to }) => [from, to])),
              },
            },
          });
        notify(
          wanted.length
            ? "Fixed and copied. I'll write it that way from now on."
            : "Fixed and copied.",
        );
        onClose();
      }}
    >
      <textarea
        aria-label="Fix the text"
        autoFocus
        value={draft}
        maxLength={60000}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
          if (event.key === "Enter" && event.ctrlKey)
            event.currentTarget.form?.requestSubmit();
        }}
      />
      {learned.map(({ from, to }) => (
        <Toggle
          key={from}
          label={`Always write “${to}” when it hears “${from}”`}
          checked={chosen({ from, to })}
          onChange={(on) => setChoices((all) => ({ ...all, [from]: on }))}
        />
      ))}
      <div className="button-row home-actions">
        <Button
          tone="primary"
          type="submit"
          disabled={action.pending || !draft.trim() || draft === text}
        >
          <Check size={16} />
          Save and copy
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
