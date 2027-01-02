/** Explicit, in-memory design preview. Never used by the native application. */
import type {
  Bootstrap,
  Comparison,
  HubSnapshot,
  Notice,
  Settings,
  Timer,
} from "../types";
import { hotkeyName } from "./format";
import { themeList } from "../themes";
import { dayIndex, type Summary, type VoiceDay } from "./voiceprint";
import type { KeyCheck, Meter, Provider } from "./providers";
import sampleProviders from "./sample-providers.json";
import bundledModels from "../../../voiceprompt/assets/model-catalog.json";
const now = () => Date.now() / 1000;
const id = () => crypto.randomUUID();
const settings: Settings = {
  config_version: 8,
  onboarding_completed: true,
  backend: "whisper",
  selected_model_id: "whisper-base-en",
  nemotron_device: "vulkan",
  streaming_model: "tiny",
  cpu_threads: 4,
  microphone: "",
  capture_mode: "auto",
  noise_suppression: false,
  hotkey: "right_ctrl",
  repaste_hotkey: "",
  undo_hotkey: "",
  model: "base.en",
  language: "en",
  device: "cpu",
  compute_type: "int8",
  beam_size: 3,
  preload_model: true,
  idle_unload_minutes: 15,
  paste_injection: true,
  remove_fillers: false,
  spoken_line_breaks: false,
  preserve_clipboard: true,
  startup_on_boot: false,
  vad_filter: true,
  whisper_phrase_decoding: false,
  max_history: 50,
  recording_mode: "ptt",
  sound_feedback: true,
  sound_pack: "classic",
  win_sounds: true,
  speech_source: "local",
  cloud_provider: "deepgram",
  cloud_language: "en",
  tanglish_style: "latin",
  azure_resource: "",
  cloud_agreed: {},
  cloud_models: {},
  cloud_limits: {},
  prompt_mode: false,
  prompt_hotkey: "",
  edit_hotkey: "",
  pill_position_x: -1,
  pill_position_y: -1,
  replacements: { "chat g p t": "ChatGPT" },
  snippets: {
    "my github": "https://github.com/your-name",
    "code review please":
      "Review this code. List bugs first, then edge cases, then style. Keep it short.",
  },
  writing_styles: {
    code: "as_said",
    chat: "relaxed",
    email: "polished",
    other: "as_said",
  },
};
let planner: HubSnapshot = {
  tasks: [
    {
      id: "sample-task",
      title: "Read for twenty minutes",
      notes: "Chapter two",
      due: null,
      done: false,
    },
  ],
  timer: null,
  alarms: [
    {
      id: "sample-alarm",
      title: "Stretch break",
      due: now() + 2530,
      weekdays: [],
      hour: 19,
      minute: 30,
      timezone: "Asia/Kolkata",
      enabled: true,
    },
  ],
  contests: [
    {
      id: "sample-contest",
      platform: "codeforces",
      name: "Codeforces round",
      url: "https://codeforces.com/contests",
      start: now() + 900,
      end: now() + 8100,
      source: "codeforces",
      muted: false,
    },
  ],
  notifications: [],
  pendingCount: 0,
  now: now(),
  nextAlarm: null,
  preferences: {
    id: "preferences",
    timezone: "Asia/Kolkata",
    reminder_sound: true,
    platforms: ["codeforces", "leetcode", "codechef", "atcoder"],
    contest_minutes: 15,
    summary_hour: 9,
    daily_summary: true,
    clist_username: "",
  },
  sources: [{ id: "codeforces", updated: now(), error: "" }],
  syncing: false,
  counts: { tasks: 1, alarms: 1, contests: 1 },
};
const value: Bootstrap = {
  version: 2,
  settings,
  runtime: {
    status: "ready",
    ready: true,
    working: false,
    sessionId: 1,
    elapsedSeconds: 0,
    backlogSeconds: 0,
    latestText:
      "Let’s review the onboarding flow and send the updated notes after lunch.",
    error: "",
    detail: "Hold Right Ctrl to dictate into another application.",
    failedAudio: false,
    recording: false,
    insertionStatus: "none",
    deferReminders: false,
    download: {},
    runtimeInfo: "Whisper base.en, CPU",
    plannerError: "",
  },
  planner,
  history: [
    {
      id: "sample-transcript",
      text: "Let’s review the onboarding flow and send the updated notes after lunch.",
      created_at: new Date().toISOString(),
      duration_seconds: 14,
      source: "whisper",
      app: "Notion",
    },
  ],
};
const engine = new URLSearchParams(location.search).get("engine");
if (engine) settings.backend = engine as Settings["backend"];
const state = new URLSearchParams(location.search).get("state");
if (new URLSearchParams(location.search).has("full")) fillSamples();
/** A lived-in week, for design review and release pictures. */
function fillSamples() {
  const hour = 3600,
    day = 24 * hour;
  const said = (text: string, ago: number, seconds: number, app = "") => ({
    app,
    id: id(),
    text,
    created_at: new Date((now() - ago) * 1000).toISOString(),
    duration_seconds: seconds,
    source: "whisper",
  });
  value.history[0].text = "Can you move tomorrow’s stand-up to ten thirty?";
  value.history[0].app = "WhatsApp";
  value.history.push(
    said(
      "Refactor the queue so failed jobs retry twice before they give up.",
      1900,
      6,
      "VS Code",
    ),
    said(
      "Thanks, the build is green now. I’ll send the link tonight.",
      4100,
      5,
      "Slack",
    ),
    said(
      "Explain the difference between a left join and an inner join, with one small example.",
      7100,
      7,
      "Chrome",
    ),
    said("Buy milk, bread and two notebooks.", day, 3, "Notepad"),
    said(
      "First point: the sensor reads every thirty seconds. Second point: it only sends when the value moves by more than two degrees, which is what keeps the battery alive for a month.",
      day + 2 * hour,
      17,
      "Word",
    ),
    said("Book the seminar hall for Thursday at four.", 3 * day, 4, "Outlook"),
  );
  const task = (title: string, notes = "", due?: number, done = false) => ({
    id: id(),
    title,
    notes,
    due: due === undefined ? null : now() + due,
    done,
  });
  planner.tasks.push(
    task("Send the project report", "Add the test results first", 5 * hour),
    task("Return library books", "", -2 * hour),
    task("Solve two graph problems", "", undefined, true),
    task("Charge the headset", "", undefined, true),
  );
  planner.alarms.push(
    {
      ...planner.alarms[0],
      id: "sample-morning",
      title: "Wake up",
      due: now() + 14 * hour,
      weekdays: [0, 1, 2, 3, 4],
    },
    {
      ...planner.alarms[0],
      id: "sample-off",
      title: "Lab session",
      due: now() + 2 * day,
      enabled: false,
    },
  );
  const contest = (
    platform: "codeforces" | "leetcode" | "codechef",
    name: string,
    start: number,
    hours: number,
  ) => ({
    ...planner.contests[0],
    id: id(),
    platform,
    name,
    start: now() + start,
    end: now() + start + hours * hour,
  });
  planner.contests.push(
    contest("codechef", "CodeChef Starters", day + 3 * hour, 2),
    contest("leetcode", "LeetCode Weekly Contest", day + 9 * hour, 1.5),
    contest("codeforces", "Educational Codeforces Round", 3 * day, 2),
  );
  value.runtime.today = {
    words: 1284,
    recordings: 23,
    seconds: 512,
    streak: 12,
    streakToday: true,
  };
}
if (state === "transcribing") {
  value.runtime.status = "transcribing";
  value.runtime.working = value.runtime.deferReminders = true;
  value.runtime.elapsedSeconds = 14;
  value.runtime.detail = "Turning your speech into text.";
  value.runtime.target = { name: "VS Code", kind: "code" };
}
if (state === "failed") {
  value.runtime.status = "error";
  value.runtime.failedAudio = true;
  value.runtime.error =
    "RuntimeError: The speech model stopped before it finished. Your recording is kept.";
}
if (state === "unheard") {
  value.runtime.failedAudio = true;
  value.runtime.detail =
    "No speech recognized. Retry the recording, or check your microphone and noise suppression.";
}
if (state === "preparing") value.runtime.status = "loading model";
if (state === "sleeping") {
  value.runtime.status = "idle";
  value.runtime.ready = false;
  value.runtime.latestText = "";
}
const sampleModels = bundledModels.models.map((model) => ({
  ...model,
  installed: model.id === "whisper-base-en",
  ownership: model.id === "whisper-base-en" ? "owned" : null,
  compatible: true,
  downloadBytes: model.files.reduce((sum, file) => sum + file.size, 0),
}));
let modelOperation: Record<string, unknown> = { state: "idle" };
let modelDownload = 0;
const catalogStatus = {
  enabled: true,
  last_checked: 0,
  message: "Sample model library. No files are downloaded in this preview.",
};
if (state === "onboarding") {
  settings.onboarding_completed = false;
  value.runtime.ready = false;
  for (const model of sampleModels) {
    model.installed = false;
    model.ownership = null;
  }
}
if (state === "delivery") {
  value.runtime.latestText =
    "This complete transcript needs to be inserted into the previous application.";
  value.runtime.insertionStatus = "copy";
  value.runtime.deliveryPending = true;
  value.runtime.deliverySessionId = 1;
  value.runtime.canPastePrevious = true;
  value.runtime.insertionReason = "focus_changed";
  value.runtime.detail =
    "The active window changed. Use Paste to previous app or Copy.";
}
if (state === "recording") {
  value.runtime.status = "recording";
  value.runtime.recording =
    value.runtime.working =
    value.runtime.deferReminders =
      true;
  value.runtime.elapsedSeconds = 9;
  value.runtime.insertionStatus = "copy";
  value.runtime.target = { name: "VS Code", kind: "code" };
  if (!new URLSearchParams(location.search).has("silent"))
    value.runtime.liveText =
      "Add a rate limit to the login route, five tries a minute, and return a clear error when someone hits it";
}
if (state === "result") {
  setTimeout(() => {
    value.runtime.latestText =
      "add a rate limit to the login route, five tries a minute, and return a clear error when someone hits it";
    value.runtime.spokenText =
      "Add a rate limit to the login route, five tries a minute, and return a clear error when someone hits it.";
    value.runtime.changedBy = "Relaxed for WhatsApp";
    value.runtime.insertionStatus = "sent";
    value.runtime.deliverySessionId = 2;
    value.runtime.canPastePrevious = true;
  }, 700);
}
if (state === "result") {
  value.runtime.today ??= { words: 640, recordings: 12, seconds: 260 };
  setTimeout(() => {
    value.runtime.lastSaved = {
      id: "sample",
      words: 20,
      seconds: 7,
      saved: 23,
    };
    value.runtime.today!.words += 20;
  }, 700);
}
const win = new URLSearchParams(location.search).get("win");
if (win)
  setTimeout(() => {
    value.runtime.moment = {
      id: "sample-win",
      ...(
        {
          words: {
            kind: "words",
            title: "10,000 words spoken",
            detail: "All with your voice.",
          },
          streak: {
            kind: "streak",
            title: "7 days in a row",
            detail: "Rest days included.",
          },
          theme: {
            kind: "theme",
            title: "New theme: Lantern",
            detail: "You earned it by talking.",
            theme: "lantern",
          },
        } as const
      )[win as "words"],
    };
  }, 900);
