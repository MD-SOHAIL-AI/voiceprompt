const fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const {chromium}=require(path.resolve("node_modules/@playwright/test"));
const out=path.resolve(__dirname,"out");fs.mkdirSync(out,{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port","1431","--strictPort"],{stdio:"inherit"});
const base="http://127.0.0.1:1431/",log=[];
(async()=>{
 for(let i=0;;i++){try{if((await fetch(base)).ok)break}catch{}if(i>100)throw Error("no server");await new Promise(r=>setTimeout(r,200))}
 const b=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
 const c=await b.newContext({viewport:{width:376,height:476},deviceScaleFactor:2,colorScheme:"dark",timezoneId:"Asia/Kolkata"});
 const p=await c.newPage();p.on("pageerror",e=>log.push("old "+e.message));
 await p.addInitScript(()=>localStorage.setItem("voiceprompt.preferences.v2",JSON.stringify({version:2,theme:"singularity",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0})));
 await p.addInitScript(()=>{const G=WebGL2RenderingContext,real=G.prototype.getParameter;G.prototype.getParameter=function(n){const v=real.call(this,n);return typeof v==="string"&&/swiftshader|llvmpipe|software|basic/i.test(v)?"Test card":v};Object.defineProperty(ResizeObserverEntry.prototype,"devicePixelContentBoxSize",{get:()=>undefined})});
 await p.goto(base+"?preview=1&surface=island&panel=voice&state=failed&engine=nemotron&quiet&full");
 await p.evaluate(()=>document.fonts.ready);await p.waitForTimeout(3000);
 await p.screenshot({path:out+"/old.png",omitBackground:true});
 const old="data:image/png;base64,"+fs.readFileSync(out+"/old.png").toString("base64");
 const q=await b.newPage({viewport:{width:1500,height:1000},deviceScaleFactor:2});
 q.on("pageerror",e=>log.push(e.message));q.on("console",m=>m.type()==="error"&&log.push(m.text()));
 await q.goto(base+"mock.html");await q.waitForFunction(()=>window.done,null,{timeout:120000});
 await q.evaluate(()=>document.fonts.ready);
 await q.evaluate(s=>{const i=new Image();i.src=s;i.style.cssText="position:absolute;left:-8px;top:-8px;width:376px;height:476px";document.getElementById("old").append(i);return i.decode()},old);
 await q.waitForTimeout(600);
 const cut=await q.evaluate(()=>[...document.querySelectorAll(".bar *,.open *")].filter(e=>e.children.length===0&&e.scrollWidth>e.clientWidth+1&&e.clientWidth).map(e=>e.className+" "+e.textContent));
 log.push("cut: "+JSON.stringify(cut));
 await q.locator("[data-shot]").screenshot({path:out+"/floating-window.png"});
 await b.close();
})().catch(e=>log.push(String(e))).finally(()=>{server.kill();fs.writeFileSync(out+"/log.txt",log.join("\n")+"\n")});
