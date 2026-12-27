import { useEffect, useState, type MouseEvent } from "react";
import { Lock } from "lucide-react";
import {
  themeStyle,
  updatePreferences,
  usePreferences,
} from "../lib/preferences";
import type { Preferences } from "../lib/preferences-model";
import { pillStills, stills } from "../lib/stills";
import { native, request } from "../lib/backend";
import { notify } from "../store";
import type { Reward, Summary } from "../lib/voiceprint";
import { themeGroups, themeList, themes, type ThemeId } from "../themes";
import { Toggle } from "./ui";

type Target = "app" | "night" | "day" | "island";

/** Which saved choice each tab changes. */
function chosen(p: Preferences, target: Target): ThemeId | "same" {
  if (target === "island") return p.islandTheme;
  return target === "day" ? p.dayTheme : p.theme;
}

/** What the engine says about earned themes. Empty until it has answered. */
function useRewards() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  useEffect(() => {
    void request<Summary>("stats.summary")
      .then((summary) => setRewards(summary.rewards ?? []))
      .catch(() => undefined);
  }, []);
  return rewards;
}

const goalText = ({ kind, goal }: Pick<Reward, "kind" | "goal">) =>
  kind === "words"
    ? `${goal.toLocaleString()} words spoken`
    : `${goal} days in a row`;

