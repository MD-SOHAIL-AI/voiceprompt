import { Component, Fragment, type ReactNode } from "react";
import { isNative, native } from "../lib/backend";
import { Button, Mark } from "./ui";

/** Where it stopped, without the message, which could quote a text. */
export const placeOf = (error: unknown) =>
  error instanceof Error
    ? [
        error.name,
        ...(error.stack ?? "")
          .split("\n")
          .filter((line) => /^\s*at /.test(line))
          .slice(0, 6)
          .map((line) => line.trim()),
      ].join(" ")
    : typeof error;

/**
 * React takes a whole window down when one part of it fails, and leaves an
 * empty page. This starts the page again by itself, and if that does not help
 * it says so and keeps the window usable.
 */
export class Recover extends Component<
  { children: ReactNode; quiet?: boolean },
  { failed: boolean; round: number }
> {
  state = { failed: false, round: 0 };
  private times: number[] = [];
  private timer?: ReturnType<typeof setTimeout>;

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    void native("page_trouble", { place: placeOf(error) }).catch(
      () => undefined,
    );
    const now = Date.now();
    this.times = [...this.times.filter((at) => now - at < 60_000), now];
    if (this.times.length <= 2) this.timer = setTimeout(this.again, 60);
  }

  componentWillUnmount() {
    clearTimeout(this.timer);
  }

  private again = () =>
    this.setState(({ round }) => ({ failed: false, round: round + 1 }));

  render() {
    if (!this.state.failed)
      return <Fragment key={this.state.round}>{this.props.children}</Fragment>;
    if (this.props.quiet || this.times.length < 2) return null;
    return (
      <div className="app-shell at-page">
        <header className="titlebar" data-tauri-drag-region />
        <main className="launch-screen" role="alert">
          <Mark size={72} />
          <h1>This page stopped</h1>
          <p>Your words and settings are safe. Dictation still works.</p>
          <div className="button-row">
            <Button tone="primary" onClick={() => location.reload()}>
              Open it again
            </Button>
            {isNative() && (
              <Button
                onClick={() =>
                  void native("window_action", { action: "close" })
                }
              >
                Close to tray
              </Button>
            )}
          </div>
        </main>
      </div>
    );
  }
}
