// Local sound-bank export. Temporal crops of channel 1, no spectral filtering.
const enc=new TextEncoder(),MAX_BYTES=256*1024*1024,MAX_CLIPS=1256,MAX_SECONDS=120;
const safe=s=>String(s||"unlabelled").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,60)||"unlabelled";
export function planClips(annotations,source,options={}){
 const radius=options.marker_radius_s??1;if(!Number.isFinite(radius)||radius<.05||radius>10)throw Error("Marker radius must be 0.05–10 s");
 const selected=options.annotation_ids?new Set(options.annotation_ids):null;
 if(selected&&[...selected].some(id=>!annotations.some(a=>a.id===id)))throw Error("Unknown annotation ID");
 const clips=[],skipped=[];let bytes=0;
 for(const a of annotations){if(selected&&!selected.has(a.id))continue;
 if(a.type!=="time_marker"&&a.operation!=="ADD"){skipped.push({id:a.id,reason:"Not an independent ADD selection"});continue}
 const start=a.type==="time_marker"?a.time_s-radius:a.start_s,end=a.type==="time_marker"?a.time_s+radius:a.end_s;
 const first=Math.max(0,Math.min(source.length,Math.floor(start*source.sampleRate))),last=Math.max(0,Math.min(source.length,Math.ceil(end*source.sampleRate)));
 if(!Number.isFinite(first)||!Number.isFinite(last)||last<=first||last-first>MAX_SECONDS*source.sampleRate){skipped.push({id:a.id,reason:"Empty, invalid or longer than 120 s"});continue}
 const size=44+(last-first)*2;bytes+=size;
 clips.push({annotation_id:a.id,label:a.label||"",category:a.category||"other",source:a.source||"human",type:a.type,operation:a.operation??null,start_s:first/source.sampleRate,end_s:last/source.sampleRate,annotation_start_s:a.time_s??a.start_s,annotation_end_s:a.time_s??a.end_s,frequency_min_hz:a.frequency_min_hz??null,frequency_max_hz:a.frequency_max_hz??null,first_sample:first,last_sample_exclusive:last,byte_length:size,path:"clips/"+safe(a.category)+"/"+safe(a.label)+"_"+a.id+".wav"});
 }
 if(clips.length>MAX_CLIPS||bytes>MAX_BYTES)throw Error("Export limit: 1256 clips / 256 MiB PCM. Select a smaller batch.");
 return {clips,skipped,estimated_audio_bytes:bytes,marker_radius_s:radius}
}
export async function encodeClip(source,clip,check=()=>true){
 const n=clip.last_sample_exclusive-clip.first_sample,out=new Uint8Array(44+n*2),v=new DataView(out.buffer);
 const str=(i,s)=>out.set(enc.encode(s),i);str(0,"RIFF");v.setUint32(4,out.length-8,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,source.sampleRate,true);v.setUint32(28,source.sampleRate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,n*2,true);
 for(let i=0;i<n;i+=65536){if(!check())throw Error("Export cancelled");const p=await source.read(clip.first_sample+i,Math.min(65536,n-i));for(let j=0;j<p.length;j++){const x=Math.max(-1,Math.min(1,Number.isFinite(p[j])?p[j]:0));v.setInt16(44+2*(i+j),Math.round(x<0?x*32768:x*32767),true)}}
 return out
}
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32(a){let c=0xffffffff;for(const b of a)c=table[(c^b)&255]^(c>>>8);return(c^0xffffffff)>>>0}
export function zipStored(entries){
 const parts=[],central=[];let offset=0,centralSize=0;
 for(const e of entries){const name=enc.encode(e.name),data=e.data,crc=crc32(data),l=new Uint8Array(30+name.length),v=new DataView(l.buffer),c=new Uint8Array(46+name.length),w=new DataView(c.buffer);
 v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);l.set(name,30);
 w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);c.set(name,46);parts.push(l,data);central.push(c);offset+=l.length+data.length;centralSize+=c.length}
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:"application/zip"})
}
export function reportMarkdown(manifest){const clean=x=>String(x??"").replace(/\r?\n/g," ").replace(/\|/g,"\\|");return ["# SoundSpectra — sound bank","", "Trip: "+clean(manifest.trip_name||"Unnamed trip"),"Recording ID: "+manifest.recording_id,"Sample rate: "+manifest.sample_rate_hz+" Hz · PCM16 mono (channel 1)","Temporal crops only; no frequency isolation. AI labels are candidates, not verified ground truth.","","| Label | Category | Source | Start (s) | End (s) | File |","|---|---|---|---:|---:|---|",...manifest.clips.map(c=>"| "+[clean(c.label),clean(c.category),c.source,c.start_s.toFixed(6),c.end_s.toFixed(6),c.path].join(" | ")+" |"),"","Skipped annotations: "+manifest.skipped.length].join("\n")}
export async function buildSoundBank(source,manifest,onProgress=()=>{},check=()=>true){const entries=[];for(const [i,c] of manifest.clips.entries()){if(!check())throw Error("Export cancelled");entries.push({name:c.path,data:await encodeClip(source,c,check)});onProgress(i+1,manifest.clips.length);await new Promise(r=>setTimeout(r,0))}if(!check())throw Error("Export cancelled");entries.push({name:"manifest.json",data:enc.encode(JSON.stringify(manifest,null,2))},{name:"report.md",data:enc.encode(reportMarkdown(manifest))});return zipStored(entries)}

