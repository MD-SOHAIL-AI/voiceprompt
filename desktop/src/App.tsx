import { useEffect, useRef, useState } from "react";
import {
  Bell,
  AudioWaveform,
  History,
  House,
  Minus,
  Settings as SettingsIcon,
  Square,
  Timer,
  X,
} from "lucide-react";
import { useBackend, isNative, isPreview, native } from "./lib/backend";
import { isListening } from "./lib/runtime";
import { useTheme } from "./lib/preferences";
import { useApp } from "./store";
import { timerPages, type Page } from "./types";
import { Button, Mark, Modal, useAction } from "./components/ui";
import { Scene } from "./components/Scene";
import { Celebration } from "./components/Win";
import { DeckBody } from "./components/DeckBody";
import { HomePage } from "./pages/Home";
import { Onboarding } from "./pages/Onboarding";
import { HistoryPage } from "./pages/History";
import { TasksPage, FocusPage, AlarmsPage } from "./pages/Planner";
import { VoiceprintPage } from "./pages/Voiceprint";
import { ContestsPage } from "./pages/Contests";
import { SettingsPage } from "./pages/Settings";
import { NotificationList } from "./components/Notifications";
import { UpdateShortcut } from "./components/Updates";
import { useUpdateConnection } from "./lib/updates";
import { useRest } from "./lib/rest";

const views: Record<Page, () => React.ReactNode> = {
  Dictation: HomePage,
  History: HistoryPage,
  Voiceprint: VoiceprintPage,
  Tasks: TasksPage,
  "Focus timer": FocusPage,
  Alarms: AlarmsPage,
  Contests: ContestsPage,
  Settings: SettingsPage,
};
const places = [
  { name: "Home", Icon: House, pages: ["Dictation"] },
  { name: "History", Icon: History, pages: ["History"] },
  { name: "Voiceprint", Icon: AudioWaveform, pages: ["Voiceprint"] },
  { name: "Timers", Icon: Timer, pages: timerPages },
  { name: "Settings", Icon: SettingsIcon, pages: ["Settings"] },
] as const satisfies {
  name: string;
  Icon: typeof House;
  pages: readonly Page[];
}[];

/** Opens a place, and Timers where you last left it. */
let lastTimer: Page = "Tasks";
function visit(place: (typeof places)[number]) {
  useApp
    .getState()
    .setPage(place.name === "Timers" ? lastTimer : place.pages[0]);
}

const previewVoice = [
  0, 0.02, 0.05, 0.04, 0.1, 0.18, 0.3, 0.22, 0.12, 0.2, 0.42, 0.55, 0.3, 0.16,
  0.28, 0.6, 0.72, 0.4, 0.2, 0.34, 0.52, 0.8, 0.62, 0.3, 0.44, 0.7, 0.9, 0.66,
  0.38, 0.5, 0.78, 0.6,
];

