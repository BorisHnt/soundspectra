// AI Core: a small local phosphor display for observable MCP activity, not inferred thoughts.
export const CORE_PROFILES=Object.freeze({
 IDLE:      {color:"#82958A",speed:.30,energy:.78,spread:.70,turbulence:.18,breath:.12,decay:.15,shape:.20},
 CURIOUS:   {color:"#C5A2D8",speed:.85,energy:1.04,spread:1.05,turbulence:.48,breath:.16,decay:.11,shape:.55},
 FOCUSED:   {color:"#51B4AC",speed:.55,energy:1.25,spread:.53,turbulence:.25,breath:.06,decay:.12,shape:.15},
 REFLECTING:{color:"#8198DD",speed:.46,energy:.98,spread:.92,turbulence:.65,breath:.20,decay:.23,shape:.62},
 UNCERTAIN: {color:"#D5B66E",speed:.79,energy:.92,spread:1.00,turbulence:.96,breath:.32,decay:.17,shape:.85},
 COMPUTING: {color:"#F06B39",speed:2.05,energy:1.38,spread:.84,turbulence:.78,breath:.18,decay:.085,shape:.70},
 DISCOVERY: {color:"#E5C983",speed:1.16,energy:1.65,spread:1.15,turbulence:.38,breath:.30,decay:.20,shape:.52},
 RESOLVED:  {color:"#A2C89B",speed:.36,energy:1.10,spread:.67,turbulence:.16,breath:.08,decay:.19,shape:.12},
 ERROR:     {color:"#D25B62",speed:1.5,energy:.95,spread:1.04,turbulence:1.25,breath:.34,decay:.09,shape:1.10}
});
const BG=[11,24,21],SIZE=20,clamp=x=>Math.max(0,Math.min(1,x)),mix=(a,b,t)=>a+(b-a)*t;
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const keys=["speed","energy","spread","turbulence","breath","decay","shape"];
const profile=s=>({...CORE_PROFILES[s],rgb:rgb(CORE_PROFILES[s].color)});
const coords=Array.from({length:SIZE*SIZE},(_,i)=>{const x=(i%SIZE-9.5)/9.5,y=(Math.floor(i/SIZE)-9.5)/9.5;return {x,y,r:Math.hypot(x,y),angle:Math.atan2(y,x)}});
export const STAGE_REPORTS=Object.freeze(["IDLE","CURIOUS","FOCUSED","REFLECTING","UNCERTAIN","DISCOVERY","RESOLVED"]);
export function startActivity(name){
 if(name==="report_analysis_stage")return null;
 if(["inspect_spectral_region","inspect_selection","inspect_annotation"].includes(name))return "FOCUSED";
 if(["scan_frequency","inspect_regions_batch"].includes(name))return "COMPUTING";
 if(name==="find_similar_sounds")return "REFLECTING";
 if(["create_marker","create_mask","create_annotations_batch","update_annotation","delete_annotation"].includes(name))return "FOCUSED";
 return "CURIOUS";
}
export function resultActivity(name,data){
 if(["scan_frequency","find_similar_sounds"].includes(name)){
  if(data.truncated)return "UNCERTAIN";
  if(Array.isArray(data.events)&&data.events.length>0)return "DISCOVERY";
 }
 if(name==="inspect_regions_batch"&&data.results?.some(r=>!r.ok))return "UNCERTAIN";
 return "RESOLVED";
}
export class PlasmaCore{
 constructor(canvas){
  this.canvas=canvas;this.ctx=canvas.getContext("2d");this.image=this.ctx.createImageData(SIZE,SIZE);
  this.after=new Float32Array(SIZE*SIZE*3);this.media=matchMedia("(prefers-reduced-motion: reduce)");
  this.state="OFFLINE";this.current=profile("IDLE");this.target=profile("IDLE");this.phase=0;this.last=null;this.raf=0;this.discovery=0;
  this.frame=this.frame.bind(this);this.wake=this.wake.bind(this);
  this.media.addEventListener("change",this.wake);document.addEventListener("visibilitychange",this.wake);this.clear();
 }
 clear(){this.after.fill(0);this.ctx.fillStyle="#0b1815";this.ctx.fillRect(0,0,SIZE,SIZE)}
 stop(){if(this.raf)cancelAnimationFrame(this.raf);this.raf=0;this.last=null}
 setState(state,source="event"){
  if(state!=="OFFLINE"&&!Object.hasOwn(CORE_PROFILES,state))throw Error("Unknown AI Core state");
  const old=this.state;this.state=state;
  this.canvas.dataset.state=state;this.canvas.dataset.source=source;
  this.canvas.setAttribute("aria-label","AI Core: "+state);this.canvas.title="AI CORE / "+state+" / "+(source==="reported"?"DECLARED WORK STAGE":source==="local"?"LOCAL COMPARISON":"MCP ACTIVITY");
  if(state==="OFFLINE"){this.stop();this.clear();return}
  this.target=profile(state);
  if(old==="OFFLINE")this.current=profile(state);
  if(state==="DISCOVERY"&&old!==state)this.discovery=1;
  this.wake();
 }
 wake(){
  this.stop();if(this.state==="OFFLINE"||document.hidden)return;
  if(this.media.matches){this.current={...this.target,rgb:[...this.target.rgb]};this.after.fill(0);this.render(0,true);return}
  this.raf=requestAnimationFrame(this.frame);
 }
 frame(now){this.raf=0;if(this.state==="OFFLINE"||document.hidden||this.media.matches)return;
  const dt=this.last===null?1/60:Math.min(.05,Math.max(0,(now-this.last)/1000));this.last=now;this.render(dt,false);this.raf=requestAnimationFrame(this.frame)}
 render(dt,still){
  const c=this.current,t=this.target,a=still?1:1-Math.exp(-dt*5);
  for(const k of keys)c[k]=mix(c[k],t[k],a);c.rgb=c.rgb.map((v,i)=>mix(v,t.rgb[i],a));
  if(!still)this.phase+=dt*c.speed;const p=this.phase;this.discovery*=Math.exp(-dt*2.7);
  const breathe=1+c.breath*.10*Math.sin(p*1.1),reach=c.spread*breathe*(1+.14*this.discovery);
  // Seven overlapping volumes, with independent continuous trajectories and changing masses.
  const blobs=Array.from({length:7},(_,i)=>{
   const q=p*(.37+i*.077)+i*2.399963,drift=p*(.23+i*.031)+i*1.73;
   return {x:reach*(.45*Math.sin(q)+c.turbulence*.12*Math.sin(drift*2.07)),y:reach*(.43*Math.cos(q*.83+i*.67)+c.turbulence*.11*Math.cos(drift*1.93)),mass:.035+.013*Math.sin(drift+i),soft:.025+.013*(1+Math.cos(q*.71))};
  });
  const phosphor=still?0:Math.exp(-dt/Math.max(.03,c.decay)),pixels=this.image.data;
  for(let i=0;i<coords.length;i++){
   const {x,y,r,angle}=coords[i];let field=0;
   for(const b of blobs){const dx=x-b.x,dy=y-b.y;field+=b.mass/(dx*dx+dy*dy+b.soft)}
   // Soft asymmetrical edge and a continuous density field, rather than a sinusoidal wave texture.
   const edge=.93+.055*c.shape*Math.sin(angle*3+p*.23)+.032*c.shape*Math.cos(angle*5-p*.19);
   const envelope=clamp((edge-r)/.19)*Math.sqrt(Math.max(0,1-(r/(edge+.10))**2));
   const density=clamp((field-.15)*.64),hot=clamp((field-1.10)*.34);
   const light=clamp((.10+.80*density)*envelope*c.energy*(1+.14*this.discovery));
   for(let j=0;j<3;j++){
    const emission=(mix(c.rgb[j],235,hot*.23)-BG[j])*light;
    const k=i*3+j;this.after[k]=Math.max(emission,this.after[k]*phosphor);
    pixels[i*4+j]=Math.round(BG[j]+this.after[k]);
   }
   pixels[i*4+3]=255;
  }
  this.ctx.putImageData(this.image,0,0);
 }
}
