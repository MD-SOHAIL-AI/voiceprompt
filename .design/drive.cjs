// Plays a dictation through the floating window's own page. No microphone, no model.
const [, , step, a, b] = process.argv;
(async () => {
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const main = list.find((p) => p.type === "page" && !p.url.includes("surface=island")), island = list.find((p) => p.type === "page" && p.url.includes("surface=island"));
  const on = async (page, expression) => { const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r)); const v = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true, awaitPromise: true } })); }); ws.close(); return JSON.stringify(v.result?.result?.value ?? v.result ?? v); };
  const I = "window.__TAURI_INTERNALS__.invoke";
  if (step === "theme") console.log(await on(main, `localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify({version:2,theme:"${a}",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0}));setTimeout(()=>location.reload(),50);1`));
  if (step === "clean") console.log(await on(main, `(async()=>{const r=(method,params={})=>${I}("engine_request",{method,params});const h=await r("planner.snapshot");for(const x of h.alarms)await r("planner.delete",{kind:"alarm",id:x.id});if(h.timer&&["running","paused"].includes(h.timer.status))await r("planner.timer.action",{action:"cancel",session:h.timer.session});for(const n of (await r("planner.snapshot")).notifications)await r("planner.notification.act",{id:n.id,revision:n.revision});return (await r("planner.snapshot")).pendingCount})()`));
  if (step === "close") console.log(await on(main, `${I}("window_action",{action:"close"});1`));
  if (step === "status") console.log(await on(island, `(async()=>{const s=await ${I}("island_status");const r=document.querySelector(".pill,.island-panel")?.getBoundingClientRect();return {...s,page:innerWidth+"x"+innerHeight,ratio:devicePixelRatio,box:r&&[r.x,r.y,r.width,r.height]}})()`));
  const emit = `window.__n=window.__n||0;const emit=(event,payload)=>${I}("plugin:event|emit",{event:"engine-event",payload:{event,payload,sequence:Date.now()*10+(window.__n++%10),engineGeneration:99}});const rest={status:"ready",ready:true,recording:false,working:false,liveText:"",detail:"",error:"",command:null,failedAudio:false,deliveryPending:false,deferReminders:false,target:{name:"VS Code",kind:"code"}};`;
  if (step === "rest") console.log(await on(island, `(()=>{${emit}emit("runtime",{...rest,insertionStatus:"none"});return 1})()`));
  if (step === "missed") console.log(await on(island, `(()=>{${emit}emit("runtime",{...rest,failedAudio:true,detail:"No speech recognized."});return 1})()`));
  if (step === "busy") console.log(await on(island, `(()=>{${emit}emit("runtime",{...rest,status:"transcribing",working:true,deferReminders:true});return 1})()`));
  if (step === "done") console.log(await on(island, `(()=>{${emit}emit("runtime",{...rest,sessionId:Date.now()%100000,insertionStatus:"sent",latestText:"Refactor the queue so failed jobs retry twice before they give up.",lastSaved:{id:"s"+Date.now(),words:12,seconds:5,saved:14}});return 1})()`));
  if (step === "talk") console.log(await on(island, `(()=>{${emit}const bars=(t)=>Array.from({length:32},(_,i)=>{const at=t-(31-i)*0.033,beat=Math.max(0,Math.sin(at*13.1)*0.55+Math.sin(at*7.3+1)*0.35+0.35),phrase=Math.sin(at*1.9+0.6)>-0.72?1:0.12;return Math.min(1,phrase*beat*(0.75+0.35*Math.sin(at*31)))});
    const session=Date.now()%100000,s=Date.now();let last=0;const timer=setInterval(()=>{const t=(Date.now()-s)/1000;if(t>${a}){clearInterval(timer);return}
      emit("meter",{sessionId:session,values:bars(t+3)});
      if(Date.now()-last>140){last=Date.now();emit("runtime",{...rest,status:"recording",recording:true,working:true,deferReminders:true,elapsedSeconds:t,sessionId:session,insertionStatus:"none"})}},${b || 33});return 1})()`));
  // Loudness the way the engine really sends it: a block of sound every 64 ms, and a loop that wakes up late.
  if (step === "speak") console.log(await on(island, `(()=>{${emit}const old=${JSON.stringify(b)}==="old",session=Date.now()%100000,began=performance.now(),wakes=[47,31,47,62,47,47,94,31];let sent=-1,last=0,turn=0;
    const loud=(at)=>{const beat=Math.max(0,Math.sin(at*13.1)*0.55+Math.sin(at*7.3+1)*0.35+0.35),phrase=Math.sin(at*1.9+0.6)>-0.72?1:0.12;return at<0?0:Math.min(1,phrase*beat*(0.75+0.35*Math.sin(at*31)))*0.8};
    const go=()=>{const t=performance.now()-began;if(t>${a}*1000)return;
      if(performance.now()-last>=100){last=performance.now();emit("runtime",{...rest,status:"recording",recording:true,working:true,deferReminders:true,elapsedSeconds:t/1000,sessionId:session,insertionStatus:"none"})}
      const count=old?Math.floor(t/64):Math.floor(t/64)*2,each=old?0.064:0.032;
      if(old||count!==sent){sent=count;emit("meter",{sessionId:session,count,values:Array.from({length:32},(_,i)=>loud((count-32+i)*each))})}
      setTimeout(go,wakes[turn++%wakes.length])};go();return 1})()`));
  // How often the voice line really shows something new.
  if (step === "watch") console.log(await on(island, `(async()=>{const P=CanvasRenderingContext2D.prototype,clear=P.clearRect,round=P.roundRect,seen=[];let now=null;
    P.clearRect=function(...x){if(this.canvas.classList.contains("strands")){now={at:performance.now(),h:[]};seen.push(now)}return clear.apply(this,x)};
    P.roundRect=function(...x){if(now&&this.canvas.classList.contains("strands"))now.h.push(x[3]);return round.apply(this,x)};
    await new Promise(r=>setTimeout(r,${a}*1000));P.clearRect=clear;P.roundRect=round;
    const fresh=seen.filter((p,i)=>i&&p.h.some((h,k)=>Math.abs(h-seen[i-1].h[k])>0.05)),gaps=fresh.slice(1).map((p,i)=>p.at-fresh[i].at).sort((x,y)=>x-y);
    const jump=seen.slice(1).map((p,i)=>Math.max(...p.h.map((h,k)=>Math.abs(h-(seen[i].h[k]??h))))/devicePixelRatio).sort((x,y)=>x-y);
    return {pictures:+(seen.length/${a}).toFixed(1),fresh:+(fresh.length/${a}).toFixed(1),usualGap:+gaps[gaps.length>>1]?.toFixed(1),p95:+gaps[Math.floor(gaps.length*.95)]?.toFixed(1),longest:+gaps.at(-1)?.toFixed(1),jump95:+jump[Math.floor(jump.length*.95)]?.toFixed(1)}})()`));
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(0); });
