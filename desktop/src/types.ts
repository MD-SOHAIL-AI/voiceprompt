import type { KeyCheck, Meter } from "./lib/providers";

export const pages = [
  "Dictation",
  "History",
  "Voiceprint",
  "Tasks",
  "Focus timer",
  "Alarms",
  "Contests",
  "Settings",
] as const;
export type Page = (typeof pages)[number];
export const timerPages = [
  "Tasks",
  "Focus timer",
  "Alarms",
  "Contests",
] as const satisfies readonly Page[];
export type SessionStatus =
  | "idle"
  | "ready"
  | "loading model"
  | "starting"
  | "recording"
  | "catching up"
  | "transcribing"
  | "error";
export type SoundPack =
  "classic" | "glass" | "marimba" | "tape" | "arcade" | "space";
export interface Settings {
  selected_model_id: string;
  config_version: number;
  onboarding_completed: boolean;
  backend:
    "whisper" | "moonshine" | "parakeet" | "nemotron" | "cohere" | "compact";
  nemotron_device: "cpu" | "vulkan";
  streaming_model: "tiny" | "small";
  cpu_threads: number;
  microphone: string;
  capture_mode: "auto" | "wasapi" | "mme";
  noise_suppression: boolean;
  hotkey: string;
  model: string;
  language: string;
  device: string;
  compute_type: string;
  beam_size: number;
  preload_model: boolean;
  idle_unload_minutes: number;
  paste_injection: boolean;
  remove_fillers: boolean;
  spoken_line_breaks: boolean;
  preserve_clipboard: boolean;
  startup_on_boot: boolean;
  vad_filter: boolean;
  whisper_phrase_decoding: boolean;
  max_history: number;
  recording_mode: "ptt" | "toggle";
  sound_feedback: boolean;
  sound_pack: SoundPack;
  win_sounds: boolean;
  speech_source: "local" | "cloud";
  cloud_provider: string;
  cloud_language: "en" | "ta" | "mix";
  tanglish_style: "latin" | "tamil";
  azure_resource: string;
  /** Providers that may hear recordings, and "prompts" for text to Gemini. */
  cloud_agreed: Record<string, boolean>;
  cloud_models: Record<string, string>;
  /** Named "groq:requests" and so on. */
  cloud_limits: Record<string, number>;
  prompt_mode: boolean;
  prompt_hotkey: string;
  edit_hotkey: string;
  pill_position_x: number;
  pill_position_y: number;
  replacements: Record<string, string>;
  snippets: Record<string, string>;
  repaste_hotkey: string;
  undo_hotkey: string;
  writing_styles: Record<AppKind, WritingStyle>;
}
export type HotkeyRole =
  "hotkey" | "repaste_hotkey" | "undo_hotkey" | "prompt_hotkey" | "edit_hotkey";
