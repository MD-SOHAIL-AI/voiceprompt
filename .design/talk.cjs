// Talks through the floating window's own page and touches no other page.
const [, , step, seconds, every] = process.argv;
(async () => {
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = list.find((p) => p.type === "page" && (step === "ready" || step === "close" || step === "hidden" ? !p.url.includes("surface=island") : p.url.includes("surface=island")));
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  const run = (expression) => new Promise((r) => { ws.onmessage = (m) => r(m.data.slice(0, 300)); ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } })); });
  if (step === "ready") console.log(await run(`localStorage.setItem("voiceprompt.preferences.v2", JSON.stringify({version:2,theme:"rift",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0}));setTimeout(()=>location.reload(),50);1`));
  if (step === "close") console.log(await run(`window.__TAURI_INTERNALS__.invoke("window_action",{action:"close"});1`));
  if (step === "hidden") console.log(await run(`"hidden "+document.hidden+" front "+document.hasFocus()`));
  if (step === "talk") console.log(await run(`(()=>{const words="Add a rate limit to the login route, five tries a minute, and return a clear error when someone hits it".split(" ");
    const bars=(t)=>Array.from({length:32},(_,i)=>{const at=t-(31-i)*0.033,beat=Math.max(0,Math.sin(at*13.1)*0.55+Math.sin(at*7.3+1)*0.35+0.35),phrase=Math.sin(at*1.9+0.6)>-0.72?1:0.12;return Math.min(1,phrase*beat*(0.75+0.35*Math.sin(at*31)))});
    const session=Date.now()%100000,s=Date.now();let n=0,last=0;
    const emit=(event,payload)=>window.__TAURI_INTERNALS__.invoke("plugin:event|emit",{event:"engine-event",payload:{event,payload,sequence:Date.now()*10+(n++%10),engineGeneration:99}});
    const rest={status:"ready",ready:true,recording:false,working:false,liveText:"",detail:"",error:"",command:null};
    const timer=setInterval(()=>{const t=(Date.now()-s)/1000;if(t>${seconds}){clearInterval(timer);emit("runtime",rest);return}
      emit("meter",{sessionId:session,values:bars(t+3)});
      if(Date.now()-last>140){last=Date.now();emit("runtime",{status:"recording",ready:true,recording:true,working:true,elapsedSeconds:t,sessionId:session,error:"",command:null,target:{name:"VS Code",kind:"code"},insertionStatus:"none",liveText:words.slice(0,Math.min(words.length,Math.floor(t*2))).join(" ")})}},${every});return 1})()`));
  process.exit(0);
})().catch((e) => { console.log(String(e)); process.exit(0); });
