import { create } from "zustand";
import type {
  Bootstrap,
  HubSnapshot,
  Page,
  Runtime,
  Settings,
  Task,
} from "./types";

export const settingsTabs = [
  "Voice",
  "Models",
  "Text",
  "Prompt mode",
  "Shortcuts",
  "Look",
  "Reminders",
  "App",
] as const;
export type SettingsTab = (typeof settingsTabs)[number];
interface Store {
  data: Bootstrap | null;
  runtime: Runtime | null;
  planner: HubSnapshot | null;
  settings: Settings | null;
  meter: number[];
  /** How many loudness readings this recording has had. */
  heard: number;
  page: Page;
  connected: boolean;
  settingsRecovery: boolean;
  error: string;
  toast: string;
  mutation: number;
  focusTask: Task | null;
  inboxOpen: boolean;
  /** A finished text is up on Home and needs room. */
  reading: boolean;
  settingsTab: SettingsTab;
  hydrate: (value: Bootstrap) => void;
  setPage: (page: Page) => void;
}
export const useApp = create<Store>((set) => ({
  data: null,
  runtime: null,
  planner: null,
  settings: null,
  meter: Array(32).fill(0),
  heard: 0,
  page: "Dictation",
  connected: false,
  settingsRecovery: false,
  error: "",
  toast: "",
  mutation: 0,
  focusTask: null,
  inboxOpen: false,
  reading: false,
  settingsTab: "Voice",
  hydrate: (value) =>
    set({
      data: value,
      runtime: value.runtime,
      planner: value.planner,
      settings: value.settings,
      connected: true,
      settingsRecovery: false,
      error: "",
    }),
  setPage: (page) => set({ page }),
}));
let toastTimer: ReturnType<typeof setTimeout>;
export function notify(message: string) {
  clearTimeout(toastTimer);
  useApp.setState({ toast: message });
  toastTimer = setTimeout(() => useApp.setState({ toast: "" }), 5500);
}
