import { useRef, useState } from "react";
import { Download, FolderOpen } from "lucide-react";
import {
  backupName,
  combine,
  compare,
  count,
  largestFile,
  readBackup,
  writeBackup,
  type Words,
} from "../lib/backup";
import { plural } from "../lib/format";
import { saveFile } from "../lib/save";
import { notify } from "../store";
import { Button } from "./ui";

/** Shortcuts and dictionary words out to a file, and back in from one. */
export function Backup({
  words,
  onChange,
}: {
  words: Words;
  onChange: (words: Words) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const [found, setFound] = useState<Words | null>(null),
    [problem, setProblem] = useState("");
  const parts = found && compare(words, found);
  async function save() {
    setProblem("");
    try {
      const done = await saveFile(
        backupName(),
        "VoicePrompt backup",
        new Blob([writeBackup(words)], { type: "application/json" }),
      );
      if (done) notify(done);
    } catch {
      setProblem("The backup could not be saved there. Try another folder.");
    }
  }
  async function read(file: File | undefined) {
    setFound(null);
    setProblem("");
    if (!file) return;
    try {
      if (file.size > largestFile)
        throw new Error("This isn't a VoicePrompt backup.");
      setFound(readBackup(await file.text()));
    } catch (error) {
      setProblem((error as Error).message);
    }
  }
  function add(replace: boolean) {
    try {
      onChange(combine(words, found!, replace));
      setFound(null);
      notify("Added. Look them over, then save.");
    } catch (error) {
      setFound(null);
      setProblem((error as Error).message);
    }
  }
  const fresh = parts ? count(parts.added) : 0,
    clashes = parts ? count(parts.different) : 0;
  return (
    <div className="backup">
      <div className="button-row">
        <Button disabled={!count(words)} onClick={() => void save()}>
          <Download size={15} />
          Save a backup
        </Button>
        <Button onClick={() => picker.current?.click()}>
          <FolderOpen size={15} />
          Bring in a backup
        </Button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          hidden
          onChange={(event) => {
            void read(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {problem && (
        <p className="form-error" role="alert">
          {problem}
        </p>
      )}
      {found && (
        <div className="notice" role="status">
          <div>
            <strong>
              {fresh || clashes
                ? `${plural(fresh, "new entry", "new entries")} in this backup`
                : "You already have everything in this backup"}
            </strong>
            {clashes > 0 && (
              <p>
                {plural(clashes, "entry", "entries")} say something else than
                yours.
              </p>
            )}
          </div>
          <span className="button-row">
            {(fresh > 0 || clashes > 0) && (
              <Button tone="primary" onClick={() => add(false)}>
                {clashes ? "Add, and keep mine" : "Add them"}
              </Button>
            )}
            {clashes > 0 && (
              <Button onClick={() => add(true)}>Use the backup's</Button>
            )}
            <Button tone="ghost" onClick={() => setFound(null)}>
              {fresh || clashes ? "Cancel" : "Close"}
            </Button>
          </span>
        </div>
      )}
    </div>
  );
}