export default function App() {
  useBackend();
  useUpdateConnection();
  useRest();
  const page = useApp((s) => s.page),
    ready = useApp((s) => !!s.data);
  const error = useApp((s) => s.error),
    settingsRecovery = useApp((s) => s.settingsRecovery),
    connected = useApp((s) => s.connected),
    toast = useApp((s) => s.toast);
  const inbox = useApp((s) => s.inboxOpen);
  const theme = useTheme(),
    reading = useApp((s) => s.reading);
  const voice = useApp((s) =>
    s.runtime && isListening(s.runtime)
      ? "live"
      : s.runtime?.working || (!s.data && !s.error)
        ? "busy"
        : "rest",
  );
  useEffect(() => {
    document.querySelector("#main-content > .page")?.scrollTo({ top: 0 });
    if ((timerPages as readonly Page[]).includes(page)) lastTimer = page;
  }, [page]);
  // "Open history", said to VoicePrompt itself.
  const asked = useApp((s) => s.runtime?.command);
  useEffect(() => {
    if (asked?.kind === "open" && asked.page)
      useApp.getState().setPage(asked.page);
  }, [asked?.id]);
  useEffect(() => {
    const jump = (event: KeyboardEvent) => {
      const place = places[Number(event.key) - 1];
      if (
        !event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        !place ||
        document.querySelector('[role="dialog"]')
      )
        return;
      event.preventDefault();
      visit(place);
    };
    window.addEventListener("keydown", jump);
    return () => window.removeEventListener("keydown", jump);
  }, []);
  if (!isNative() && !isPreview())
    return (
      <main className="launch-screen">
        <Mark size={72} />
        <h1>VoicePrompt</h1>
        <p>Open VoicePrompt on your Windows desktop.</p>
        <a className="button" href="?preview=1">
          Explore a sample preview
        </a>
      </main>
    );
  const View = views[page];
  const home = page === "Dictation" && ready;
  return (
    <div className={`app-shell ${home ? "at-home" : "at-page"} voice-${voice}`}>
      {theme === "deck" && <DeckBody />}
      <Scene
        theme={theme}
        place={!home && ready ? "page" : reading ? "reading" : "home"}
        voice={voice}
        sample={voice === "live" && isPreview() ? previewVoice : undefined}
      />
      <div className="scene-shade" />
      <TitleBar />
      <main className="workspace" id="main-content">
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
            <Mark size={72} busy={!error} />
            <p>
              {error
                ? "The app is waiting for its voice engine."
                : "Waking your voice engine…"}
            </p>
          </div>
        ) : (
          <div
            key={home ? "home" : page === "Settings" ? page : "page"}
            className={`${home ? "home-page" : "page"} ${connected ? "" : "disconnected-content"}`}
          >
            {(timerPages as readonly Page[]).includes(page) && (
              <TimerTabs page={page} />
            )}
            <View key={page} />
          </div>
        )}
      </main>
      {ready && !home && (
        <button
          className="scene-strip"
          aria-label={
            voice === "live" ? "Listening. Back to Home" : "Back to Home"
          }
          title="Back to Home"
          onClick={() => visit(places[0])}
        />
      )}
      <Navigation />
      {ready && <Celebration />}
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
        <Mark size={26} />
        <strong>VoicePrompt</strong>
      </div>
      <div className="captions">
        <UpdateShortcut />
        <button
          className="caption"
          aria-label={`Pending reminders${count ? `: ${count}` : ""}`}
          onClick={() => useApp.setState({ inboxOpen: true })}
        >
          <Bell size={16} />
          {count > 0 && (
            <span className="count">{count > 9 ? "9+" : count}</span>
          )}
        </button>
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
      </div>
    </header>
  );
}

function TimerTabs({ page }: { page: Page }) {
  return (
    <nav className="page-tabs" aria-label="Timers">
      {timerPages.map((name) => (
        <button
          key={name}
          aria-current={page === name ? "page" : undefined}
          onClick={() => useApp.getState().setPage(name)}
        >
          {name}
        </button>
      ))}
    </nav>
  );
}

function Navigation() {
  const page = useApp((s) => s.page);
  const bar = useRef<HTMLElement>(null);
  const current = places.findIndex((place) =>
    (place.pages as readonly Page[]).includes(page),
  );
  // One lit plate glides between places instead of two that blink.
  useEffect(() => {
    const nav = bar.current;
    if (!nav) return;
    const place = () => {
      const button = nav.querySelector<HTMLElement>('[aria-current="page"]');
      if (!button) return;
      // From the first button, because the bar's own edge moves between pages.
      const first = nav.firstElementChild as HTMLElement;
      nav.style.setProperty(
        "--at",
        `${button.offsetLeft - first.offsetLeft}px`,
      );
      nav.style.setProperty("--wide", `${button.offsetWidth}px`);
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(nav);
    for (const button of nav.children) watch.observe(button);
    return () => watch.disconnect();
  }, [current]);
  return (
    <nav ref={bar} className="places" aria-label="Main navigation">
      {places.map((place, index) => (
        <button
          key={place.name}
          aria-current={index === current ? "page" : undefined}
          title={`${place.name} (Ctrl+${index + 1})`}
          onClick={() => visit(place)}
        >
          <place.Icon size={17} strokeWidth={index === current ? 2.4 : 2} />
          <span>{place.name}</span>
        </button>
      ))}
    </nav>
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
