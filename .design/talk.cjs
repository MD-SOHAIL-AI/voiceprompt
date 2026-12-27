// Talks through the floating window's own page and touches no other page.
const [, , step, seconds, every, what = "both"] = process.argv;
(async () => {
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = list.find((p) => p.type === "page" && (step === "ready" ? !p.url.includes("surface=island") : p.url.includes("surface=island")));
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  const run = (expression) => new Promise((r) => { ws.onmessage = (m) => r(m.data.slice(0, 300)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } })); });
  if (step === "ready") console.log(await run(`localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify({version:2,theme:"rift",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0}));setTimeout(()=>location.reload(),50);1`));
  if (step === "style") { const [theme, motion] = every.split(","); console.log(await run(`localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify({version:2,theme:"${theme}",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"${motion}",islandEnabled:true,islandPinned:true,islandTransparency:0}));setTimeout(()=>location.reload(),50);1`)); }
  if (step === "css") console.log(await run(`(()=>{const s=document.createElement("style");s.textContent=${JSON.stringify(seconds ?? "")};document.head.append(s);return 1})()`));
  if (step === "size") console.log(await new Promise((r) => { ws.onmessage = (m) => r(m.data.slice(0, 600)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { awaitPromise: true, returnByValue: true, expression: `new Promise(r=>{let n=0;const s=performance.now();(function f(){n++;performance.now()-s<1000?requestAnimationFrame(f):r(JSON.stringify({window:innerWidth+"x"+innerHeight+"@"+devicePixelRatio,fps:n,canvas:[...document.querySelectorAll("canvas")].map(c=>c.width+"x"+c.height),running:document.getAnimations().length}))})()})` } })); }));
  if (step === "info") { const v = await (await fetch("http://127.0.0.1:9333/json/version")).json(); const b = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (b.onopen = r)); console.log(await new Promise((r) => { b.onmessage = (m) => { const d = JSON.parse(m.data).result.gpu; r(JSON.stringify({ d: d.devices, f: d.featureStatus, r: d.auxAttributes?.glRenderer, s: d.auxAttributes?.skiaBackendType, o: d.auxAttributes?.supportsDirectComposition }).slice(0, 1500)); }; b.send(JSON.stringify({ id: 1, method: "SystemInfo.getInfo" })); })); }
  if (step === "close") console.log(await run(`window.__TAURI_INTERNALS__.invoke("window_action",{action:"close"});1`));
  if (step === "talk") console.log(await run(`(()=>{const words="Add a rate limit to the login route, five tries a minute, and return a clear error when someone hits it".split(" ");
    const bars=(t)=>Array.from({length:32},(_,i)=>{const at=t-(31-i)*0.033,beat=Math.max(0,Math.sin(at*13.1)*0.55+Math.sin(at*7.3+1)*0.35+0.35),phrase=Math.sin(at*1.9+0.6)>-0.72?1:0.12;return Math.min(1,phrase*beat*(0.75+0.35*Math.sin(at*31)))});
    const session=Date.now()%100000,s=Date.now();let n=0,last=0;
    const emit=(event,payload)=>window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"engine-event",payload:{event,payload,sequence:Date.now()*10+(n++%10),engineGeneration:99}});
    const rest={status:"ready",ready:true,recording:false,working:false,liveText:"",detail:"",error:"",command:null};
    const timer=setInterval(()=>{const t=(Date.now()-s)/1000;if(t>${seconds}){clearInterval(timer);emit("runtime",rest);return}
      if("${what}"!=="words")emit("meter",{sessionId:session,values:bars(t+3)});
      if(Date.now()-last>140&&("${what}"!=="meter"||!last)){last=Date.now();emit("runtime",{status:"recording",ready:true,recording:true,working:true,elapsedSeconds:t,sessionId:session,error:"",command:null,target:{name:"VS Code",kind:"code"},insertionStatus:"none",liveText:words.slice(0,Math.min(words.length,Math.floor(t*2))).join(" ")})}},${every});return 1})()`));
  if (step === "profile") {
    let id = 10; const call = (method, params = {}) => new Promise((r) => { const n = ++id; const old = ws.onmessage; ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === n) r(d.result); }; ws.send(JSON.stringify({ id: n, method, params })); });
    await call("Profiler.enable"); await call("Profiler.start"); await new Promise((r) => setTimeout(r, 4000)); const { profile } = await call("Profiler.stop");
    const by = new Map(profile.nodes.map((n) => [n.id, n])), self = {}; let total = 0; profile.samples.forEach((s, i) => { const f = by.get(s).callFrame, k = f.functionName + " " + f.url.split("/").pop() + ":" + f.lineNumber + ":" + f.columnNumber, d = profile.timeDeltas[i]; self[k] = (self[k] || 0) + d; total += d; });
    Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([k, v]) => console.log("    " + (v / total * 100).toFixed(1) + "%  " + k));
    await call("Performance.enable"); const a = (await call("Performance.getMetrics")).metrics; await new Promise((r) => setTimeout(r, 2000)); const b = (await call("Performance.getMetrics")).metrics;
    console.log("    " + b.map((x, i) => [x.name, x.value - a[i].value]).filter(([n, v]) => v && /Count|Duration|Frames/.test(n)).map(([n, v]) => n + " " + v.toFixed(2)).join("  "));
  }
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(0); });
