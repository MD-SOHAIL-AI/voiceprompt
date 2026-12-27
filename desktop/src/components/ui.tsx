import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { rays } from "../scenes/draw";
import {
  useId,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { act } from "../lib/backend";
import { countdown, hotkeyParts } from "../lib/format";
import { useTheme } from "../lib/preferences";

export function Button({
  children,
  className = "",
  tone = "default",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "default" | "primary" | "danger" | "ghost";
}) {
  return (
    <button type="button" className={`button ${tone} ${className}`} {...props}>
      {children}
    </button>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Toggle({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="toggle-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        className="switch"
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
    </label>
  );
}
export function Modal({
  open,
  onClose,
  title,
  description,
  className = "",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="dialog-backdrop" />
        <DialogPrimitive.Content
          className={`dialog-content ${className}`}
          onOpenAutoFocus={(event) => {
            // Start at the dialog itself, not on its close button.
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          {...(!description ? { "aria-describedby": undefined } : {})}
        >
          <div className="dialog-heading">
            <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
            <DialogPrimitive.Close asChild>
              <Button tone="ghost" aria-label="Close dialog">
                <X size={18} />
              </Button>
            </DialogPrimitive.Close>
          </div>
          {description && (
            <DialogPrimitive.Description>
              {description}
            </DialogPrimitive.Description>
          )}
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Mark size={52} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
export function useAction() {
  const [pending, setPending] = useState(false);
  async function run<T = { ok: boolean }>(
    method: string,
    params: Record<string, unknown> = {},
  ): Promise<T | undefined> {
    setPending(true);
    try {
      return await act<T>(method, params);
    } catch {
      return undefined;
    } finally {
      setPending(false);
    }
  }
  return { pending, run };
}
/** Five rays of light through one opening. Below 40 px three fatter ones. */
const markShapes = {
  large: rays,
  small: [
    [6, 36, 0.36],
    [36, 64, 0.2],
    [64, 94, 0.42],
  ].map(([from, to, reach], i) => {
    const mix = (a: number, b: number) => a + (b - a) * reach;
    const left = from + (i ? 2.4 : 0),
      right = to - (i < 2 ? 2.4 : 0),
      y = mix(87, -2),
      a = mix(50, left),
      b = mix(50, right);
    return `M${left} -2L${a.toFixed(2)} ${y.toFixed(2)}L${((a + b) / 2).toFixed(2)} ${(y + ((b - a) / 2) * 1.5).toFixed(2)}L${b.toFixed(2)} ${y.toFixed(2)}L${right} -2Z`;
  }),
};
export function Mark({
  size = 24,
  busy = false,
  className = "",
}: {
  size?: number;
  busy?: boolean;
  className?: string;
}) {
  const clip = useId();
  const lit = useTheme() === "rift";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`mark ${busy ? "busy" : ""} ${className}`}
    >
      <clipPath id={clip}>
        <rect width="100" height="100" rx="23" className="mark-corner" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" className="mark-back" />
        {lit && (
          <>
            <linearGradient
              id={`${clip}-light`}
              gradientUnits="userSpaceOnUse"
              x1="0"
              x2="0"
              y1="0"
              y2="84"
            >
              <stop offset="0" stopColor="#fff" />
              <stop offset=".4" stopColor="#c6deff" />
              <stop offset=".78" stopColor="#5a8cff" />
              <stop offset="1" stopColor="#2440ea" />
            </linearGradient>
            <path d="M3 -2L50 93L97 -2Z" fill="#1a36d8" />
            <path d="M7 -2L50 88L93 -2Z" fill="#0f1d7c" />
          </>
        )}
        {markShapes[size < 40 ? "small" : "large"].map((d, i) => (
          <path
            key={i}
            d={d}
            className={`ray ${i % 2 ? "ray-2" : "ray-1"}`}
            style={lit ? { fill: `url(#${clip}-light)` } : undefined}
          />
        ))}
      </g>
    </svg>
  );
}
/** A ring that empties as time passes. */
export function TimeRing({
  value,
  size = 20,
  paused = false,
}: {
  value: number;
  size?: number;
  paused?: boolean;
}) {
  const left = 1 - Math.max(0, Math.min(1, value));
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`time-ring ${paused ? "paused" : ""}`}
    >
      <circle cx="10" cy="10" r="7.5" />
      <circle
        cx="10"
        cy="10"
        r="7.5"
        className="left"
        pathLength={100}
        strokeDasharray={`${(left * 100).toFixed(1)} 100`}
      />
    </svg>
  );
}
export function KeyCap({
  children,
  down = false,
}: {
  children: ReactNode;
  down?: boolean;
}) {
  return <kbd className={down ? "down" : undefined}>{children}</kbd>;
}
/** Every key of a shortcut on its own cap, so a long one can wrap. */
export function Keys({ keys, down }: { keys: string; down?: boolean }) {
  const parts = hotkeyParts(keys);
  return (
    <span className="keys">
      {parts.map((part, index) => (
        <span key={part}>
          {index > 0 && <span className="sr-only"> and </span>}
          <KeyCap down={down}>{part}</KeyCap>
        </span>
      ))}
    </span>
  );
}
/** Digits in fixed cells, so a running clock never shifts sideways. */
export function Clock({ seconds }: { seconds: number }) {
  return (
    <span className="clock">
      {[...countdown(seconds)].map((character, i) =>
        /\d/.test(character) ? <i key={i}>{character}</i> : character,
      )}
    </span>
  );
}