export function AppearanceSettings() {
  const rewards = useRewards();
  const preferences = usePreferences();
  const { followWindows, islandTheme } = preferences;
  const targets: { id: Target; name: string }[] = [
    ...(followWindows
      ? [
          { id: "night" as const, name: "App in dark mode" },
          { id: "day" as const, name: "App in light mode" },
        ]
      : [{ id: "app" as const, name: "App" }]),
    { id: "island", name: "Floating window" },
  ];
  const [picked, setTarget] = useState<Target>("app"),
    [group, setGroup] = useState<string>("All");
  const target = targets.some(({ id }) => id === picked)
    ? picked
    : targets[0].id;
  const current = chosen(preferences, target);
  const matching = target === "island" && islandTheme === "same";
  const pick = (id: ThemeId, event?: MouseEvent) => {
    const from = event?.clientX
      ? { x: event.clientX, y: event.clientY }
      : undefined;
    updatePreferences(
      target === "island"
        ? { islandTheme: id }
        : target === "day"
          ? { dayTheme: id }
          : { theme: id },
      from,
    );
  };
  const shown = themeList.filter(
    (theme) => group === "All" || theme.group === group,
  );
  return (
    <div className="appearance-settings">
      <section className="settings-section wide">
        <div
          className="segments"
          role="radiogroup"
          aria-label="Choose a theme for"
        >
          {targets.map(({ id, name }) => (
            <label key={id}>
              <input
                type="radio"
                name="target"
                checked={target === id}
                onChange={() => setTarget(id)}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        {target === "island" && (
          <Toggle
            label="Match the app"
            hint="Turn this off to give the floating window a theme of its own."
            checked={matching}
            onChange={(same) =>
              updatePreferences({
                islandTheme: same ? "same" : preferences.theme,
              })
            }
          />
        )}
        {!matching && (
          <>
            <div
              className="chips"
              role="group"
              aria-label="Show one kind of theme"
            >
              {["All", ...themeGroups].map((name) => (
                <button
                  key={name}
                  aria-pressed={group === name}
                  onClick={() => setGroup(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <fieldset className="theme-grid" key={group}>
              <legend className="sr-only">
                {target === "island" ? "Floating window theme" : "App theme"}
              </legend>
              {shown.map((theme) => {
                const reward = rewards.find(({ theme: id }) => id === theme.id);
                // A theme already in use is never taken away.
                const locked =
                  !!theme.earned && !reward?.won && current !== theme.id;
                return (
                  <label
                    className="theme-card"
                    key={theme.id}
                    data-locked={locked || undefined}
                  >
                    <input
                      type="radio"
                      name="theme"
                      value={theme.id}
                      checked={current === theme.id}
                      disabled={locked}
                      onClick={(event) => pick(theme.id, event)}
                      onChange={() => undefined}
                    />
                    <span
                      className="theme-picture"
                      style={themeStyle(theme.id)}
                    >
                      {target === "island" ? (
                        <PillSample id={theme.id} />
                      ) : (
                        <img
                          src={stills[theme.id]}
                          alt=""
                          loading="lazy"
                          decoding="async"
                        />
                      )}
                    </span>
                    <span className="theme-name">
                      {theme.name}
                      {locked && <Lock size={13} aria-label="Not earned yet" />}
                    </span>
                    {locked && (
                      <span className="theme-goal">
                        <small>{goalText(theme.earned!)}</small>
                        <progress
                          max={theme.earned!.goal}
                          value={reward?.have ?? 0}
                          aria-label={`${theme.name} progress`}
                        />
                      </span>
                    )}
                  </label>
                );
              })}
            </fieldset>
          </>
        )}
        <Toggle
          label="Change with Windows light and dark"
          hint="Pick one theme for each, and VoicePrompt follows Windows."
          checked={followWindows}
          onChange={(on) => {
            updatePreferences({ followWindows: on });
            setTarget(on ? "night" : "app");
          }}
        />
      </section>
      <ContentsSize />
      <section className="settings-section">
        <h2>Picture</h2>
        <div className="wins">
          <div
            className="segments"
            role="radiogroup"
            aria-label="Picture quality"
          >
            {(
              [
                ["sharp", "Sharp and smooth"],
                ["light", "Light"],
              ] as const
            ).map(([id, name]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="detail"
                  checked={preferences.detail === id}
                  onChange={() => updatePreferences({ detail: id })}
                />
                <span>{name}</span>
              </label>
            ))}
          </div>
          <small>
            Sharp draws every scene in your screen&apos;s full quality. Light
            draws it softer, for a laptop that slows down while you dictate.
          </small>
        </div>
      </section>
      <section className="settings-section">
        <h2>Motion</h2>
        <Toggle
          label="Moving scenes and transitions"
          hint="They rest when you do. Turn them off for a completely still app."
          checked={preferences.motion === "full"}
          onChange={(on) => updatePreferences({ motion: on ? "full" : "calm" })}
        />
        <div className="wins">
          <span id="wins-label">Good moments</span>
          <div
            className="segments"
            role="radiogroup"
            aria-labelledby="wins-label"
          >
            {(
              [
                ["full", "Celebrate"],
                ["soft", "Just say it"],
                ["off", "Leave them out"],
              ] as const
            ).map(([id, name]) => (
              <label key={id}>
                <input
                  type="radio"
                  name="wins"
                  checked={preferences.wins === id}
                  onChange={() => updatePreferences({ wins: id })}
                />
                <span>{name}</span>
              </label>
            ))}
          </div>
          <small>
            Time saved after a dictation, records and new themes. All of it is
            counted on this computer.
          </small>
        </div>
      </section>
      <FloatingWindow />
    </div>
  );
}

const sizes = [
  [0.85, "Small"],
  [1, "Normal"],
  [1.15, "Large"],
  [1.3, "Larger"],
] as const;

/** How large the words and buttons are. The shell draws them, so it keeps it. */
function ContentsSize() {
  const [size, setSize] = useState(1);
  useEffect(() => {
    void native("contents_size")
      .then((kept) => typeof kept === "number" && setSize(kept))
      .catch(() => undefined);
  }, []);
  const choose = (next: number) => {
    setSize(next);
    void native("contents_size", { size: next }).catch((error) =>
      notify(String(error)),
    );
  };
  return (
    <section className="settings-section">
      <h2 id="size-title">Size</h2>
      <div className="wins">
        <div
          className="segments"
          role="radiogroup"
          aria-labelledby="size-title"
        >
          {sizes.map(([value, name]) => (
            <label key={name}>
              <input
                type="radio"
                name="contents-size"
                checked={Math.abs(size - value) < 0.01}
                onChange={() => choose(value)}
              />
              <span>{name}</span>
            </label>
          ))}
        </div>
        <small>
          Words and buttons in this window. In a small window they still shrink
          to fit.
        </small>
      </div>
    </section>
  );
}

function PillSample({ id }: { id: ThemeId }) {
  return (
    <span className="pill-sample" data-square={themes[id].square || undefined}>
      <img src={pillStills[id]} alt="" loading="lazy" decoding="async" />
    </span>
  );
}

function FloatingWindow() {
  const { islandEnabled, islandPinned, islandTransparency } = usePreferences();
  const glass = islandTransparency;
  return (
    <section className="settings-section">
      <h2>Floating window</h2>
      <Toggle
        label="Show the floating window"
        checked={islandEnabled}
        onChange={(on) => updatePreferences({ islandEnabled: on })}
      />
      <Toggle
        label="Keep it visible when idle"
        hint="Otherwise it appears only when something is happening."
        checked={islandPinned}
        disabled={!islandEnabled}
        onChange={(on) => updatePreferences({ islandPinned: on })}
      />
      <div className="island-transparency">
        <label htmlFor="island-transparency">
          Transparency{" "}
          <output htmlFor="island-transparency">
            {glass === 0 ? "Solid" : `${glass}%`}
          </output>
        </label>
        <input
          id="island-transparency"
          type="range"
          min="0"
          max="25"
          step="5"
          value={glass}
          disabled={!islandEnabled}
          aria-valuetext={glass === 0 ? "Solid" : `${glass}% transparent`}
          onChange={(event) =>
            updatePreferences({
              islandTransparency: Number(event.target.value),
            })
          }
        />
        <small>Text and controls stay solid. Drag the window to move it.</small>
      </div>
    </section>
  );
}
