const IC={};
const ic=(n,s=18,w=1.75)=>`<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
document.addEventListener("DOMContentLoaded",()=>document.querySelectorAll("[data-ic]").forEach(e=>e.insertAdjacentHTML("afterbegin",ic(e.dataset.ic,e.dataset.s||18,e.dataset.w||1.75))));
// a deterministic, speech-like spectrum: slow syllable envelope times formant peaks
const noise=(x,s=1)=>{const h=i=>{const v=Math.sin(i*127.1+s*311.7)*43758.5453;return v-Math.floor(v)};const i=Math.floor(x),f=x-i,u=f*f*(3-2*f);return h(i)*(1-u)+h(i+1)*u};
