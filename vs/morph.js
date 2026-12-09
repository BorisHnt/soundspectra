// Experimental morphing of speed features between common station landmarks.
import {median} from "./compare.js";
const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/\s+/g," ");
function anchors(t){const list=t.episodes.filter(e=>e.station&&e.distance_m<=50&&e.status!=="Approach probable"&&e.status!=="Other probable"&&e.status!=="Uncertain"),out=[];for(const e of list){const k=norm(e.station),prev=out.at(-1);if(prev&&prev.key===k&&e.start_s-prev.end_s<120){if(!prev.human&&(e.human||e.candidate||e.distance_m<prev.distance_m))out[out.length-1]={...e,key:k};continue}out.push({...e,key:k})}return out.slice(0,200)}
function align(a,b){const n=a.length,m=b.length,d=Array.from({length:n+1},()=>new Uint16Array(m+1));for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)d[i][j]=a[i].key===b[j].key?1+d[i+1][j+1]:Math.max(d[i+1][j],d[i][j+1]);const out=[];for(let i=0,j=0;i<n&&j<m;){if(a[i].key===b[j].key){out.push([a[i++],b[j++]]);continue}if(d[i+1][j]>=d[i][j+1])i++;else j++}return out}
function sample(p,t){let l=0,r=p.length;while(l<r){const m=(l+r)>>>1;if(p[m].t_s<t)l=m+1;else r=m}const b=p[l],a=p[l-1];if(b&&Math.abs(b.t_s-t)<1e-6&&Number.isFinite(b.speed_m_s))return Math.max(0,b.speed_m_s);if(!a||!b||b.t_s-a.t_s>6||!Number.isFinite(a.speed_m_s)||!Number.isFinite(b.speed_m_s))return null;return Math.max(0,a.speed_m_s+(b.speed_m_s-a.speed_m_s)*(t-a.t_s)/(b.t_s-a.t_s))}
const mix=(a,b,w)=>a+(b-a)*w;
export function morphTrips(a,b,count=8){
 if(a.id===b.id||!a.sensor||!b.sensor)throw Error("Select two distinct GNSS-equipped recordings");
 if(!Number.isInteger(count)||count<1||count>16)throw Error("Iteration count must be 1–16");
 const matched=align(anchors(a),anchors(b));if(matched.length<2)throw Error("Need at least two common stations in the same order");
 // Morph station-to-station segments with separate stationary and moving phases.
 const segments=[];for(let j=0;j<matched.length-1;j++){const [x,y]=matched[j],[u,v]=matched[j+1];const xd=x.resume_s,yd=y.resume_s;if(xd===null||yd===null||xd>=u.start_s||yd>=v.start_s)continue;const aD=xd-x.start_s,bD=yd-y.start_s,aM=u.start_s-xd,bM=v.start_s-yd;
 const profile=(p,start,end)=>Array.from({length:64},(_,i)=>sample(p,start+(end-start)*i/63));
 segments.push({from:x.station,to:u.station,a_dwell:aD,b_dwell:bD,a_move:aM,b_move:bM,a_speed:profile(a.sensor.positions,xd,u.start_s),b_speed:profile(b.sensor.positions,yd,v.start_s)})}
 if(!segments.length)throw Error("No usable matched station-to-station segments");
 const variants=Array.from({length:count},(_,i)=>{const weight=(i+1)/(count+1);let cursor=0;const rows=segments.map(s=>{const dwell=mix(s.a_dwell,s.b_dwell,weight),moving=mix(s.a_move,s.b_move,weight),start=cursor;cursor+=dwell+moving;const speed=s.a_speed.map((x,k)=>x===null||s.b_speed[k]===null?null:mix(x,s.b_speed[k],weight));return {from:s.from,to:s.to,start_s:start,dwell_s:dwell,moving_s:moving,end_s:cursor,speed_m_s:speed,coverage:speed.filter(Number.isFinite).length/64}});return {synthetic:true,id:"morph-"+(i+1),weight,duration_s:cursor,segments:rows}});
 return {schema_version:1,synthetic:true,method:"station-anchored linear interpolation of dwell, travel duration and normalized GNSS speed; missing source values stay missing",limitations:["Feature-space synthetic trajectories, not audio waveforms, GPS tracks or physically validated journeys.","Same-name ordered GTFS candidates may be wrong; human confirmation remains preferable.","Only matched segments are included; do not treat variants as independent observations or validation data."],parents:[{id:a.id,label:a.label},{id:b.id,label:b.label}],matched_stations:matched.map(([x])=>x.station),variants}
}
