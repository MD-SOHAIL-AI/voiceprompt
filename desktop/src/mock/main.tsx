/* Temporary: a drawing of the new floating window for review. Never shipped. */
import { useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  AlarmClock, ArrowUpRight, Bell, Check, ClipboardPaste, Code2, Copy, Flame,
  Mic, MicOff, Pause, Plus, Square, Timer, X,
} from "lucide-react";
import "../fonts.css";
import "./mock.css";
import { arrange, bars, createPainter, resting, travelling } from "../scenes/engine";
import type { SceneModule } from "../scenes/types";
import { themes, themeTokens, themeType, type ThemeId } from "../themes";

const modules = import.meta.glob<SceneModule>("../scenes/list/*.ts", { import: "default", eager: true });
const voice = [0.1,0.3,0.2,0.5,0.32,0.6,0.42,0.2,0.5,0.82,0.55,0.36,0.7,0.9,0.6,0.78,0.4,0.3,0.5,0.7,0.85,0.6,0.4,0.55,0.75,0.9,0.66,0.38,0.5,0.78,0.6,0.84];
/** Where each picture's subject is in the 264 by 46 drawing, and how large it sits in the drop. */
const subject: Partial<Record<ThemeId, [number, number, number]>> = {
  singularity: [134, 23, 1.25], rift: [132, 27, 0.62], eclipse: [132, 23, 0.72],
  ink: [140, 24, 0.95], vinyl: [34, 23, 0.86], sunset: [134, 23, 0.95],
  bloom: [132, 25, 0.72], aurora: [120, 21, 0.9], ember: [140, 30, 0.8],
};
type Mood = "live" | "busy" | "rest";
function Art({ theme, w, mood }: { theme: ThemeId; w: number; mood: Mood }) {
  const box = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const scene = modules[`../scenes/list/${theme}.ts`], px = (box.current?.closest(".hero") ? 3 : 1.5) * devicePixelRatio, h = 36;
    const work = document.createElement("canvas"), painter = createPainter(work, scene);
    if (!painter || !box.current) { console.error("no painter " + theme); return; }
    const levels = new Float32Array(bars), time = 12.4;
    if (mood === "live") arrange(voice, scene.flow ?? "centre", levels);
    else if (mood === "busy") travelling(1.1, levels);
    else resting(time, levels);
    const [x, y, z] = subject[theme] ?? [134, 23, 0.9];
    painter.paint(w, h, {
      levels, time, pill: true, density: px,
      pose: scene.kind === "shader" ? (scene.pillPose ?? [0, 0, 0, 0]) : [0, 0, 0, 0],
      camera: [18 - x * z, 18 - y * z, z],
    });
    box.current.width = work.width; box.current.height = work.height;
    box.current.getContext("2d")!.drawImage(work, 0, 0);
    painter.dispose();
  }, []);
  return <canvas ref={box} className="art" style={{ width: w, height: 36 }} />;
}
/** The voice, drawn into the drop. */
function Strands({ n = 30, mood = "live" }: { n?: number; mood?: Mood }) {
  const id = useId().replace(/\W/g, "");
  return (
    <svg className="strands" width={n * 3.5} height="36" viewBox={`0 0 ${n * 3.5} 36`}>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={n * 3.5} y1="0" y2="0"><stop offset=".1" stopColor="var(--primary)" /><stop offset=".75" stopColor="var(--island-ink)" /></linearGradient>
      {Array.from({ length: n }, (_, i) => {
        const t = i / (n - 1);
        const level = mood === "busy" ? 0.05 + 0.95 * Math.exp(-(((t - 0.35) / 0.16) ** 2)) * (0.7 + 0.3 * voice[i % 32]) : Math.pow(voice[(i * 7 + 9) % 32], 0.9);
        const squeeze = Math.min(1, 0.12 + 1.25 * Math.pow(t, 0.8)) * Math.min(1, (1 - t) * 6 + 0.35);
        const h = Math.max(2, 27 * level * squeeze);
        return <rect key={i} x={i * 3.5} y={18 - h / 2} width="2" height={h} rx="1" fill={`url(#${id})`} opacity={1 - 0.45 * t * t} />;
      })}
    </svg>
  );
}
function Themed({ theme, children }: { theme: ThemeId; children: ReactNode }) {
  const t = themes[theme];
  const style = Object.fromEntries(Object.entries({ ...themeTokens(t), ...themeType(t) }).map(([k, v]) => [`--${k}`, v]));
  return <div className="themed" data-theme={theme} style={style as CSSProperties}>{children}</div>;
}
function Bar({ theme = "singularity", art = 36, mood = "rest", face, ring, children, hug }: {
  theme?: ThemeId; art?: number; mood?: Mood; hug?: boolean;
  /** Something happened: the drop turns into a plain sign. */
  face?: [tone: "good" | "bad" | "due" | "ink", icon: ReactNode];
  ring?: number | "spin"; children?: ReactNode;
}) {
  return (
    <Themed theme={theme}>
      <div className={`bar ${children ? "" : "drop-only"} ${hug ? "hug" : ""}`} data-size>
        {!face && <Art theme={theme} w={art} mood={mood} />}
        <span className={`drop ${face ? `face ${face[0]}` : ""}`}>
          {face?.[1]}
          {ring !== undefined && (
            <svg viewBox="0 0 36 36" className="ring"><circle cx="18" cy="18" r="16" className="ring-track" />
              <circle cx="18" cy="18" r="16" pathLength="100" strokeDasharray={ring === "spin" ? "26 100" : `${ring * 100} 100`} transform="rotate(-90 18 18)" /></svg>
          )}
        </span>
        {children}
      </div>
    </Themed>
  );
}
const Icon = ({ label, children }: { label: string; children: ReactNode }) => <button className="ib" aria-label={label}>{children}</button>;
const Act = ({ main, children }: { main?: boolean; children: ReactNode }) => <button className={`act ${main ? "main" : ""}`}>{children}</button>;

