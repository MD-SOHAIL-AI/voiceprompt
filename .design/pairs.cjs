// What the window shows beside two smooth drawings of it.
const fs=require("node:fs"),path=require("node:path");
process.chdir(path.resolve(__dirname,"../desktop"));
const withPage=require("../desktop/scripts/drop-page.cjs");
withPage(1439,async({browser,artist,base})=>{
 fs.mkdirSync(path.resolve(__dirname,"out/pairs"),{recursive:true});
 for(const id of ["cymatic","holo","helix","circuit","culture","singularity"]){
  const ctx=await browser.newContext({viewport:{width:336,height:128},deviceScaleFactor:1.25,reducedMotion:"reduce"});
  await ctx.addInitScript((theme)=>localStorage.setItem("voiceprompt.preferences.v2",JSON.stringify({version:2,theme,followWindows:false,dayTheme:"metro",islandTheme:"same",motion:"full",islandEnabled:true,islandPinned:true,islandTransparency:0})),id);
  const page=await ctx.newPage();
  await page.goto(`${base}?preview=1&surface=island&quiet&state=ready`);await page.locator(".drop-art").waitFor();await page.waitForTimeout(1500);
  const at=await page.evaluate(()=>[".pill",".drop-art"].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(v=>v*devicePixelRatio)}));
  console.log(id,JSON.stringify(at));
  fs.writeFileSync(path.resolve(__dirname,`out/pairs/${id}-app.png`),await page.screenshot());
  for(const [n,a] of [["same",[1.25,8]],["baked",[4,8]]]){const u=await artist.evaluate(([id,a])=>window.drop(id,...a).toDataURL(),[id,a]);fs.writeFileSync(path.resolve(__dirname,`out/pairs/${id}-${n}.png`),Buffer.from(u.split(",")[1],"base64"))}
  await ctx.close();
 }
}).catch(e=>{console.error(e);process.exitCode=1});
