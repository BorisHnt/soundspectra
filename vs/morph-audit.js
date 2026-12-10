// Diagnostic only: thresholds are screening heuristics, not a physical certification.
const finite=Number.isFinite;
const norm=v=>Math.hypot(...v);
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
function samplePosition(p,t){
 let l=0,r=p.length;while(l<r){const m=(l+r)>>>1;if(p[m].t_s<t)l=m+1;else r=m}
 const a=p[l-1],b=p[l],ok=x=>x&&finite(x.lat)&&finite(x.lon)&&Math.abs(x.lat)<=90&&Math.abs(x.lon)<=180;
 if(ok(b)&&Math.abs(b.t_s-t)<1e-6)return [b.lat,b.lon];
 if(!ok(a)||!ok(b)||b.t_s-a.t_s>6||b.t_s<=a.t_s||Math.abs(b.lon-a.lon)>180)return null;
 const w=(t-a.t_s)/(b.t_s-a.t_s);return [a.lat+(b.lat-a.lat)*w,a.lon+(b.lon-a.lon)*w];
}
function dist(a,b){const r=Math.PI/180,h=Math.sin((b[0]-a[0])*r/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin((b[1]-a[1])*r/2)**2;return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))}
export function auditMorph(m,a,b){
 for(const v of m.variants){
  for(let k=0;k<v.segments.length;k++){
   const s=v.segments[k],r=m.source_ranges[k],w=v.weight;
   const duration=s.end_s-s.start_s,n=Math.max(2,Math.min(128,Math.ceil(duration)+1));
   s.geo_positions=Array.from({length:n},(_,i)=>{
    const dt=duration*i/(n-1),dwell=dt<s.dwell_s,f=dwell?dt/Math.max(1e-9,s.dwell_s):(dt-s.dwell_s)/Math.max(1e-9,s.moving_s);
    const t=(start,end,d)=>start+(dwell?f*d:d+f*(end-start-d));
    const x=samplePosition(a.sensor.positions,t(r.a_start_s,r.a_end_s,r.a_dwell_s)),y=samplePosition(b.sensor.positions,t(r.b_start_s,r.b_end_s,r.b_dwell_s));
    if(!x||!y||Math.abs(x[1]-y[1])>180)return {t_s:s.start_s+dt,lat:null,lon:null,parent_separation_m:null};
    return {t_s:s.start_s+dt,lat:x[0]+(y[0]-x[0])*w,lon:x[1]+(y[1]-x[1])*w,parent_separation_m:dist(x,y)};
   });
   const geo=s.geo_positions,valid=geo.filter(p=>finite(p.lat)),speeds=[],errors=[],separations=valid.map(p=>p.parent_separation_m);
   for(let i=1;i<geo.length;i++){const x=geo[i-1],y=geo[i],dt=y.t_s-x.t_s;if(!finite(x.lat)||!finite(y.lat)||dt<=0)continue;const speed=dist([x.lat,x.lon],[y.lat,y.lon])/dt;speeds.push(speed);const t=(x.t_s+y.t_s)/2-s.start_s;if(t>=s.dwell_s){const j=Math.round((t-s.dwell_s)/Math.max(1e-9,s.moving_s)*(s.speed_m_s.length-1)),expected=s.speed_m_s[j];if(finite(expected))errors.push(Math.abs(speed-expected));}}
   const accelerations=[];for(let i=1;i<s.speed_m_s.length;i++){const x=s.speed_m_s[i-1],y=s.speed_m_s[i];if(finite(x)&&finite(y)&&s.moving_s>0)accelerations.push(Math.abs(y-x)*(s.speed_m_s.length-1)/s.moving_s)}
   const flags=[],gravity=[],rotation=[];
   for(const c of s.sensor_channels??[]){for(const x of c.values){if(!x)continue;if(/gravity/i.test(c.id)&&c.stride===3&&/m\/?s|m\/s/i.test(c.unit))gravity.push(norm(x));if(c.method==="quaternion-slerp")rotation.push(Math.abs(norm(x)-1))}}
   const g=mean(gravity),q=mean(rotation),maxA=accelerations.length?Math.max(...accelerations):null,maxSep=separations.length?Math.max(...separations):null,err=mean(errors);
   if(valid.length/n<.8)flags.push("low_geo_coverage");if(maxSep!==null&&maxSep>100)flags.push("parent_routes_diverge");if(err!==null&&err>5)flags.push("geo_speed_disagreement");if(maxA!==null&&maxA>5)flags.push("high_speed_derivative");if(g!==null&&Math.abs(g-9.81)>2)flags.push("gravity_norm_deviation");if(q!==null&&q>.01)flags.push("quaternion_norm_deviation");
   s.audit={flags,geo_coverage:valid.length/n,mean_geo_speed_error_m_s:err,mean_gravity_norm:g,mean_quaternion_norm_error:q,max_speed_derivative_m_s2:maxA,max_parent_separation_m:maxSep,geo_speed_comparisons:errors.length};
  }
  v.audit={...v.audit,status:"screened_not_validated",flagged_segments:v.segments.filter(s=>s.audit.flags.length).length,flag_counts:Object.fromEntries([...new Set(v.segments.flatMap(s=>s.audit.flags))].map(f=>[f,v.segments.filter(s=>s.audit.flags.includes(f)).length])),warnings:["Device-frame cross-sensor consistency remains unvalidated.","Downsampled profiles are not raw sensor recordings.","GPS interpolation is not map matched; audio not generated.","Heuristic thresholds are not vehicle-specific validation."]};
 }
 m.schema_version=3;m.limitations.push("GPS is time-warped coordinate interpolation, not map-matched geometry. Diagnostic thresholds are screening heuristics.");return m;
}
