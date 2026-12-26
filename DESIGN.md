# VoicePrompt design

The identity is called **Umbra**: your voice is the only bright thing in a dark
room. Everything rests in indigo ink; when VoicePrompt listens, the Dictation
stage and the floating pill light up ultraviolet and the voice turns ice white.

## The mark

A V sliced into five blades, quiet violet at the sides and ice in the middle.
The middle blade stands taller, like a text cursor. The same V is the shape of
the live waveform, the focus timer's sixty blades and the progress glyph, so the
logo is what the app does. `scripts/generate_icons.py` draws every file from one
set of numbers: the Windows icon, the tray icons (hinted for 16, 20, 24 and
32 px), the installer pictures and `docs/images/logo.png`. `Mark` in
`desktop/src/components/ui.tsx` is the same drawing as SVG.

Keep the blades in order, never recolour single ones, and give the mark at least
one blade width of free space. Below 24 px use the hinted drawing.

## Colour

`desktop/src/tokens.css` holds seven palettes (Umbra, Black, Forest, Graphite,
Ocean, Lavender, Sand), each in dark and light. Roles, not colours, are used in
`styles.css`:

| Token | Role |
| --- | --- |
| `rail`, `background`, `surface`, `input` | Window frame, page, raised, sunken |
| `stage`, `live` | The Dictation field at rest, and while it listens |
| `v-low`, `v-mid`, `v-high` | The voice at rest, quiet to loud |
| `l-low`, `l-mid`, `l-high` | The voice on `live` |
| `primary` | The one main action on a view |
| `accent` | Selection, focus and links |
| `amber` | Something is due. Nothing else is amber |
| `danger` | Something failed or will be deleted |

`live` is reserved for "this is on": listening, a running focus session, an
enabled switch, unsaved changes. Text needs 4.5:1 and control edges 3:1 in every
palette; `desktop/scripts/verify-appearance.cjs` measures both.

## Type

Mona Sans, bundled, variable in weight and width. Width carries expression: page
titles are wide, and the status word on Dictation stretches with your voice.
Body text is 14 px, transcripts 17 px. Running clocks use fixed digit cells so
they never shift.

## Layout

- A 40 px title bar and a 208 px rail share one dark frame; the page is a sheet
  with one rounded corner.
- Dictation is flush: the stage fills the top, the transcript sits below.
- Lists are open rows with hairlines or hover, not boxes. Boxes are for things
  that interrupt: notices, dialogs, the voice tile.
- Settings has six tabs. Changes that are not saved show a bar with Discard and
  Save settings.
- The smallest window is 800 by 560.

## The floating pill

Sizes are shared by `styles.css` and `desktop/src-tauri/src/island.rs`:

| State | Size | Shows |
| --- | --- | --- |
| Compact | 156 × 40 | Key hint, timer, alarm, reminders, Finishing, Pasted |
| Live | 264 × 46 | Voice, elapsed time and Cancel; or Not pasted with Paste and Copy |
| Peek | 344 × 108 | A reminder for eight seconds, with Dismiss and Snooze |
| Panel | 360 × 460 | Voice, Focus, Alarms, Reminders |

The pill grows upwards from a fixed bottom edge. The native window grows before
the pill and shrinks after it. While listening, a click never opens the panel,
because that would take the cursor away from the app that is about to receive the
text.

## Motion

Motion reports state: the stage lights in 240 ms, the pill changes size in
190 ms, the mark ripples while work runs. Nothing loops while the app is idle.
The waveform is drawn on a canvas only when a new microphone level arrives, with
no blur, no filters and no React render. Reduced motion turns all of it off.

## Words

Say what happened and what to do next, in everyday words. Buttons name their
action. A hint earns its place only when the label alone would mislead.
