import { useEffect, useState } from "react";
import { Download, RefreshCw, Trash2 } from "lucide-react";
import { request } from "../lib/backend";
import { useApp } from "../store";
import { Button, Modal, Toggle } from "./ui";

export interface Model {
  id: string;
  name: string;
  engine: string;
  languages: string[];
  installed: boolean;
  selected: boolean;
  compatible: boolean;
  hasFiles?: boolean;
  ownership: "owned" | "shared" | null;
  downloadBytes: number;
  diskBytes: number;
  license: string;
  ram_mb?: number;
  performance?: string;
  measurement?: { peakRamMb?: number; lastFinishSeconds?: number };
}
export interface Library {
  models: Model[];
  operation: {
    state: string;
    id?: string;
    completed?: number;
    total?: number;
    error?: string;
    freedBytes?: number;
  };
  catalogVersion: number;
  storageWarning?: string;
}
interface CatalogStatus {
  enabled: boolean;
  last_checked: number;
  message: string;
}
/** Engines that can keep their weights on the graphics card. */
const onGraphics = new Set(["nemotron", "cohere", "compact"]);
export const diskSize = (bytes: number) =>
  bytes < 1024 ** 3
    ? `${(bytes / 1024 ** 2).toFixed(0)} MB`
    : `${(bytes / 1024 ** 3).toFixed(2)} GB`;

