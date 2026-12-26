import { useEffect, useState } from "react";
import {
  AlarmClock,
  Bell,
  Copy,
  History,
  ListTodo,
  Mic,
  Minus,
  Settings as SettingsIcon,
  Square,
  Timer,
  Trophy,
  X,
} from "lucide-react";
import { useBackend, isNative, isPreview, native } from "./lib/backend";
import { engineName, hotkeyName } from "./lib/format";
import { isListening } from "./lib/runtime";
import { notify, useApp } from "./store";
import { pages, statusLabels, type Page } from "./types";
import { Button, KeyCap, Mark, Modal, useAction } from "./components/ui";
import { DictationPage } from "./pages/Dictation";
import { Onboarding } from "./pages/Onboarding";
import { HistoryPage } from "./pages/History";
import { TasksPage, FocusPage, AlarmsPage } from "./pages/Planner";
import { ContestsPage } from "./pages/Contests";
import { SettingsPage } from "./pages/Settings";
import { NotificationList } from "./components/Notifications";
import { UpdateShortcut } from "./components/Updates";
import { useUpdateConnection } from "./lib/updates";

const icons: Record<Page, typeof Mic> = {
  Dictation: Mic,
  History,
  Tasks: ListTodo,
  "Focus timer": Timer,
  Alarms: AlarmClock,
  Contests: Trophy,
  Settings: SettingsIcon,
};
const views: Record<Page, () => React.ReactNode> = {
  Dictation: DictationPage,
  History: HistoryPage,
  Tasks: TasksPage,
  "Focus timer": FocusPage,
  Alarms: AlarmsPage,
  Contests: ContestsPage,
  Settings: SettingsPage,
};
export default function App() {
  useBackend();
  useUpdateConnection();
  const page = useApp((s) => s.page),
    ready = useApp((s) => !!s.data);
  const error = useApp((s) => s.error),
    settingsRecovery = useApp((s) => s.settingsRecovery),
    connected = useApp((s) => s.connected),
    toast = useApp((s) => s.toast);
  const inbox = useApp((s) => s.inboxOpen);
  useEffect(() => {
    document.getElementById("main-content")?.scrollTo({ top: 0 });
  }, [page]);
  useEffect(() => {
    const jump = (event: KeyboardEvent) => {
      const index = Number(event.key) - 1;
      if (
        !event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        !pages[index] ||
        document.querySelector('[role="dialog"]')
      )
        return;
      event.preventDefault();
      useApp.getState().setPage(pages[index]);
    };
    window.addEventListener("keydown", jump);
    return () => window.removeEventListener("keydown", jump);
  }, []);
  if (!isNative() && !isPreview())
    return (
      <main className="launch-screen">
        <Mark size={56} />
        <h1>VoicePrompt</h1>
        <p>Open VoicePrompt on your Windows desktop.</p>
        <a className="button" href="?preview=1">
          Explore a sample preview
        </a>
      </main>
    );
  const View = views[page];
  return (
    <div className="app-shell">
      <TitleBar />
      <aside className="rail">
        <Navigation />
        <VoiceTile />
      </aside>
      <main
        className={`workspace ${page === "Dictation" ? "flush" : ""}`}
        id="main-content"
      >
        {isPreview() && (
          <div className="preview-note">
            Sample preview. Microphone, shortcuts and connections are inactive.
          </div>
        )}
        {error && (
          <div role="alert" className="notice danger engine-notice">
            <span>{error.replace(/^Error: /, "")}</span>
            {settingsRecovery && <SettingsRecovery />}
            <Button
              onClick={() =>
                void native("restart_engine").catch((e) =>
                  useApp.setState({ error: String(e) }),
                )
              }
            >
              Restart engine
            </Button>
          </div>
        )}
        {!ready ? (
          <div className="loading">
            <Mark size={56} busy={!error} />
            <p>
              {error
                ? "The app is waiting for its voice engine."
                : "Waking your voice engine…"}
            </p>
          </div>
        ) : (
          <div className={connected ? "page" : "page disconnected-content"}>
            <View key={page} />
          </div>
        )}
      </main>
      {ready && <Onboarding />}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <Modal
        open={inbox}
        onClose={() => useApp.setState({ inboxOpen: false })}
        title="Reminders"
        description="They wait here until you dismiss or snooze them."
      >
        <NotificationList />
      </Modal>
    </div>
  );
}