export interface HotkeyCapture {
  state: "listening" | "done" | "cancelled";
  /** The keys held right now. */
  keys: string;
  value: string;
  problem: string;
  warning: string;
}
export type AppKind = "code" | "chat" | "email" | "other";
export type WritingStyle = "as_said" | "relaxed" | "one_line" | "polished";
export interface Runtime {
  status: SessionStatus;
  ready: boolean;
  working: boolean;
  sessionId: number;
  elapsedSeconds: number;
  backlogSeconds: number;
  storageWarning?: string;
  credentialWarning?: string;
  recognitionPhase?: string;
  processingSeconds?: number;
  operationSeconds?: number;
  desiredSettingsRevision?: number;
  appliedSettingsRevision?: number;
  latestText: string;
  /** Words heard so far, from models that can tell while you talk. */
  liveText?: string;
  /** The app that will receive the text. */
  target?: { name: string; kind: AppKind } | null;
  /** What was said before a shortcut or a writing style changed it. */
  spokenText?: string;
  changedBy?: string;
  /** Something VoicePrompt did because you asked it to. */
  command?: {
    id: string;
    kind: string;
    message: string;
    canUndo?: boolean;
    page?: Page;
  } | null;
  /** Listening for the keys of a new shortcut. */
  hotkeyCapture?: HotkeyCapture | null;
  error: string;
  detail: string;
  failedAudio: boolean;
  recording: boolean;
  insertionStatus:
    | "none"
    | "pending"
    | "pasted"
    | "sent"
    | "copy"
    | "copied"
    | "removed"
    | "failed"
    | "cancelled";
  insertionReason?: string;
  deliveryPending?: boolean;
  deliverySessionId?: number;
  canPastePrevious?: boolean;
  canRetryRecent?: boolean;
  canRestoreClipboard?: boolean;
  deferReminders: boolean;
  download: Record<string, unknown>;
  runtimeInfo: string;
  plannerError: string;
  today?: {
    words: number;
    recordings: number;
    seconds: number;
    streak?: number;
    streakToday?: boolean;
  };
  /** What the last dictation came to. */
  lastSaved?: {
    id: string;
    words: number;
    seconds: number;
    saved: number;
  } | null;
  /** A milestone that the last dictation reached. */
  moment?: Moment | null;
  /** The cloud provider in use, with its day so far. */
  cloud?: { id: string; name: string; meter: Meter } | null;
  keyCheck?: KeyCheck | null;
  /** Why the model does not run the way that was chosen. */
  speechNote?: string;
  comparison?: Comparison | null;
  /** Why a local model wrote the last text instead of the cloud. */
  writtenBy?: string;
}
/** One recording, read by the processor and by the graphics chip. */
export interface Comparison {
  source: "recording" | "sample";
  state: "running" | "done" | "failed";
  step: string;
  verdict: "" | "full" | "careful" | "cpu";
  message: string;
  /** How long the recording is. */
  seconds: number;
  rows: {
    way: "cpu" | "full" | "careful";
    text: string;
    seconds: number;
    wrong: number;
    problem: string;
  }[];
}
export interface Moment {
  id: string;
  kind: "words" | "streak" | "day" | "longest" | "theme";
  title: string;
  detail: string;
  /** An earned theme. */
  theme?: string;
}
export interface Task {
  id: string;
  title: string;
  notes: string;
  due: number | null;
  done: boolean;
}
export interface Timer {
  id: string;
  session: string;
  title: string;
  task_id: string | null;
  mode: "countdown" | "pomodoro";
  phase: "work" | "short_break" | "long_break" | "finished";
  status: "running" | "paused" | "completed" | "cancelled";
  remaining: number;
  ends_at: number;
  work: number;
  short_break: number;
  long_break: number;
  completed: number;
  rounds: number;
  phase_index: number;
}
export interface Alarm {
  id: string;
  title: string;
  due: number;
  weekdays: number[];
  hour: number;
  minute: number;
  timezone: string;
  enabled: boolean;
}
export type Platform = "codeforces" | "leetcode" | "codechef" | "atcoder";
export interface Contest {
  id: string;
  platform: Platform;
  name: string;
  url: string;
  start: number;
  end: number;
  source: string;
  muted: boolean;
}
export interface Notice {
  id: string;
  title: string;
  detail: string;
  owner: string;
  url: string;
  due: number;
  created: number;
  expires: number | null;
  dismissed: boolean;
  revision: number;
  presented_revision?: number;
  kind: "alarm" | "timer" | "task" | "contest" | "summary";
  contest?: Contest | null;
}
export interface Preferences {
  id: string;
  timezone: string;
  reminder_sound: boolean;
  platforms: Platform[];
  contest_minutes: number;
  summary_hour: number;
  daily_summary: boolean;
  clist_username: string;
}
export interface HubSnapshot {
  tasks: Task[];
  timer: Timer | null;
  alarms: Alarm[];
  contests: Contest[];
  notifications: Notice[];
  pendingCount: number;
  now: number;
  nextAlarm: Alarm | null;
  preferences: Preferences;
  sources: { id: string; updated: number | null; error: string }[];
  syncing: boolean;
  counts: Record<"tasks" | "alarms" | "contests", number>;
}
export interface HistoryItem {
  truncated?: boolean;
  id: string;
  text: string;
  created_at: string;
  duration_seconds: number;
  source: string;
  app?: string;
}
export interface Bootstrap {
  version: 2;
  engineGeneration?: number;
  snapshotSequence?: number;
  settings: Settings;
  runtime: Runtime;
  planner: HubSnapshot | null;
  history: HistoryItem[];
}
export interface EngineEvent {
  version: 2;
  engineGeneration: number;
  event:
    | "runtime"
    | "planner"
    | "settings"
    | "meter"
    | "navigate"
    | "ready"
    | "fatal"
    | "protocol-error";
  sequence: number;
  payload: unknown;
}
export const platformNames: Record<Platform, string> = {
  codeforces: "Codeforces",
  leetcode: "LeetCode",
  codechef: "CodeChef",
  atcoder: "AtCoder",
};
export const statusLabels: Record<SessionStatus, string> = {
  idle: "Not ready yet",
  ready: "Ready",
  "loading model": "Preparing",
  starting: "Starting",
  recording: "Listening",
  "catching up": "Listening",
  transcribing: "Finishing",
  error: "Needs you",
};