export function ModelLibrary() {
  const working = useApp((s) => s.runtime?.working ?? false);
  const preparing = useApp((s) => s.runtime?.status === "loading model");
  const selected = useApp((s) => s.settings?.selected_model_id);
  const cloud = useApp((s) => s.settings?.speech_source === "cloud");
  const graphics = useApp((s) => s.settings?.nemotron_device === "vulkan");
  const [library, setLibrary] = useState<Library | null>(null);
  const [catalog, setCatalog] = useState<CatalogStatus | null>(null);
  const [filter, setFilter] = useState("available");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [removing, setRemoving] = useState<Model | null>(null);
  const [sharedConfirmed, setSharedConfirmed] = useState(false);
  useEffect(() => {
    let closed = false;
    const load = async () => {
      try {
        const [state, status] = await Promise.all([
          request<Library>("models.list"),
          request<CatalogStatus>("models.catalog.status"),
        ]);
        if (!closed) {
          setLibrary(state);
          setCatalog(status);
        }
      } catch (cause) {
        if (!closed) setError(String(cause).replace(/^Error: /, ""));
      }
    };
    void load();
    const timer = setInterval(() => void load(), 1000);
    return () => {
      closed = true;
      clearInterval(timer);
    };
  }, []);
  async function run(method: string, params: Record<string, unknown> = {}) {
    setPending(true);
    setError("");
    try {
      const result = await request<CatalogStatus>(method, params);
      if (method === "models.refresh" || method === "models.preferences")
        setCatalog(result);
      setLibrary(await request<Library>("models.list"));
      return true;
    } catch (cause) {
      setError(String(cause).replace(/^Error: /, ""));
      return false;
    } finally {
      setPending(false);
    }
  }
  const operation = library?.operation;
  const downloading = ["downloading", "paused", "cancelling"].includes(
    operation?.state ?? "",
  );
  const shown = (library?.models ?? [])
    .filter((model) => filter === "available" || model.installed)
    .sort(
      (a, b) =>
        Number(b.selected) - Number(a.selected) ||
        Number(b.installed) - Number(a.installed),
    );
  const usage = (model: Model) => model.measurement?.peakRamMb ?? model.ram_mb;
  return (
    <section className="local-models" aria-labelledby="model-library-title">
      <div className="section-actions">
        <div>
          <h3 id="model-library-title">Speech models</h3>
          <p className="muted">
            They run on this computer and nothing leaves it. Delete the ones you
            don't use to get disk space back.
          </p>
        </div>
        <Button
          tone="ghost"
          disabled={pending || downloading}
          onClick={() => void run("models.refresh", { manual: true })}
        >
          <RefreshCw size={16} className={pending ? "spin" : ""} />
          Refresh list
        </Button>
      </div>
      <div className="segments" role="group" aria-label="Show models">
        <button
          aria-pressed={filter === "available"}
          onClick={() => setFilter("available")}
        >
          All
        </button>
        <button
          aria-pressed={filter === "installed"}
          onClick={() => setFilter("installed")}
        >
          Installed
        </button>
      </div>
      {selected === "none" && !cloud && (
        <p className="notice warning" role="status">
          No model selected. Download one, then choose Use model.
        </p>
      )}
      {preparing && (
        <p className="notice" role="status">
          Loading the selected model and microphone…
        </p>
      )}
      {error && (
        <p className="notice danger" role="alert">
          {error}
        </p>
      )}
      {library?.storageWarning && (
        <p className="notice warning" role="status">
          {library.storageWarning}
        </p>
      )}
      {catalog?.message && (
        <p className="muted" role="status">
          {catalog.message}
        </p>
      )}
      {operation?.state === "error" && (
        <p className="notice danger" role="alert">
          {operation.error} Select Download to retry, or Delete partial download
          to reclaim its space.
        </p>
      )}
      {operation?.state === "cancelled" && (
        <p className="muted" role="status">
          Download cancelled. Select Download to resume, or delete the partial
          download.
        </p>
      )}
      {operation?.state === "deleted" && (
        <p className="muted" role="status">
          Deleted model files. Recovered {diskSize(operation.freedBytes ?? 0)}.
        </p>
      )}
      {!library && !error && (
        <p className="muted" role="status">
          Loading model library…
        </p>
      )}
      <ul className="model-list">
        {shown.map((model) => {
          const ram = usage(model),
            current = operation?.id === model.id;
          return (
            <li
              key={model.id}
              className={model.selected && !cloud ? "in-use" : ""}
            >
              <div className="model-description">
                <strong>{model.name}</strong>
                {model.selected && !cloud && (
                  <span className="tag">In use</span>
                )}
                <p>
                  {model.languages.join(", ") === "en"
                    ? "English"
                    : model.languages.includes("multilingual")
                      ? "Many languages"
                      : model.languages.join(", ")}
                  , {model.license} license
                  {model.ownership === "shared"
                    ? ", shared with other apps"
                    : ""}
                </p>
                <small>
                  {model.measurement?.lastFinishSeconds !== undefined
                    ? `Last transcript finished in ${model.measurement.lastFinishSeconds} s here`
                    : model.performance &&
                        !model.performance.startsWith("Not benchmarked")
                      ? model.performance
                      : "Not timed on this computer yet"}
                </small>
                {current && downloading && operation && (
                  <div className="model-progress" role="status">
                    <progress
                      value={operation.completed ?? 0}
                      max={operation.total || 1}
                      aria-label="Model download progress"
                    />
                    <span className="numeric">
                      {operation.state === "cancelling"
                        ? "Stopping…"
                        : operation.state === "paused"
                          ? "Paused while you dictate"
                          : `${diskSize(operation.completed ?? 0)} of ${diskSize(operation.total ?? 0)}`}
                    </span>
                  </div>
                )}
              </div>
              <dl className="model-facts numeric">
                <div>
                  <dt>
                    {model.installed
                      ? "On disk"
                      : model.hasFiles
                        ? "Partly here"
                        : "Download"}
                  </dt>
                  <dd>
                    {model.installed
                      ? diskSize(model.diskBytes)
                      : model.hasFiles
                        ? `${diskSize(model.diskBytes)} of ${diskSize(model.downloadBytes)}`
                        : diskSize(model.downloadBytes)}
                  </dd>
                </div>
                <div>
                  <dt>{model.measurement?.peakRamMb ? "RAM here" : "RAM"}</dt>
                  <dd
                    title={
                      graphics && onGraphics.has(model.engine)
                        ? "Graphics memory comes on top"
                        : undefined
                    }
                  >
                    {ram
                      ? `${ram} MB${graphics && onGraphics.has(model.engine) ? " +" : ""}`
                      : "Unknown"}
                  </dd>
                </div>
              </dl>
              <div className="button-row">
                {!model.compatible ? (
                  <span className="muted">App update required</span>
                ) : current && downloading ? (
                  <Button
                    onClick={() => void run("models.cancel")}
                    disabled={pending || operation?.state === "cancelling"}
                  >
                    Cancel download
                  </Button>
                ) : model.installed ? (
                  <Button
                    tone={model.selected && !cloud ? "default" : "primary"}
                    disabled={working || pending}
                    onClick={() => void run("models.select", { id: model.id })}
                  >
                    {model.selected && !cloud ? "Reload" : "Use model"}
                  </Button>
                ) : (
                  <Button
                    disabled={pending || downloading}
                    onClick={() =>
                      void run("models.download", { id: model.id })
                    }
                  >
                    <Download size={15} />
                    Download
                  </Button>
                )}
                {(model.installed ||
                  model.hasFiles ||
                  (current &&
                    ["error", "cancelled"].includes(operation?.state ?? ""))) &&
                  !(current && downloading) && (
                    <Button
                      tone="ghost"
                      aria-label={
                        model.installed ? "Delete" : "Delete partial download"
                      }
                      title={
                        model.installed ? "Delete" : "Delete partial download"
                      }
                      disabled={pending || working || downloading}
                      onClick={() => {
                        setRemoving(model);
                        setSharedConfirmed(false);
                      }}
                    >
                      <Trash2 size={15} />
                    </Button>
                  )}
              </div>
            </li>
          );
        })}
      </ul>
      {library && filter === "installed" && !shown.length && (
        <p className="muted">No models installed yet. Choose one from All.</p>
      )}
      {catalog && (
        <Toggle
          label="Check for new models automatically"
          hint="At most once a day. Nothing downloads until you choose Download."
          checked={catalog.enabled}
          disabled={pending}
          onChange={(enabled) => void run("models.preferences", { enabled })}
        />
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name ?? "model"}?`}
        description={`This removes downloaded files${removing?.installed ? ` and recovers up to ${diskSize(removing.diskBytes)}` : ""}. The model stays available to download again.`}
      >
        {removing?.selected && (
          <p>
            This is your selected model. Dictation will pause until you prepare
            another model.
          </p>
        )}
        {removing?.ownership === "shared" && (
          <Toggle
            label="Remove these shared cached files"
            hint="Other apps using this exact cached model may need to download it again."
            checked={sharedConfirmed}
            onChange={setSharedConfirmed}
          />
        )}
        <div className="button-row">
          <Button onClick={() => setRemoving(null)} disabled={pending}>
            Keep model
          </Button>
          <Button
            tone="danger"
            disabled={
              pending || (removing?.ownership === "shared" && !sharedConfirmed)
            }
            onClick={async () => {
              if (
                removing &&
                (await run("models.delete", {
                  id: removing.id,
                  allowShared: sharedConfirmed,
                }))
              )
                setRemoving(null);
            }}
          >
            Delete model files
          </Button>
        </div>
      </Modal>
    </section>
  );
}
