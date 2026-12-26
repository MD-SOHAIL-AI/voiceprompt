import {
  AppWindow,
  Code2,
  Globe,
  Mail,
  MessageCircle,
  Mic,
  NotebookPen,
  SquareTerminal,
} from "lucide-react";
import type { AppKind } from "../types";

const known: [RegExp, typeof Code2][] = [
  [/terminal|powershell|command prompt|bash/i, SquareTerminal],
  [/code|studio|idea|pycharm|sublime|cursor|vim|zed/i, Code2],
  [/whatsapp|discord|telegram|slack|teams|signal|messenger/i, MessageCircle],
  [/mail|outlook|thunderbird/i, Mail],
  [/chrome|edge|firefox|brave|opera|arc/i, Globe],
  [/notepad|notion|obsidian|onenote|word|keep/i, NotebookPen],
  [/voiceprompt/i, Mic],
];
const kinds = {
  code: Code2,
  chat: MessageCircle,
  email: Mail,
  other: AppWindow,
};
/** A plain symbol for the app a text went to. No brand logos. */
export function AppIcon({
  name,
  kind = "other",
  size = 16,
}: {
  name: string;
  kind?: AppKind;
  size?: number;
}) {
  const Icon =
    known.find(([pattern]) => pattern.test(name))?.[1] ?? kinds[kind];
  return <Icon size={size} aria-hidden="true" />;
}