// ZIP32 with Blob-backed originals: CRC is calculated in small chunks; no full-file copy.
export async function zipBlobs(entries,check=()=>true){
 const parts=[],central=[];let offset=0,centralSize=0;
 if(entries.length>65535)throw Error("Too many archive entries");
 for(const e of entries){if(!check())throw Error("Export cancelled");const name=enc.encode(e.name),data=e.data instanceof Blob?e.data:new Blob([e.data]);if(data.size>0xffffffff||offset+data.size+30+name.length>0xffffffff)throw Error("Archive exceeds ZIP32 limit");
 let crc=0xffffffff;
 for(let p=0;p<data.size;p+=1048576){if(!check())throw Error("Export cancelled");const bytes=new Uint8Array(await data.slice(p,p+1048576).arrayBuffer());for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);await new Promise(r=>setTimeout(r,0))}
 crc=(crc^0xffffffff)>>>0;
 const l=new Uint8Array(30+name.length),v=new DataView(l.buffer),c=new Uint8Array(46+name.length),w=new DataView(c.buffer);
 v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.size,true);v.setUint32(22,data.size,true);v.setUint16(26,name.length,true);l.set(name,30);
 w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.size,true);w.setUint32(24,data.size,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);c.set(name,46);parts.push(l,data);central.push(c);offset+=l.length+data.size;centralSize+=c.length}
 if(!check())throw Error("Export cancelled");if(offset+centralSize+22>0xffffffff)throw Error("Archive exceeds ZIP32 limit");
 const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:"application/zip"})
}
const fileLeaf=s=>String(s||"original").split(/[\\/]/).pop().replace(/[\x00-\x1f<>:"|?*]/g,"_").slice(0,180)||"original";
export async function buildTripArchive({source,manifest,originalAudio,originalSensor,session,sensor},onProgress=()=>{},check=()=>true){
 if(!(originalAudio instanceof Blob))throw Error("Original audio unavailable");
 const bank=await buildSoundBank(source,manifest,onProgress,check),audioPath="originals/audio/"+fileLeaf(originalAudio.name),sensorPath=originalSensor?.file instanceof Blob?"originals/muca/"+fileLeaf(originalSensor.name):null,entries=[{name:audioPath,data:originalAudio},{name:"SoundBank.zip",data:bank}];
 if(sensorPath)entries.push({name:sensorPath,data:originalSensor.file});
 const json=(name,data)=>entries.push({name,data:new Blob([JSON.stringify(data,null,2)],{type:"application/json"})});
 const meta={schema_version:1,recording_id:manifest.recording_id,trip_name:manifest.trip_name,created_at:new Date().toISOString(),original_audio:{path:audioPath,bytes:originalAudio.size},original_sensor:sensorPath?{path:sensorPath,bytes:originalSensor.file.size}:null,sensor_original_missing:!sensorPath,clip_count:manifest.clips.length,skipped_clips:manifest.skipped,annotation_count:session.annotations.length,sensor_event_count:sensor?.events?.length??0,files:["SoundBank.zip","annotations.json","report.md",...(sensor?["sensordata/session.json"]:[])]};
 json("annotations.json",session);
 if(sensor){const {data,...rest}=sensor;const {channels,positions,...info}=data;const descriptors=[];for(const [i,c] of channels.entries()){if(!check())throw Error("Export cancelled");const {times,values,...desc}=c,path="sensordata/channels/"+String(i).padStart(2,"0")+"-"+safe(c.id)+".json";descriptors.push({...desc,path});json(path,{...desc,times:Array.from(times),values:Array.from(values)});await new Promise(r=>setTimeout(r,0))}
 json("sensordata/session.json",{...rest,...info,positions,channels:descriptors,events:rest.events.map(e=>({...e,sensor_start_s:e.start_s,audio_start_s:(e.start_s+rest.offset)/rest.scale,...(e.end_s===undefined?{}:{sensor_end_s:e.end_s,audio_end_s:(e.end_s+rest.offset)/rest.scale})}))})}
 const clean=v=>String(v??"").replace(/\r?\n/g," ").replace(/\|/g,"\\|"),rows=session.annotations.map(a=>"| "+[clean(a.label),a.type,a.source,a.time_s??a.start_s,a.time_s??a.end_s,a.frequency_min_hz??"",a.frequency_max_hz??"",a.operation??"",a.id].join(" | ")+" |"),events=(sensor?.events??[]).map(e=>"| "+[clean(e.label),clean(e.station),e.kind,e.source,e.start_s,e.end_s??"",((e.start_s+sensor.offset)/sensor.scale).toFixed(6),e.id].join(" | ")+" |");
 entries.push({name:"report.md",data:enc.encode([reportMarkdown(manifest),"","## Complete trip archive","Original audio: "+audioPath,"Original MUCA/SensorData file: "+(sensorPath||"NOT AVAILABLE — reimport the original file to include it"),"","## All acoustic annotations","| Label | Type | Source | Start (audio s) | End | Min Hz | Max Hz | Operation | ID |","|---|---|---|---:|---:|---:|---:|---|---|",...rows,"","## All SensorData events (native clock)","| Label | Station | Kind | Source | Start (sensor s) | End | Start (audio s) | ID |","|---|---|---|---|---:|---:|---:|---|",...events,"","## Field notes",sensor?.notes||"(none)","", "All geometries, alignment, geographic candidates/exclusions and source labels are preserved in JSON."].join("\n"))});
 json("manifest.json",meta);return {blob:await zipBlobs(entries,check),meta}
}
