// Experimental sensor-space synthesis. No invented measurements across missing intervals.
const finite=Number.isFinite, mix=(a,b,w)=>a+(b-a)*w;
function at(c,t,gap,discrete){
 let lo=0,hi=c.times.length;while(lo<hi){const m=(lo+hi)>>>1;if(c.times[m]<t)lo=m+1;else hi=m}
 const r=lo,l=r-1,read=i=>Array.from({length:c.stride},(_,j)=>c.values[i*c.stride+j]);
 if(r<c.times.length&&Math.abs(c.times[r]-t)<1e-6){const v=read(r);return v.every(finite)?v:null}
 if(l<0||r>=c.times.length||c.times[r]-c.times[l]>gap)return null;
 const a=read(l),b=read(r),w=(t-c.times[l])/(c.times[r]-c.times[l]);if(!a.every(finite)||!b.every(finite))return null;
 return discrete?(w<.5?a:b):a.map((x,j)=>mix(x,b[j],w));
}
function cadence(c){const ds=[];for(let i=1;i<c.times.length;i++){const d=c.times[i]-c.times[i-1];if(d>0)ds.push(d)}ds.sort((a,b)=>a-b);return ds.length?ds[ds.length>>1]:1}
function quaternion(a,b,w){const na=Math.hypot(...a),nb=Math.hypot(...b);if(!na||!nb)return null;a=a.map(x=>x/na);b=b.map(x=>x/nb);let d=a.reduce((s,x,i)=>s+x*b[i],0);if(d<0){b=b.map(x=>-x);d=-d}d=Math.min(1,d);const th=Math.acos(d),s=Math.sin(th);const q=s<1e-6?a.map((x,i)=>mix(x,b[i],w)):a.map((x,i)=>(Math.sin((1-w)*th)*x+Math.sin(w*th)*b[i])/s);const n=Math.hypot(...q);return n?q.map(x=>x/n):null}
export function synthesizeSensors(morph,a,b){
 const ac=a.sensor?.rawChannels??[],bc=b.sensor?.rawChannels??[];
 const pairs=ac.flatMap(x=>{const y=bc.find(y=>y.id===x.id&&y.stride===x.stride&&y.unit===x.unit);return y?[{x,y,step:Math.max(.05,cadence(x),cadence(y)),ga:Math.max(.1,3*cadence(x)),gb:Math.max(.1,3*cadence(y))}]:[]});
 const unmatched=[...new Set([...ac,...bc].map(c=>c.id))].filter(id=>!pairs.some(p=>p.x.id===id));
 for(const v of morph.variants){
  for(let k=0;k<v.segments.length;k++){
   const s=v.segments[k],r=morph.source_ranges[k],w=v.weight;
   s.sensor_channels=pairs.map(({x,y,step,ga,gb})=>{
    const discrete=/proxim|wifi|wi-fi|cell.*(id|type)|network|ssid/i.test(x.id),rot=/rotation/i.test(x.id)&&x.stride===4;
    // Keep response sizes bounded; native-frequency export is a separate future stage.
    const n=Math.max(2,Math.min(128,Math.ceil((s.end_s-s.start_s)/step)+1)),times=[],values=[];
    for(let i=0;i<n;i++){
     const dt=(s.end_s-s.start_s)*i/(n-1),dwell=dt<s.dwell_s,phase=dwell?dt/Math.max(s.dwell_s,1e-9):(dt-s.dwell_s)/Math.max(s.moving_s,1e-9);
     const ta=r.a_start_s+(dwell?phase*r.a_dwell_s:r.a_dwell_s+phase*(r.a_end_s-r.a_start_s-r.a_dwell_s));
     const tb=r.b_start_s+(dwell?phase*r.b_dwell_s:r.b_dwell_s+phase*(r.b_end_s-r.b_start_s-r.b_dwell_s));
     const av=at(x,ta,ga,discrete),bv=at(y,tb,gb,discrete);
     times.push(s.start_s+dt);values.push(!av||!bv?null:discrete?(w<.5?av:bv):rot?quaternion(av,bv,w):av.map((z,j)=>mix(z,bv[j],w)));
    }
    const valid=values.filter(x=>x!==null),coverage=valid.length/n;
    return {id:x.id,unit:x.unit,stride:x.stride,method:discrete?"parent-state":rot?"quaternion-slerp":"linear-device-frame",times_s:times,values,coverage};
   });
  }
  const channels=pairs.map(({x})=>{const rows=v.segments.map(s=>s.sensor_channels.find(c=>c.id===x.id));return {id:x.id,coverage:rows.reduce((n,c)=>n+c.coverage,0)/rows.length}});
  v.audit={status:"unvalidated",channels,unmatched_channels:unmatched,low_coverage_channels:channels.filter(c=>c.coverage<.8).map(c=>c.id),warnings:["Device orientation and cross-sensor physical consistency not validated.","Downsampled profiles are not raw sensor recordings.","No synthetic audio or GPS coordinates."]};
 }
 morph.schema_version=2;morph.limitations.push("Multisensor profiles are bounded to 128 samples per channel per segment; device-frame interpolation is experimental.");
 return morph;
}