const tabs = [["Voice", Mic], ["Timer", Timer], ["Alarms", AlarmClock], ["Reminders", Bell]] as const;
function Open({ tab, count = 2, add, mood = "rest", children }: { tab: string; count?: number; add?: boolean; mood?: Mood; children: ReactNode }) {
  return (
    <Themed theme="singularity">
      <div className="open" data-size>
        <div className="sheet">{children}</div>
        <div className="foot">
          <Art theme="singularity" w={64} mood={mood} />
          <span className="drop" />
          <span className="tabs">
            {tabs.map(([name, I]) => (
              <button key={name} className={name === tab ? "on" : ""} aria-label={name}>
                <I size={16} strokeWidth={2.2} />{name === tab && name}
                {name === "Reminders" && name !== tab && count > 0 && <i>{count}</i>}
              </button>
            ))}
          </span>
          {add && <Icon label="Add"><Plus size={17} strokeWidth={2.4} /></Icon>}
          <Icon label="Open VoicePrompt"><ArrowUpRight size={17} strokeWidth={2.2} /></Icon>
        </div>
      </div>
    </Themed>
  );
}
function Cell({ name, note, was, children }: { name: string; note: string; was?: string; children: ReactNode }) {
  return <figure className="cell"><div className="stage">{children}</div><figcaption><b>{name}</b><p>{note}</p><small><span data-now /> {was && <>· was {was}</>}</small></figcaption></figure>;
}
const Listening = ({ theme }: { theme?: ThemeId }) => (
  <Bar theme={theme} mood="live" art={116}><Strands /><span className="num">0:09</span><Icon label="Cancel"><X size={16} strokeWidth={2.4} /></Icon></Bar>
);
const Done = () => (
  <Bar face={["good", <Check size={19} strokeWidth={3.2} />]}><span className="say end">Pasted 20 words <b className="plus">+23 s</b></span></Bar>
);
const Missed = () => (
  <Bar face={["bad", <MicOff size={17} strokeWidth={2.2} />]}><span className="say">Didn’t catch that</span><Act main>Retry</Act><Icon label="Discard"><X size={16} strokeWidth={2.4} /></Icon></Bar>
);
function Page() {
  return (
    <main data-shot="floating-window">
      <header><h1>VoicePrompt’s new floating window</h1><p>At rest it is a drop of your theme. It stretches into one line when it has something to say, and folds back after. Below the close-up, everything is drawn at its real size.</p></header>
      <section className="hero">
        <div><Bar /><small>Resting</small></div><div><Listening /><small>You talk, and your voice runs into the drop</small></div><div><Done /><small>The text lands, and the line folds back</small></div>
      </section>
      <h2>The moment in your screenshot</h2>
      <section className="compare">
        <figure><div className="old" id="old" /><figcaption><b>Now</b><p>Opened, after a recording with no words in it</p><small>360 × 460</small></figcaption></figure>
        <figure><div className="ghost"><span className="less" data-less="a" /><Missed /></div><figcaption><b>New, the same moment</b><p>The fix is in the line itself. Nothing to open.</p><small><span data-now /></small></figcaption></figure>
        <figure><div className="ghost"><span className="less" data-less="b" />
          <Open tab="Voice">
            <div className="problem"><p><b>Didn’t catch that.</b> Your recording is kept.</p><div><Act main>Retry</Act><Act>Discard</Act><Act>Check mic</Act></div></div>
          </Open></div><figcaption><b>New, opened</b><p>Click the drop and it grows up, never past this size</p><small><span data-now /></small></figcaption></figure>
      </section>
      <h2>Closed: always one line</h2>
      <section className="grid">
        <Cell name="Resting" note="Only the drop" was="156 × 40"><Bar /></Cell>
        <Cell name="Mouse over it" note="Shows your key. Click to open."><Bar><span className="say quiet">Hold <b>Right Ctrl</b></span></Bar></Cell>
        <Cell name="Listening" note="Your voice runs into the drop" was="264 × 46"><Listening /></Cell>
        <Cell name="Writing" note="One wave passes while the text is made" was="264 × 46"><Bar mood="busy" art={90}><Strands n={14} mood="busy" /><span className="say app"><Code2 size={16} strokeWidth={2.2} />VS Code</span></Bar></Cell>
        <Cell name="Finished" note="Then it folds back into the drop" was="264 × 46"><Done /></Cell>
        <Cell name="Could not paste" note="Paste or copy, right there" was="264 × 46"><Bar face={["ink", <ClipboardPaste size={17} strokeWidth={2.2} />]}><span className="say">Not pasted</span><Act main>Paste</Act><Icon label="Copy"><Copy size={16} strokeWidth={2.2} /></Icon></Bar></Cell>
        <Cell name="No words heard" note="Retry or let it go" was="156 × 40, then the big panel"><Missed /></Cell>
        <Cell name="Reminder" note="Done, or again in 5 minutes" was="344 × 108"><Bar face={["due", <Bell size={17} strokeWidth={2.3} />]}><span className="say">Stretch break</span><Act>5 min</Act><Act main>Done</Act></Bar></Cell>
        <Cell name="Timer running" note="The ring around the drop runs down" was="156 × 40"><Bar ring={0.62}><span className="num end">18:42</span></Bar></Cell>
        <Cell name="Next alarm" note="Counts down beside the drop" was="156 × 40"><Bar><span className="say end due-ink"><AlarmClock size={16} strokeWidth={2.3} /><span className="num">42:10</span></span></Bar></Cell>
        <Cell name="Getting ready" note="While the speech model loads" was="156 × 40"><Bar ring="spin"><span className="say end">Preparing</span></Bar></Cell>
        <Cell name="A win" note="Records, streaks and new themes" was="344 × 108"><Bar face={["good", <Flame size={18} strokeWidth={2.4} />]}><span className="say end">7 days in a row</span></Bar></Cell>
      </section>
      <h2>Opened: one size, no scrollbar, nothing showing through</h2>
      <section className="grid">
        <Cell name="Voice" note="Your last text. Scroll for earlier ones." was="360 × 460"><Open tab="Voice"><div className="said"><p>Refactor the queue so failed jobs retry twice before they give up.</p><small>VS Code, 7:42 AM <span>1 of 3</span></small></div><div className="side"><Icon label="Copy"><Copy size={16} strokeWidth={2.2} /></Icon><Icon label="Paste again"><ClipboardPaste size={16} strokeWidth={2.2} /></Icon></div></Open></Cell>
        <Cell name="Timer" note="With no timer on: 25, 50 or your own minutes" was="360 × 460"><Open tab="Timer"><div className="clock"><strong>18:42</strong><small>Read for twenty minutes</small></div><div className="row"><button className="round main" aria-label="Pause"><Pause size={17} fill="currentColor" strokeWidth={0} /></button><button className="round" aria-label="End"><Square size={13} fill="currentColor" strokeWidth={0} /></button></div><i className="left" /></Open></Cell>
        <Cell name="Alarms" note="Switch on or off, plus adds one" was="360 × 460"><Open tab="Alarms" add><ul><li><b>7:30 PM</b><span>Stretch break</span><i className="switch on" /></li><li><b>6:00 AM</b><span>Wake up</span><i className="switch" /></li></ul></Open></Cell>
        <Cell name="Reminders" note="Done, or later" was="360 × 460"><Open tab="Reminders"><ul><li><b>Now</b><span>Codeforces round</span><Act>5 min</Act><Icon label="Done"><Check size={17} strokeWidth={2.6} /></Icon></li><li><b>8:00</b><span>Review notes</span><Act>5 min</Act><Icon label="Done"><Check size={17} strokeWidth={2.6} /></Icon></li></ul></Open></Cell>
      </section>
      <h2>Your theme lives in the drop</h2>
      <section className="grid themes">
        {(["sunset", "eclipse", "aurora", "rift", "ember", "bloom", "ink", "vinyl"] as ThemeId[]).map((id) => (
          <div key={id} className="pair"><Bar theme={id} /><Listening theme={id} /><small>{themes[id].name}</small></div>
        ))}
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Page />);
setTimeout(() => {
  const size = (e: Element) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; };
  for (const now of document.querySelectorAll("[data-now]")) {
    const s = now.closest("figure")!.querySelector("[data-size]");
    if (s) now.textContent = size(s).join(" × ");
  }
  for (const less of document.querySelectorAll(".less")) {
    const [w, h] = size(less.parentElement!.querySelector("[data-size]")!);
    less.textContent = `${Math.round(100 - (w * h) / (360 * 460) * 100)}% less screen`;
  }
  (window as unknown as { done: boolean }).done = true;
}, 1500);
