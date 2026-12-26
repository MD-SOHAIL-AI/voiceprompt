import { Monitor, Moon, Sun } from "lucide-react";
import { palettes, type Appearance } from "../lib/preferences-model";
import { updatePreferences, usePreferences } from "../lib/preferences";
import { Mark, Toggle } from "./ui";

const modes = [
  { id: "light", name: "Light", Icon: Sun },
  { id: "dark", name: "Dark", Icon: Moon },
  { id: "system", name: "System", Icon: Monitor },
] as const;
export function AppearanceSettings() {
  const appearance = usePreferences((p) => p.appearance);
  const palette = usePreferences((p) => p.palette);
  const enabled = usePreferences((p) => p.islandEnabled);
  const pinned = usePreferences((p) => p.islandPinned);
  const transparency = usePreferences((p) => p.islandTransparency);
  return (
    <div className="appearance-settings">
      <section className="settings-section">
        <h2>Theme</h2>
        <fieldset className="appearance-fieldset">
          <legend className="sr-only">Color theme</legend>
          <div className="theme-options">
            {palettes.map((p) => (
              <label className="theme-option" key={p.id}>
                <input
                  type="radio"
                  name="palette"
                  value={p.id}
                  checked={palette === p.id}
                  onChange={() => updatePreferences({ palette: p.id })}
                />
                <span>
                  <i
                    style={{ background: p.live, color: p.voice }}
                    aria-hidden="true"
                  >
                    <Mark size={30} />
                  </i>
                  {p.name}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="appearance-fieldset">
          <legend className="sr-only">Brightness</legend>
          <div className="segments">
            {modes.map(({ id, name, Icon }) => (
              <label key={id}>
                <input
                  type="radio"
                  name="appearance"
                  value={id}
                  checked={appearance === id}
                  onChange={() =>
                    updatePreferences({ appearance: id as Appearance })
                  }
                />
                <span>
                  <Icon size={16} />
                  {name}
                </span>
              </label>
            ))}
          </div>
          <small>System follows your Windows light or dark setting.</small>
        </fieldset>
      </section>
      <section className="settings-section">
        <h2>Floating pill</h2>
        <Toggle
          label="Show the floating pill"
          checked={enabled}
          onChange={(islandEnabled) => updatePreferences({ islandEnabled })}
        />
        <Toggle
          label="Keep it visible when idle"
          hint="Otherwise it appears only when something is happening."
          checked={pinned}
          disabled={!enabled}
          onChange={(islandPinned) => updatePreferences({ islandPinned })}
        />
        <div className="island-transparency">
          <label htmlFor="island-transparency">
            Pill transparency{" "}
            <output htmlFor="island-transparency">
              {transparency === 0 ? "Solid" : `${transparency}%`}
            </output>
          </label>
          <input
            id="island-transparency"
            type="range"
            min="0"
            max="25"
            step="5"
            value={transparency}
            disabled={!enabled}
            aria-valuetext={
              transparency === 0 ? "Solid" : `${transparency}% transparent`
            }
            onChange={(event) =>
              updatePreferences({
                islandTransparency: Number(event.target.value),
              })
            }
          />
          <small>Text and controls stay solid. Drag the pill to move it.</small>
        </div>
      </section>
    </div>
  );
}
