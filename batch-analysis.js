// Bounded local spectral searches. No PCM, FFT matrix or filenames leave the browser.
export const frameTime=(d,x)=>(d.firstFrame+(d.cols===1?0:Math.round(x*(d.frames-1)/(d.cols-1))))*d.hop/d.sampleRate;
const round=x=>Math.round(x*1000)/1000;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function bandPlan(d,frequencies,tolerance){
 const df=d.sampleRate/d.n;
 return frequencies.map(f=>{
  const mid=clamp(Math.round(f/df),0,d.bins-1),lo=clamp(Math.ceil((f-tolerance)/df),0,d.bins-1),hi=clamp(Math.floor((f+tolerance)/df),0,d.bins-1);
  const a=Math.min(mid,lo),b=Math.max(mid,hi),guard=Math.max(2,Math.ceil(25/df));
  return {f,a,b,left:Math.max(0,a-guard-4),right:Math.min(d.bins-1,b+guard+4),guard};
 });
}
export function bandFrame(d,x,p){
 const base=x*d.bins;let peak=-120,bin=p.a,noise=0,count=0;
 for(let k=p.a;k<=p.b;k++){const v=d.output[base+k];if(v>peak){peak=v;bin=k}}
 for(let k=p.left;k<=p.right;k++){if(k>=p.a-p.guard&&k<=p.b+p.guard)continue;noise+=10**(d.output[base+k]/10);count++}
 return {db:peak,hz:bin*d.sampleRate/d.n,contrast:peak-10*Math.log10(Math.max(1e-12,count?noise/count:1e-12))};
}
export function trace(d,frequencies,tolerance){
 const plans=bandPlan(d,frequencies,tolerance);
 return Array.from({length:d.cols},(_,i)=>({t:frameTime(d,i),bands:plans.map(p=>bandFrame(d,i,p))}));
}
export function inferFrequencies(d,min,max,limit=6){
 const df=d.sampleRate/d.n,lo=Math.max(1,Math.ceil(min/df)),hi=Math.min(d.bins-2,Math.floor(max/df));
 const power=new Float64Array(d.bins);
 for(let x=0;x<d.cols;x++)for(let k=Math.max(0,lo-8);k<=Math.min(d.bins-1,hi+8);k++)power[k]+=10**(d.output[x*d.bins+k]/10)/d.cols;
 const peaks=[];
 for(let k=lo;k<=hi;k++){
  if(power[k]<power[k-1]||power[k]<power[k+1])continue;
  const noise=(power[Math.max(0,k-5)]+power[Math.min(d.bins-1,k+5)])/2;
  const db=10*Math.log10(Math.max(power[k],1e-12)),contrast=db-10*Math.log10(Math.max(noise,1e-12));
  if(contrast>=4)peaks.push({f:k*df,db,contrast});
 }
 peaks.sort((a,b)=>b.db-a.db);const chosen=[];
 for(const p of peaks){if(chosen.length>=limit)break;if(p.db<peaks[0].db-30)break;if(chosen.every(q=>Math.abs(p.f-q.f)>=Math.max(40,4*df)))chosen.push(p)}
 return chosen.map(p=>round(p.f)).sort((a,b)=>a-b);
}
export function templateFrom(d,frequencies,tolerance){
 const rows=trace(d,frequencies,tolerance);
 const bands=frequencies.map((f,i)=>{
  const db=rows.map(r=>r.bands[i].db).sort((a,b)=>a-b),contrast=rows.map(r=>r.bands[i].contrast).sort((a,b)=>a-b);
  return {frequency_hz:f,median_dbfs:round(db[Math.floor(db.length/2)]),median_contrast_db:round(contrast[Math.floor(contrast.length/2)])};
 });
 return bands;
}
export function collectEvents(rows,frequencies,qualify,{start,end,minDuration,maxDuration=Infinity,maxGap=.3,maxEvents=60}){
 const step=rows.length>1?(rows.at(-1).t-rows[0].t)/(rows.length-1):end-start;
 const events=[];let active=null;
 const finish=()=>{if(!active)return;const a=Math.max(start,active.first-step/2),b=Math.min(end,active.last+step/2),duration=b-a;
  if(duration>=minDuration&&duration<=maxDuration)events.push({start_s:round(a),end_s:round(b),duration_s:round(duration),score:round(active.sum/active.count),matched_frames:active.count,peak_bands:active.peaks.map((v,i)=>({target_hz:frequencies[i],frequency_hz:round(v.hz),peak_dbfs:round(v.db)}))});active=null};
 for(const row of rows){const score=qualify(row);if(score===null){if(active&&row.t-active.last>maxGap+step+1e-6)finish();continue}
  if(active&&row.t-active.last>maxGap+step+1e-6)finish();
  if(!active)active={first:row.t,last:row.t,count:0,sum:0,peaks:row.bands.map(b=>({...b}))};
  active.last=row.t;active.count++;active.sum+=score;row.bands.forEach((v,i)=>{if(v.db>active.peaks[i].db)active.peaks[i]={...v}});
 }
 finish();const total=events.length;events.sort((a,b)=>b.score-a.score);return {events:events.slice(0,maxEvents).sort((a,b)=>a.start_s-b.start_s),total_candidates:total,truncated:total>maxEvents,actual_step_s:round(step)};
}
export function scanTrace(rows,frequencies,o){
 return collectEvents(rows,frequencies,row=>{const good=row.bands.filter(b=>b.db>=o.minDb&&b.contrast>=o.minContrast);return good.length>=o.minBands?good.length/frequencies.length:null},o);
}
export function matchTrace(rows,template,o){
 const frequencies=template.map(b=>b.frequency_hz);
 return collectEvents(rows,frequencies,row=>{
  // A common amplitude shift is allowed, but a matching frame must retain the tonal peaks.
  const diffs=row.bands.map((b,i)=>b.db-template[i].median_dbfs),sorted=diffs.slice().sort((a,b)=>a-b),offset=sorted[Math.floor(sorted.length/2)];
  let good=0,error=0;for(let i=0;i<diffs.length;i++){const b=row.bands[i],e=Math.abs(diffs[i]-offset);if(b.db>=Math.max(o.minDb,template[i].median_dbfs-25)&&b.contrast>=o.minContrast&&e<=o.shapeTolerance){good++;error+=e}}
  return good>=o.minBands?Math.max(0,good/diffs.length*(1-error/good/(o.shapeTolerance*2))):null;
 },o);
}
