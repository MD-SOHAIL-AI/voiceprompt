# VoicePrompt design

Your voice moves a scene. That is the whole idea: the app at rest is a calm place,
and when you talk, the place answers. Every theme is one such place, with its own
subject, type and floating window. **Rift** is the main one: two dark doors open
into light, and your words appear in it.

## The mark

Light through two open doors, in five rays of different length. Below 40 px three
wider rays. `scripts/generate_icons.py` draws every file from one set of numbers:
the Windows icon, the tray icons, the installer pictures and `docs/images/logo.png`
(`logo.svg` is the same drawing). `Mark` in `desktop/src/components/ui.tsx` draws it
in the interface, in the colours of the theme.

Keep the rays in order, and give the mark one ray's width of free space.

## Themes

`desktop/src/themes.ts` holds all 32. A theme names its group, layout, typefaces,
word size, six colours and the colours of its mark; `themeTokens` works out every
other shade. `themes.test.ts` checks the contrast of all of them: 4.5:1 for text,
3:1 for the edges of controls.

| Token | Role |
| --- | --- |
| `background`, `surface`, `input`, `rail` | Page, raised, sunken, behind dialogs |
| `word-ink` | Spoken words, on the scene |
| `scene-muted` | Quiet text on the scene |
| `primary` | The one main action on a view, and the place you are in |
| `live` | On: an enabled switch |
| `accent` | Selection, focus and links |
| `amber` | Something is due. Nothing else is amber |
| `danger` | Something failed or will be deleted |
| `island`, `island-ink`, `rim` | The floating window |

To add one: a scene in `desktop/src/scenes/list/<id>.ts`, an entry in `themes.ts`,
and its two still pictures in `assets/stills` and `assets/pills`. Subjects are
places, instruments and phenomena, drawn from scratch. No film, game, brand or
character, and no recolour of another theme.

## Scenes

A scene is a WebGL2 fragment shader or a canvas drawing, 1 to 3 kB, loaded only
when its theme is chosen. It gets 32 voice levels, a clock, and a pose: where its
subject stands on Home, while you talk, or on the strip beside a page.
`scenes/runner.ts` decides when to draw:

- 60 frames a second only while someone talks to the large window, 30 in the
  floating window and while the scene drifts.
- After 25 seconds without a pointer or key, or when the window loses focus, the
  scene comes to rest and the drawing loop ends. A window that is hidden or in the
  tray draws nothing.
- Slow graphics get a softer picture instead of a stuttering one. Without WebGL, the
  still picture stands in.
- Reduced motion in Windows, or the switch in Settings, shows one still frame.

## Layout

- No sidebar. Home fills the window, and four places sit at the bottom: Home,
  History, Timers, Settings. A page opens over the scene like a door and leaves a
  strip of it on the right, which leads back Home.
- Home has the same blocks in every theme: the words, a clock or today's count, and
  recent texts. A layout (`centre`, `side`, `top`, `low`, `tape`, `deck`) only says
  where they go, so that text never sits on the subject.
- While you talk, everything but your words, the clock and the destination leaves.
- Lists are open rows. Boxes are for things that interrupt.
- The smallest window is 800 by 560.

## The floating window

Sizes are shared by `styles.css` and `desktop/src-tauri/src/island.rs`:

| State | Size | Shows |
| --- | --- | --- |
| Compact | 156 × 40 | Key hint, timer, alarm, reminders |
| Live | 264 × 46 | The scene, elapsed time and Cancel; Writing and the app; Pasted; or Not pasted with Paste and Copy |
| Peek | 344 × 108 | A reminder for eight seconds, with Dismiss and Snooze |
| Panel | 360 × 460 | Voice, Focus, Alarms, Reminders |

It grows upwards from a fixed bottom edge. The native window grows before the pill
and shrinks after it. While listening, a click never opens the panel, because that
would take the cursor away from the app that is about to receive the text.

## Motion

Motion reports state. The scene opens when you talk and closes when the text is
done, words settle in as they are heard, the lit plate glides to the place you
chose, a page opens like a door, and a new theme spreads from the card you pressed.
Only `transform`, `opacity` and the canvas move.

## Words

Say what happened and what to do next, in everyday words. Buttons name their
action. A hint earns its place only when the label alone would mislead.
