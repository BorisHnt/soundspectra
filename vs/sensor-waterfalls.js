// Sensor waterfalls below the GNSS plot. Native sources are never interpolated.
const finite=Number.isFinite;
const key=c=>JSON.stringify([c.id,c.unit,c.stride]);
const lower=(xs,t)=>{let l=0,r=xs.length;while(l<r){const m=(l+r)>>>1;if(xs[m]<t)l=m+1;else r=m}return l};
function gapLimit(times){const ds=[],step=Math.max(1,Math.floor(times.length/2048));for(let i=1;i<times.length;i+=step){const d=times[i]-times[i-1];if(finite(d)&&d>0)ds.push(d)}ds.sort((a,b)=>a-b);return Math.max(.1,3*(ds[ds.length>>1]??1))}
export function sensorSpecs(m,a,b){
 const map=new Map();
 for(const [parent,t] of [[0,a],[1,b]])for(const c of t.sensor?.rawChannels??[]){
  const k=key(c);if(!map.has(k))map.set(k,{key:k,id:c.id,name:c.name||c.id,unit:c.unit,stride:c.stride,parents:[null,null]});
  map.get(k).parents[parent]=c;
 }
 return [...map.values()].sort((x,y)=>x.id.localeCompare(y.id)||x.unit.localeCompare(y.unit));
}
function valueOf(v,axis){if(!v)return null;if(axis==="magnitude"){const values=Array.from(v).slice(0,3);return values.length===3&&values.every(finite)?Math.hypot(...values):null}const x=v[Number(axis)];return finite(x)?x:null}
// Keep the first, last, minimum and maximum of each time bucket, in native order.
function collector(lines,bins=768){
 let bucket=null,line=[];
 const emit=()=>{if(!bucket)return;const points=[bucket.first,bucket.min,bucket.max,bucket.last].sort((a,b)=>a[0]-b[0]);for(const p of points)if(line.at(-1)!==p)line.push(p);bucket=null};
 return {point(x,y){const i=Math.min(bins-1,Math.max(0,Math.floor(x*bins))),p=[x,y];if(!bucket||bucket.i!==i){emit();bucket={i,first:p,last:p,min:p,max:p}}else{bucket.last=p;if(y<bucket.min[1])bucket.min=p;if(y>bucket.max[1])bucket.max=p}},gap(){emit();if(line.length)lines.push(line);line=[]}};
}
export function nativeSensorLines(channel,ranges,axis){
 if(!channel)return [];
 const duration=ranges.reduce((sum,r)=>sum+Math.max(0,r.end-r.start),0),lines=[],out=collector(lines);let cursor=0;
 const maxGap=gapLimit(channel.times);
 for(const r of ranges){let last=null;for(let i=lower(channel.times,r.start);i<channel.times.length&&channel.times[i]<=r.end;i++){
   const t=channel.times[i],v=valueOf(channel.values.slice(i*channel.stride,(i+1)*channel.stride),axis);
   if(v===null){out.gap();last=null;continue}if(last!==null&&t-last>maxGap)out.gap();
   out.point((cursor+t-r.start)/Math.max(duration,1e-9),v);last=t;
 }out.gap();cursor+=Math.max(0,r.end-r.start)}
 return lines;
}
export function syntheticSensorLines(variant,spec,axis){
 const lines=[],out=collector(lines);
 for(const segment of variant.segments){const c=segment.sensor_channels?.find(x=>key(x)===spec.key);if(!c){out.gap();continue}
  for(let i=0;i<c.times_s.length;i++){const t=c.times_s[i],v=valueOf(c.values[i],axis);if(v===null||!finite(t)){out.gap();continue}out.point(t/Math.max(variant.duration_s,1e-9),v)}out.gap();
 }
 return lines;
}
const fmt=x=>finite(x)?Number(x.toPrecision(4)).toString():"—";
const time=x=>Math.floor(x/60)+":"+String(Math.floor(x%60)).padStart(2,"0");
export function sensorRows(m,a,b,spec,axis,full){
 const source=(t,i)=>{const ranges=full?[{start:0,end:t.sensor.duration}]:m.source_ranges.map(r=>({start:i===0?r.a_start_s:r.b_start_s,end:i===0?r.a_end_s:r.b_end_s}));return {label:i===0?"A / ORIGINAL":"B / ORIGINAL",sub:t.label+" · "+time(ranges.reduce((n,r)=>n+Math.max(0,r.end-r.start),0)),color:i===0?"#68c7bb":"#f49b67",source:true,lines:nativeSensorLines(spec.parents[i],ranges,axis)}};
 return [source(a,0),...m.variants.map(v=>({label:"M"+String(v.id.split("-").pop()).padStart(2,"0")+" / "+(v.weight*100).toFixed(1)+"%",sub:time(v.duration_s)+" · SYNTHETIC",color:"#b9d49e",source:false,lines:syntheticSensorLines(v,spec,axis)})),source(b,1)];
}
function draw(canvas,rows,spacing,title,unit){
 const W=Math.max(280,Math.floor(canvas.clientWidth||canvas.parentElement.clientWidth)),H=78+rows.length*spacing,dpr=Math.max(.5,Math.min(window.devicePixelRatio||1,3,Math.sqrt(6000000/(W*H))));
 canvas.style.height=H+"px";canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
 const ctx=canvas.getContext("2d");ctx.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);
 const left=W<600?94:175,right=30,top=44,plotW=Math.max(80,W-left-right),amp=Math.min(68,spacing-28);
 let lo=Infinity,hi=-Infinity;for(const row of rows)for(const line of row.lines)for(const p of line){lo=Math.min(lo,p[1]);hi=Math.max(hi,p[1])}
 if(!finite(lo)){lo=0;hi=1}else if(lo===hi){const pad=Math.max(.01,Math.abs(lo)*.05);lo-=pad;hi+=pad}
 ctx.font="11px monospace";ctx.fillStyle="#9baa9b";ctx.fillText(title.slice(0,32),12,20);ctx.textAlign="right";ctx.fillText(fmt(lo)+" … "+fmt(hi)+" "+unit,W-12,36);ctx.textAlign="left";
 for(let j=0;j<=4;j++){const x=left+plotW*j/4;ctx.strokeStyle="rgba(104,199,187,.09)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,H-28);ctx.stroke();ctx.fillStyle="#9baa9b";ctx.textAlign=j===0?"left":j===4?"right":"center";ctx.fillText(j*25+"%",x,H-10)}ctx.textAlign="left";
 rows.forEach((row,i)=>{const y0=top+(i+1)*spacing-12;
  if(row.source){ctx.fillStyle=i===0?"rgba(104,199,187,.065)":"rgba(244,155,103,.065)";ctx.fillRect(0,y0-amp-9,W,amp+20)}
  ctx.strokeStyle="rgba(104,199,187,.22)";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(left,y0);ctx.lineTo(left+plotW,y0);ctx.stroke();
  if(lo<0&&hi>0){const y=y0-(0-lo)/(hi-lo)*amp;ctx.strokeStyle="rgba(104,199,187,.15)";ctx.beginPath();ctx.moveTo(left,y);ctx.lineTo(left+plotW,y);ctx.stroke()}
  ctx.strokeStyle=row.color;ctx.fillStyle=row.color;ctx.lineWidth=row.source?1.9:1.35;ctx.lineJoin="round";
  for(const line of row.lines){const point=([x,v])=>[left+x*plotW,y0-(v-lo)/(hi-lo)*amp];if(line.length===1){const [x,y]=point(line[0]);ctx.fillRect(x,y,2,2);continue}ctx.beginPath();line.forEach((p,k)=>{const [x,y]=point(p);k?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke()}
  if(!row.lines.length){ctx.fillStyle="#9baa9b";ctx.font="11px monospace";ctx.fillText("NO DATA",left+8,y0-amp/2)}
  ctx.save();ctx.beginPath();ctx.rect(8,y0-36,left-16,40);ctx.clip();ctx.fillStyle=row.color;ctx.font="bold 11px monospace";ctx.fillText(row.label,12,y0-18);ctx.fillStyle="#9baa9b";ctx.font="10px monospace";ctx.fillText(row.sub,12,y0-4);ctx.restore()
 });
 canvas.dataset.profileCount=String(rows.length);canvas.dataset.originalCount="2";
}
export function createSensorWaterfalls(host,getSpacing,getFull){
 let entries=[],state=null,observer=null,resize=null;
 const make=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
 const paint=e=>{if(!state||!e.visible)return;const {m,a,b}=state,axis=e.select?.value??"0",full=getFull(),k=axis+":"+full;if(e.cacheKey!==k){e.rows=sensorRows(m,a,b,e.spec,axis,full);e.cacheKey=k}draw(e.canvas,e.rows,getSpacing(),e.spec.name+(axis==="magnitude"?" / magnitude":e.spec.stride>1?" / component "+(Number(axis)+1):""),e.spec.unit)};
 const clear=()=>{observer?.disconnect();resize?.disconnect();entries=[];state=null;host.replaceChildren();host.hidden=true};
 const refresh=()=>{for(const e of entries){e.canvas.style.height=(78+(state.m.variants.length+2)*getSpacing())+"px";if(e.visible)paint(e)}};
 const set=(m,a,b)=>{clear();state={m,a,b};host.hidden=false;host.append(make("h3","MULTISENSOR WATERFALLS"),make("p","Original A/B and synthetic intermediate profiles. One scale per channel; row time is normalized independently, gaps stay empty. Native display preserves bucket extrema, synthetic values are bounded profiles. No synthetic audio."));
  observer=new IntersectionObserver(items=>{for(const item of items){const e=entries.find(x=>x.canvas===item.target);if(!e)continue;e.visible=item.isIntersecting;if(e.visible)paint(e);else{e.canvas.width=1;e.canvas.height=1;e.rows=null;e.cacheKey=null}}},{rootMargin:"250px"});
  resize=new ResizeObserver(items=>{for(const item of items){const e=entries.find(x=>x.canvas===item.target),w=Math.round(item.contentRect.width);if(e&&w>0&&w!==e.width){e.width=w;if(e.visible)paint(e)}}});
  for(const spec of sensorSpecs(m,a,b)){const panel=make("section"),head=make("div"),name=make("strong",spec.name+" · "+spec.unit),canvas=make("canvas");panel.className="sensor-morph-channel";head.className="sensor-morph-head";head.append(name);
   let select=null;if(spec.stride>1){select=make("select");select.setAttribute("aria-label",spec.name+" component");if(spec.stride===3){const o=make("option","Magnitude (XYZ)");o.value="magnitude";select.append(o)}for(let i=0;i<spec.stride;i++){const o=make("option",spec.stride===3?["X","Y","Z"][i]:"Component "+(i+1));o.value=String(i);select.append(o)}head.append(select)}
   if(!spec.parents.every(Boolean))head.append(make("small","Only one source · no synthetic values"));
   canvas.setAttribute("aria-label",spec.name+" sensor waterfall");canvas.style.width="100%";canvas.style.height=(78+(m.variants.length+2)*getSpacing())+"px";canvas.width=1;canvas.height=1;
   panel.append(head,canvas);host.append(panel);const e={spec,select,canvas,visible:false,rows:null,cacheKey:null,width:0};entries.push(e);if(select)select.onchange=()=>{e.cacheKey=null;if(e.visible)paint(e)};observer.observe(canvas);resize.observe(canvas);
  }if(!entries.length)host.append(make("p","No raw sensor channels in these two recordings."));
 };
 return {set,clear,refresh};
}
