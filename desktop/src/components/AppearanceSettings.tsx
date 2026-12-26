import { useState, type MouseEvent } from "react";
import {
  themeStyle,
  updatePreferences,
  usePreferences,
} from "../lib/preferences";
import type { Preferences } from "../lib/preferences-model";
import { stills } from "../lib/stills";
import { hotkeyName } from "../lib/format";
import { useApp } from "../store";
import { themeGroups, themeList, themes, type ThemeId } from "../themes";
import { Mark, Toggle } from "./ui";

type Target = "app" | "night" | "day" | "island";

/** Which saved choice each tab changes. */
function chosen(p: Preferences, target: Target): ThemeId | "same" {
  if (target === "island") return p.islandTheme;
  return target === "day" ? p.dayTheme : p.theme;
}

export function AppearanceSettings() {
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
              {shown.map((theme) => (
                <label className="theme-card" key={theme.id}>
                  <input
                    type="radio"
                    name="theme"
                    value={theme.id}
                    checked={current === theme.id}
                    onClick={(event) => pick(theme.id, event)}
                    onChange={() => undefined}
                  />
                  <span className="theme-picture" style={themeStyle(theme.id)}>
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
                  <span className="theme-name">{theme.name}</span>
                </label>
              ))}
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
      <section className="settings-section">
        <h2>Motion</h2>
        <Toggle
          label="Moving scenes and transitions"
          hint="They rest when you do. Turn them off for a completely still app."
          checked={preferences.motion === "full"}
          onChange={(on) => updatePreferences({ motion: on ? "full" : "calm" })}
        />
      </section>
      <FloatingWindow />
    </div>
  );
}

function PillSample({ id }: { id: ThemeId }) {
  const hotkey = useApp((s) => s.settings?.hotkey ?? "right_ctrl");
  return (
    <span className="pill-sample" data-square={themes[id].square || undefined}>
      <Mark size={22} />
      {hotkeyName(hotkey)}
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