function TitleBar() {
  const count = useApp((s) => s.planner?.pendingCount ?? 0);
  const act = (action: string) => () =>
    void native("window_action", { action });
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="brand" data-tauri-drag-region>
        <Mark size={22} />
        <strong>VoicePrompt</strong>
      </div>
      <UpdateShortcut />
      <button
        className="caption"
        aria-label={`Pending reminders${count ? `: ${count}` : ""}`}
        onClick={() => useApp.setState({ inboxOpen: true })}
      >
        <Bell size={16} />
        {count > 0 && <span className="count">{count > 9 ? "9+" : count}</span>}
      </button>
      <span className="caption-gap" data-tauri-drag-region />
      <button
        className="caption"
        aria-label="Minimize"
        onClick={act("minimize")}
      >
        <Minus size={16} />
      </button>
      <button
        className="caption"
        aria-label="Maximize or restore"
        onClick={act("maximize")}
      >
        <Square size={12} />
      </button>
      <button
        className="caption close-window"
        aria-label="Close to tray"
        onClick={act("close")}
      >
        <X size={17} />
      </button>
    </header>
  );
}

function Navigation() {
  const page = useApp((s) => s.page),
    setPage = useApp((s) => s.setPage);
  return (
    <nav aria-label="Main navigation">
      {pages.map((item, index) => {
        const Icon = icons[item];
        return (
          <button
            key={item}
            className={`nav-item ${["Tasks", "Settings"].includes(item) ? "group-start" : ""}`}
            aria-current={page === item ? "page" : undefined}
            title={`${item} (Ctrl+${index + 1})`}
            onClick={() => setPage(item)}
          >
            <Icon size={18} strokeWidth={page === item ? 2.4 : 1.9} />
            <span>{item}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Whether you can speak right now, visible from every page. */
function VoiceTile() {
  const status = useApp((s) => s.runtime?.status),
    recording = useApp((s) => !!s.runtime && isListening(s.runtime)),
    working = useApp((s) => s.runtime?.working ?? false),
    latest = useApp((s) => s.runtime?.latestText ?? ""),
    settings = useApp((s) => s.settings);
  const action = useAction();
  if (!status || !settings) return null;
  return (
    <section
      className={`voice-tile ${recording ? "live" : ""}`}
      aria-label="Voice typing"
    >
      <button
        className="voice-tile-main"
        onClick={() => useApp.getState().setPage("Dictation")}
      >
        <Mark size={26} busy={working && !recording} />
        <span>
          <strong>{statusLabels[status]}</strong>
          <small>{engineName(settings)}</small>
        </span>
      </button>
      <div className="voice-tile-foot">
        <KeyCap down={recording}>{hotkeyName(settings.hotkey)}</KeyCap>
        <button
          className="icon-button"
          aria-label="Copy last transcript"
          title="Copy last transcript"
          disabled={!latest || action.pending}
          onClick={async () => {
            if (await action.run("clipboard.copy", { text: latest }))
              notify("Text copied.");
          }}
        >
          <Copy size={15} />
        </button>
      </div>
    </section>
  );
}

function SettingsRecovery() {
  const [confirm, setConfirm] = useState(false);
  const action = useAction();
  async function recover(mode: "backup" | "defaults") {
    if (await action.run("configuration.recover", { mode })) {
      setConfirm(false);
      await native("restart_engine").catch((error) =>
        useApp.setState({ error: String(error) }),
      );
    }
  }
  return (
    <>
      <Button disabled={action.pending} onClick={() => void recover("backup")}>
        Restore settings backup
      </Button>
      <Button disabled={action.pending} onClick={() => setConfirm(true)}>
        Start with defaults
      </Button>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Recover with default settings"
        description="The unreadable settings file will be kept. Your history, tasks, alarms, and downloaded models remain available. Microphone setup will open again."
      >
        <Button
          disabled={action.pending}
          onClick={() => void recover("defaults")}
        >
          Keep original file and use defaults
        </Button>
      </Modal>
    </>
  );
}
