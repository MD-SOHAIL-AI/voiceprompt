import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { act } from "../lib/backend";
import { countdown } from "../lib/format";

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
      <Mark size={36} />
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
/** Five blades of a sliced V: the outer ones quiet, the middle one the caret. */
export const markBlades = (() => {
  const count = 5,
    left = 2,
    pitch = 20 / 4.74,
    width = pitch * 0.74,
    slope = 0.86,
    thick = 8.4;
  const top = (x: number) => 3.1 + slope * (10 - Math.abs(x - 12));
  return Array.from({ length: count }, (_, i) => {
    const a = left + i * pitch,
      b = a + width;
    const f = (n: number) => n.toFixed(2);
    if (i === 2)
      return `M${f(a)} ${f(top(a) - 2.2)}L12 ${f(top(12) - 2.2)}L${f(b)} ${f(top(b) - 2.2)}V${f(top(b) + thick)}L12 ${f(top(12) + thick)}L${f(a)} ${f(top(a) + thick)}Z`;
    return `M${f(a)} ${f(top(a))}L${f(b)} ${f(top(b))}V${f(top(b) + thick)}L${f(a)} ${f(top(a) + thick)}Z`;
  });
})();
export function Mark({
  size = 24,
  busy = false,
  className = "",
}: {
  size?: number;
  busy?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`mark ${busy ? "busy" : ""} ${className}`}
    >
      {markBlades.map((d, i) => (
        <path key={i} d={d} className={`blade-${Math.abs(i - 2)}`} />
      ))}
    </svg>
  );
}
/** The mark lighting up blade by blade from the left, for elapsed time. */
export function MarkProgress({
  value,
  size = 20,
  paused = false,
}: {
  value: number;
  size?: number;
  paused?: boolean;
}) {
  // The blades span 2 to 22 of the 24 unit box.
  const clear = 100 * (1 - (2 + 20 * Math.max(0, Math.min(1, value))) / 24);
  return (
    <span
      className={`mark-progress ${paused ? "paused" : ""}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <Mark size={size} className="mark-track" />
      <span
        className="mark-fill"
        style={{ clipPath: `inset(0 ${clear.toFixed(1)}% 0 0)` }}
      >
        <Mark size={size} />
      </span>
    </span>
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