/** Sample keys and use, so the cloud pages can be looked at without either. */
const keys = new Set<string>(),
  used: Record<string, Record<string, number>> = {};
let keyCheck: KeyCheck | null = null;
const cloud = new URLSearchParams(location.search).get("cloud");
if (cloud) {
  const [name, language = "en"] = cloud.split(":");
  keys.add(name).add("gemini");
  Object.assign(settings, {
    speech_source: "cloud",
    cloud_provider: name,
    cloud_language: language,
    prompt_mode: true,
    prompt_hotkey: "ctrl+alt+p",
    edit_hotkey: "ctrl+alt+e",
    cloud_agreed: { [name]: true, prompts: true },
  });
  used[name] = { requests: 82, tokens: 41200, seconds: 1930 };
  used.gemini ??= { requests: 9, tokens: 6120, seconds: 0 };
}
function sampleMeter(item: (typeof sampleProviders)[number]): Meter {
  const published = item.published as Record<string, number>,
    use = used[item.id] ?? {};
  const rows = (["requests", "tokens", "seconds"] as const)
    .map((unit) => ({
      unit,
      used: use[unit] ?? 0,
      limit:
        settings.cloud_limits[`${item.id}:${unit}`] ?? published[unit] ?? 0,
      own: !!settings.cloud_limits[`${item.id}:${unit}`],
    }))
    .filter(
      (row) => row.limit || row.unit === "requests" || row.unit === item.unit,
    );
  const share = Math.max(
    0,
    ...rows.map((row) => (row.limit ? row.used / row.limit : 0)),
  );
  return {
    provider: item.id,
    rows,
    resets: Math.ceil(now() / 86400) * 86400,
    share,
    near: share >= 0.8,
    full: false,
    checked: "2026-12-27",
  };
}
const cloudStatus = () => ({
  checked: "2026-12-27",
  check: keyCheck,
  providers: sampleProviders.map((item) => ({
    ...item,
    hasKey: keys.has(item.id),
    meter: sampleMeter(item),
  })) as Provider[],
});
function cloudNow() {
  const item = sampleProviders.find(({ id }) => id === settings.cloud_provider);
  value.runtime.keyCheck = keyCheck;
  value.runtime.cloud =
    settings.speech_source === "cloud" && item
      ? { id: item.id, name: item.name, meter: sampleMeter(item) }
      : null;
}
cloudNow();
if (state === "command") {
  setTimeout(() => {
    value.runtime.latestText = "Start a 25 minute timer.";
    value.runtime.command = {
      id: "sample",
      kind: "timer",
      message: "Timer started for 25 minutes",
      canUndo: true,
    };
  }, 700);
}
if (
  new URLSearchParams(location.search).get("surface") === "island" &&
  !new URLSearchParams(location.search).has("quiet")
) {
  planner.timer = {
    id: "active",
    session: "preview-focus",
    title: "Read for twenty minutes",
    task_id: "sample-task",
    mode: "countdown",
    phase: "work",
    status: "running",
    remaining: 1122,
    ends_at: now() + 1122,
    work: 1500,
    short_break: 300,
    long_break: 900,
    completed: 0,
    rounds: 4,
    phase_index: 0,
  };
  planner.notifications = [
    {
      id: "preview-alarm",
      title: "Stretch break",
      detail: "Scheduled alarm",
      owner: "alarm:sample-alarm",
      url: "",
      due: now() - 1,
      created: now() - 1,
      expires: null,
      dismissed: false,
      revision: 0,
      presented_revision: -1,
      kind: "alarm",
    },
    {
      id: "preview-contest",
      title: "Codeforces round",
      detail: "Starts soon",
      owner: "contest:sample-contest",
      url: "https://codeforces.com/contests",
      due: now() - 1,
      created: now() - 1,
      expires: now() + 8100,
      dismissed: false,
      revision: 0,
      presented_revision: -1,
      kind: "contest",
      contest: planner.contests[0],
    },
    {
      id: "preview-task",
      title: "Review notes",
      detail: "Task reminder",
      owner: "task:sample-task",
      url: "",
      due: now() - 1,
      created: now() - 1,
      expires: null,
      dismissed: false,
      revision: 0,
      presented_revision: -1,
      kind: "task",
    },
  ];
}
if (new URLSearchParams(location.search).has("quiet")) planner.alarms = [];
function snapshot() {
  planner.now = now();
  if (planner.timer?.status === "running")
    planner.timer.remaining = Math.max(0, planner.timer.ends_at - now());
  planner.nextAlarm =
    planner.alarms
      .filter((a) => a.enabled && a.due > now())
      .sort((a, b) => a.due - b.due)[0] ?? null;
  planner.pendingCount = planner.notifications.filter(
    (n) => !n.dismissed && n.due <= now(),
  ).length;
  planner.counts = {
    tasks: planner.tasks.length,
    alarms: planner.alarms.length,
    contests: planner.contests.length,
  };
  value.planner = planner;
  return structuredClone(planner);
}
let clearedStats = false;
/** Invented days: a year with ?full, one day with ?days=1, and so on. */
function sampleSummary(): Summary {
  const query = new URLSearchParams(location.search);
  const today = Math.floor((Date.now() / 1000 + 19800) / 86400);
  const count = clearedStats
    ? 0
    : Number(query.get("days") ?? (query.has("full") ? 365 : 9));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const iso = (day: number) => new Date(day * 864e5).toISOString().slice(0, 10);
  const apps = ["VS Code", "WhatsApp", "Chrome", "Slack", "Word"];
  const days: VoiceDay[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const day = today - i,
      weekend = [0, 6].includes(new Date(day * 864e5).getUTCDay());
    const season = 0.55 + 0.45 * Math.sin(i / 23) + 0.25 * Math.sin(i / 7.3);
    const roll = random();
    if (i && (roll < (weekend ? 0.42 : 0.1) || (i > 118 && i < 131))) continue;
    const words = i
      ? Math.round(
          (90 + 900 * Math.max(0.05, season) * random()) *
            (weekend ? 0.5 : 1) *
            (random() > 0.95 ? 2.1 : 1),
        )
      : (value.runtime.today?.words ?? 420);
    const usual = 14.5 + 5.2 * Math.sin(i / 31) + (random() - 0.5) * 4;
    const shape = Array.from({ length: 24 }, (_, hour) =>
      hour < 8 || hour > 23
        ? 0
        : Math.max(0, random() * Math.exp(-((hour - usual) ** 2) / 22) - 0.12),
    );
    const sum = shape.reduce((a, b) => a + b, 0) || 1;
    days.push({
      date: iso(day),
      words,
      seconds: words / 2.4,
      recordings: Math.max(1, Math.round(words / 45)),
      hours: shape.map((part) => Math.round((part / sum) * words)),
      app: apps[Math.floor(random() * apps.length)],
      use: {},
    });
  }
  const runs: [string, string, number][] = [];
  let from = -1,
    last = -9,
    length = 0;
  const close = () => {
    if (length > 1) runs.push([iso(from), iso(last), length]);
  };
  for (const { date } of days) {
    const day = dayIndex(date);
    if (day - last > 2) {
      close();
      from = day;
      length = 0;
    }
    last = day;
    length++;
  }
  close();
  const best = days.reduce<VoiceDay | null>(
    (top, day) => (!top || day.words > top.words ? day : top),
    null,
  );
  const week = [820, 1310, 640, 0, 1760, 210, 0];
  const have = {
    streak: Math.max(length, ...runs.map((run) => run[2])),
    words: days.reduce((sum, day) => sum + day.words, 0),
  };
  return {
    rewards: themeList.flatMap(({ id, earned }) =>
      earned
        ? [
            {
              theme: id,
              ...earned,
              have: Math.min(earned.goal, have[earned.kind]),
              won: have[earned.kind] >= earned.goal,
            },
          ]
        : [],
    ),
    today: iso(today),
    days,
    streak: {
      current: length,
      best: Math.max(length, ...runs.map((run) => run[2])),
      runs,
      since: runs.at(-1)?.[0] ?? "",
      restsLeft: 1,
      today: days.length > 0,
    },
    typingSpeed: 40,
    best: best && { date: best.date, words: best.words },
    longest: days.length ? 212 : 0,
    recap:
      count > 20
        ? {
            monday: iso(
              today - ((new Date(today * 864e5).getUTCDay() + 6) % 7) - 7,
            ),
            words: week,
            total: 4740,
            before: 4110,
            saved: 4900,
            seconds: 1900,
            days: 5,
            app: "VS Code",
          }
        : null,
    use: Object.fromEntries(
      Object.entries(used).map(([name, today]) => {
        const times = (n: number) =>
          Object.fromEntries(
            Object.entries(today).map(([unit, amount]) => [unit, amount * n]),
          );
        return [name, { today, week: times(4), all: times(19) }];
      }),
    ),
  };
}
/** The engine reads real keys. This follows the page's own keys instead. */
let stopListening = () => {};
function listenForKeys() {
  stopListening();
  const capture = (value.runtime.hotkeyCapture = {
    state: "listening" as "listening" | "done" | "cancelled",
    keys: "",
    value: "",
    problem: "",
    warning: "",
  });
  const names: Record<string, string> = {
    Control: "ctrl",
    Alt: "alt",
    Shift: "shift",
    Meta: "win",
    " ": "space",
  };
  const heard = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const held = [
      event.ctrlKey && "ctrl",
      event.altKey && "alt",
      event.shiftKey && "shift",
      event.metaKey && "win",
    ].filter(Boolean) as string[];
    const key = names[event.key] ?? event.key.toLowerCase();
    capture.keys = held.join("+");
    if (event.type === "keyup") return;
    capture.problem = "";
    if (held.includes(key)) return;
    if (key === "escape") {
      capture.state = "cancelled";
      return;
    }
    if (!held.length && !/^f\d+$/.test(key)) {
      capture.problem = `You need ${hotkeyName(key)} for typing. Add Ctrl, Alt or Win to it.`;
      return;
    }
    capture.value = [...held, key].join("+");
    if (capture.value === "ctrl+c")
      capture.warning =
        "Many apps use Ctrl + C. They won't get it while VoicePrompt runs.";
    capture.state = "done";
  };
  window.addEventListener("keydown", heard, true);
  window.addEventListener("keyup", heard, true);
  stopListening = () => {
    window.removeEventListener("keydown", heard, true);
    window.removeEventListener("keyup", heard, true);
    value.runtime.hotkeyCapture = null;
  };
}
export async function previewRequest(
  method: string,
  p: Record<string, unknown>,
): Promise<unknown> {
  if (method === "models.list")
    return {
      models: sampleModels.map((model) => ({
        ...model,
        selected: model.id === settings.selected_model_id,
        diskBytes: model.installed ? model.downloadBytes : 0,
      })),
      operation: structuredClone(modelOperation),
      catalogVersion: bundledModels.version,
    };
  if (method === "models.compare") {
    const heard =
      "Gardening is a good way to clear your head. I think a pleasant place with a few plants makes people calmer.";
    const comparison: Comparison = {
      source: "recording",
      state: "running",
      step: "The processor is reading it…",
      verdict: "",
      message: "",
      seconds: 9,
      rows: [],
    };
    value.runtime.comparison = comparison;
    value.runtime.working = true;
    setTimeout(() => {
      comparison.rows.push({
        way: "cpu",
        text: heard,
        seconds: 3.4,
        wrong: 0,
        problem: "",
      });
      comparison.step = "The graphics chip is reading it…";
    }, 1500);
    setTimeout(() => {
      comparison.rows.push({
        way: "full",
        text: heard.replace("few plants", "few plans"),
        seconds: 1.6,
        wrong: 1,
        problem: "",
      });
      comparison.state = "done";
      comparison.verdict = "full";
      comparison.message =
        "Your graphics chip writes all but one word the same as the processor, 2.1 times as fast.";
      value.runtime.working = false;
    }, 4500);
    return { ok: true };
  }
  if (method === "models.compare.dismiss") {
    value.runtime.comparison = null;
    return { ok: true };
  }
  if (method === "models.catalog.status" || method === "models.refresh")
    return structuredClone(catalogStatus);
  if (method === "models.preferences") {
    catalogStatus.enabled = Boolean(p.enabled);
    return structuredClone(catalogStatus);
  }
  if (method === "models.download") {
    const model = sampleModels.find((m) => m.id === p.id);
    if (!model) throw new Error("Choose a sample model.");
    const generation = ++modelDownload;
    modelOperation = {
      state: "downloading",
      id: model.id,
      completed: 0,
      total: model.downloadBytes,
    };
    setTimeout(() => {
      if (generation !== modelDownload) return;
      model.installed = true;
      model.ownership = "owned";
      modelOperation = { state: "complete", id: model.id };
    }, 1200);
    return { ok: true };
  }
  if (method === "models.cancel") {
    modelDownload++;
    modelOperation = { ...modelOperation, state: "cancelled" };
    return { ok: true };
  }
  if (method === "models.select") {
    const model = sampleModels.find((m) => m.id === p.id && m.installed);
    if (!model) throw new Error("Download the sample model first.");
    settings.selected_model_id = model.id;
    settings.speech_source = "local";
    settings.backend = model.engine as Settings["backend"];
    value.runtime.ready = true;
    value.runtime.status = "ready";
    return { ok: true };
  }
  if (method === "models.delete") {
    const model = sampleModels.find((m) => m.id === p.id);
    if (model) {
      modelOperation = {
        state: "deleted",
        id: model.id,
        freedBytes: model.installed ? model.downloadBytes : 0,
      };
      model.installed = false;
      if (settings.selected_model_id === model.id) {
        settings.selected_model_id = "none";
        value.runtime.ready = false;
        value.runtime.status = "idle";
      }
    }
    return { ok: true };
  }
  if (
    method === "dictation.paste" ||
    method === "dictation.dismiss" ||
    method === "clipboard.copy"
  ) {
    value.runtime.deliveryPending = false;
    value.runtime.insertionStatus =
      method === "dictation.paste" ? "sent" : "copied";
    return { ok: true };
  }
  if (method === "dictation.correct") {
    value.runtime.latestText = String(p.text);
    return { ok: true };
  }
  if (method === "cloud.status") return cloudStatus();
  if (method === "cloud.key.save") {
    if (String(p.key).trim().length < 8)
      throw new Error(
        "That doesn't look like a key. Copy it again from the provider's page.",
      );
    keys.add(String(p.provider));
    keyCheck = {
      provider: String(p.provider),
      state: "good",
      message: "Preview only: nothing was saved or checked.",
    };
    return cloudStatus();
  }
  if (method === "cloud.key.remove") {
    keys.delete(String(p.provider));
    keyCheck = null;
    return cloudStatus();
  }
  if (method === "stats.summary") return sampleSummary();
  if (method === "stats.clear") {
    clearedStats = true;
    return { ok: true };
  }
  if (method === "hotkey.capture") {
    listenForKeys();
    return { ok: true };
  }
  if (method === "hotkey.capture.stop") {
    stopListening();
    return { ok: true };
  }
  if (method === "command.undo") {
    value.runtime.command = null;
    return { ok: true };
  }
  if (method === "bootstrap") {
    cloudNow();
    snapshot();
    return structuredClone(value);
  }
  if (method === "runtime") return structuredClone(value.runtime);
  if (method === "planner.snapshot") return snapshot();
  if (method === "microphone.list") return ["Sample microphone"];
  if (method === "prepare" || method === "microphone.check") {
    value.runtime.ready = true;
    value.runtime.status = "ready";
    value.runtime.detail = "Preview only: no microphone or model was accessed.";
  } else if (method === "settings.save") Object.assign(settings, p.settings);
  else if (method === "record.start") {
    value.runtime.recording = true;
    value.runtime.status = "recording";
  } else if (
    ["record.stop", "record.cancel", "record.discard"].includes(method)
  ) {
    value.runtime.recording = false;
    value.runtime.status = "ready";
  } else if (method === "history.list") {
    const items = value.history.filter((h) =>
      h.text.toLowerCase().includes(String(p.query ?? "").toLowerCase()),
    );
    return { items, total: items.length };
  } else if (method === "history.item")
    return value.history.find((item) => item.id === p.id);
  else if (method === "history.clear") value.history = [];
  else if (method === "history.delete")
    value.history = value.history.filter((h) => h.id !== p.id);
  else if (method === "planner.task.save") {
    const old = planner.tasks.find((t) => t.id === p.id);
    const item = {
      id: String(p.id ?? id()),
      title: String(p.title),
      notes: String(p.notes ?? ""),
      due: (p.due as number) ?? null,
      done: old?.done ?? false,
    };
    planner.tasks = old
      ? planner.tasks.map((t) => (t.id === old.id ? item : t))
      : [...planner.tasks, item];
  } else if (method === "planner.task.complete") {
    const item = planner.tasks.find((t) => t.id === p.id);
    if (item) item.done = !item.done;
  } else if (method === "planner.delete") {
    if (p.kind === "task")
      planner.tasks = planner.tasks.filter((t) => t.id !== p.id);
    if (p.kind === "alarm")
      planner.alarms = planner.alarms.filter((a) => a.id !== p.id);
  } else if (method === "planner.timer.start")
    planner.timer = {
      id: "active",
      session: id(),
      title: String(p.title),
      task_id: (p.taskId as string) ?? null,
      mode: (p.mode as Timer["mode"]) ?? "countdown",
      phase: "work",
      status: "running",
      remaining: Number(p.seconds),
      ends_at: now() + Number(p.seconds),
      work: Number(p.seconds),
      short_break: Number(p.shortBreak ?? 300),
      long_break: Number(p.longBreak ?? 900),
      completed: 0,
      rounds: Number(p.rounds ?? 4),
      phase_index: 0,
    };
  else if (method === "planner.timer.action" && planner.timer) {
    const timer = planner.timer;
    if (p.action === "pause") timer.status = "paused";
    if (p.action === "resume") {
      timer.status = "running";
      timer.ends_at = now() + timer.remaining;
    }
    if (p.action === "cancel") timer.status = "cancelled";
    if (p.action === "restart") {
      timer.remaining = timer.work;
      timer.ends_at = now() + timer.work;
      timer.status = "running";
    }
  } else if (method === "planner.alarm.save") {
    const date = p.localDue
      ? new Date(String(p.localDue))
      : new Date(Number(p.due) * 1000);
    const alarm = {
      id: String(p.id ?? id()),
      title: String(p.title),
      due: date.getTime() / 1000,
      weekdays: (p.weekdays as number[]) ?? [],
      hour: date.getHours(),
      minute: date.getMinutes(),
      timezone: "Asia/Kolkata",
      enabled: true,
    };
    planner.alarms = [
      ...planner.alarms.filter((a) => a.id !== alarm.id),
      alarm,
    ];
  } else if (method === "planner.alarm.toggle") {
    const item = planner.alarms.find((a) => a.id === p.id);
    if (item) item.enabled = !item.enabled;
  } else if (method === "planner.notification.act")
    planner.notifications = planner.notifications.filter((n) => n.id !== p.id);
  else if (method === "planner.notification.presented") {
    const notice = planner.notifications.find((n) => n.id === p.id);
    if (notice) notice.presented_revision = notice.revision;
  } else if (method === "planner.notifications.presented") {
    for (const item of p.items as { id: string; revision: number }[]) {
      const notice = planner.notifications.find((n) => n.id === item.id);
      if (notice) notice.presented_revision = item.revision;
    }
  } else if (method === "planner.preferences")
    Object.assign(planner.preferences, p);
  else if (method === "planner.contests.mute") {
    const contest = planner.contests.find((c) => c.id === p.id);
    if (contest) contest.muted = !contest.muted;
  } else if (method === "planner.item") {
    return planner.tasks.find((item) => item.id === p.id);
  } else if (method === "planner.page") {
    const key = `${p.kind}s` as "tasks" | "alarms" | "contests";
    return { items: planner[key], total: planner[key].length };
  } else if (method === "clipboard.copy")
    await navigator.clipboard.writeText(
      String(p.text ?? value.runtime.latestText),
    );
  snapshot();
  return { ok: true };
}
