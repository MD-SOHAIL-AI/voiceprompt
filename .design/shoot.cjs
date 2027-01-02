const fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const {chromium}=require(path.resolve("node_modules/@playwright/test"));
const out=path.resolve(__dirname,"out");fs.mkdirSync(out+"/drops",{recursive:true});fs.mkdirSync(out+"/pills",{recursive:true});fs.mkdirSync(out+"/s",{recursive:true});
const server=spawn(process.execPath,["node_modules/vite/bin/vite.js","--host","127.0.0.1","--port","1431","--strictPort"],{stdio:"ignore"});
const base="http://127.0.0.1:1431/",log=[];
const states=JSON.parse(fs.readFileSync(path.resolve(__dirname,"plan.json")));
(async()=>{
 for(let i=0;;i++){try{if((await fetch(base)).ok)break}catch{}if(i>100)throw Error("no server");await new Promise(r=>setTimeout(r,200))}
 const b=await chromium.launch({args:["--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"]});
 const ids=fs.readdirSync('src/assets/drops').map(f=>f.replace('.webp',''));
 const jobs=[...states.map(s=>({...s,file:`s/${s.name}`})),...ids.map(id=>({name:"pill-"+id,file:`pills/${id}`,theme:id,url:"state=recording&quiet",element:".pill",wait:900}))];
 const work=[...jobs];
 await Promise.all([0,1,2,3].map(async()=>{while(work.length){const p=work.shift();
  const c=await b.newContext({viewport:{width:p.w??336,height:p.h??128},deviceScaleFactor:p.dsf??2,timezoneId:"Asia/Kolkata",colorScheme:"dark"});
  const page=await c.newPage();page.on("pageerror",e=>log.push(p.name+": "+e.message));page.on("console",m=>m.type()==="error"&&log.push(p.name+": "+m.text().slice(0,300)));
  try{
   await page.addInitScript(v=>{localStorage.setItem("voiceprompt.preferences.v2",JSON.stringify(v));Object.defineProperty(ResizeObserverEntry.prototype,"devicePixelContentBoxSize",{get:()=>undefined})},{version:2,theme:p.theme??"singularity",followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0,...p.prefs});
   await page.goto(base+"?preview=1&surface=island&"+p.url);await page.evaluate(()=>document.fonts.ready);
   await page.waitForSelector(".pill",{timeout:8000});
   await page.waitForTimeout(p.wait??900);
   for(const s of p.steps??[]){ if(s.click)await page.getByRole(s.role??"button",{name:new RegExp(s.click)}).first().click();if(s.hover)await page.locator(s.hover).first().hover();if(s.key)await page.keyboard.press(s.key);if(s.wheel)await page.mouse.wheel(0,s.wheel);if(s.eval)await page.evaluate(s.eval);await page.waitForTimeout(s.wait??450)}
   const info=await page.evaluate(()=>{const r=document.querySelector(".pill")?.getBoundingClientRect();const cut=[...document.querySelectorAll(".pill :is(span,b,p,small,button,strong)")].filter(e=>{const s=getComputedStyle(e);return (e.scrollWidth>e.clientWidth+1&&e.clientWidth&&s.display!=="inline")}).map(e=>e.className+"|"+e.textContent.slice(0,40));return [r&&[r.x,r.y,r.width,r.height].map(n=>+n.toFixed(1)).join(" "),cut]});
   log.push(`${p.name} ${info[0]} ${info[1].join("; ")}`);
   if(p.element)await page.locator(p.element).screenshot({path:`${out}/${p.file}.png`,omitBackground:true});else await page.screenshot({path:`${out}/${p.file}.png`,omitBackground:true});
  }catch(e){log.push(p.name+" FAILED "+String(e).slice(0,400));try{await page.screenshot({path:`${out}/${p.file}.png`})}catch{}}
  await c.close();}}));
 await b.close();
})().catch(e=>log.push(String(e))).finally(()=>{server.kill();fs.writeFileSync(out+"/log.txt",log.join("\n")+"\n")});
