// Semantic annotation styles: rendering metadata only, never mask geometry or provenance.
export const PALETTE=Object.freeze({teal:"#68c7bb",lime:"#a2c89b",amber:"#e5c983",orange:"#f49b67",violet:"#c5a2d8",red:"#d25b62",blue:"#8198dd",gray:"#9baaa0"});
export const CATEGORIES=Object.freeze({uncategorized:["UNCATEGORIZED","teal"],door_chime:["DOOR CHIME","teal"],braking:["BRAKING","orange"],pitch_bend:["PITCH BEND","violet"],broadband_noise:["BROADBAND NOISE","lime"],acceleration:["ACCELERATION","blue"],anomaly:["ANOMALY","red"],candidate:["CANDIDATE","amber"],other:["OTHER","gray"]});
export function inferredCategory(label){
 const s=String(label||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
 if(/pitch[ _-]*bend/.test(s))return "pitch_bend";
 if(/freinage|braking/.test(s))return "braking";
 if(/sonnerie|door[ _-]*chime/.test(s))return "door_chime";
 if(/bruit blanc|bruit large bande|broadband|white noise|roulement/.test(s))return "broadband_noise";
 if(/acceleration/.test(s))return "acceleration";
 if(/anomalie|anomaly/.test(s))return "anomaly";
 return "uncategorized";
}
export function annotationStyle(a){
 const category=Object.hasOwn(CATEGORIES,a?.category)?a.category:inferredCategory(a?.label);
 const color=Object.hasOwn(PALETTE,a?.color)?a.color:category==="uncategorized"?(a?.type==="time_marker"?"amber":"teal"):CATEGORIES[category][1];
 return {category,color,hex:PALETTE[color],color_override:Object.hasOwn(PALETTE,a?.color)};
}
export function stylePatch(a){
 const p={};if(a.category!==undefined){if(!Object.hasOwn(CATEGORIES,a.category))throw Error("Invalid annotation category");p.category=a.category}
 if(a.color!==undefined){if(a.color!=="auto"&&!Object.hasOwn(PALETTE,a.color))throw Error("Invalid annotation color");p.color=a.color}
 return p;
}
export function resizeRectangle(original,handle,point,duration,nyquist,minT,minF){
 const b={...original},clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
 if(handle.includes("w"))b.start_s=clamp(point.t,0,b.end_s-minT);
 if(handle.includes("e"))b.end_s=clamp(point.t,b.start_s+minT,duration);
 if(handle.includes("n"))b.frequency_max_hz=clamp(point.f,b.frequency_min_hz+minF,nyquist);
 if(handle.includes("s"))b.frequency_min_hz=clamp(point.f,0,b.frequency_max_hz-minF);
 return {a:{t:b.start_s,f:b.frequency_min_hz},b:{t:b.end_s,f:b.frequency_max_hz}};
}
