const assert=require("node:assert/strict");const vm=require("node:vm");const fs=require("node:fs");const test=require("node:test");
function run(pcm,n=2048,sampleRate=44100){let done;const sandbox={self:{},postMessage:d=>{if(d.type==="done")done=d;if(d.type==="error")throw Error(d.message)}};vm.runInNewContext(fs.readFileSync("dsp-worker.js","utf8"),sandbox);sandbox.self.onmessage({data:{type:"analyze",id:1,pcm,n,sampleRate}});assert.ok(done);return done;}
test("bin-aligned sine, Hann-normalized amplitude and frequency",()=>{const n=2048,sr=44100,k=64,pcm=Float32Array.from({length:sr},(_,i)=>.5*Math.sin(2*Math.PI*k*i/n));const d=run(pcm,n,sr);const col=Math.floor(d.cols/2);const spectrum=d.output.slice(col*d.bins,(col+1)*d.bins);assert.equal(spectrum.indexOf(Math.max(...spectrum)),k);assert.ok(Math.abs(spectrum[k]+6.0206)<.02);assert.equal(d.hop,441);});
test("silence is finite at floor",()=>{const d=run(new Float32Array(4096));assert.ok(d.output.every(v=>v===-120))});
test("output bounded and hop uses actual rate",()=>{const d=run(new Float32Array(48000*10),2048,48000);assert.equal(d.cols,900);assert.equal(d.hop,480);assert.equal(d.output.length,900*1025)});

test("window-batched worker produces the same samples as legacy full input",()=>{const pcm=Float32Array.from({length:44100},(_,i)=>.5*Math.sin(2*Math.PI*1000*i/44100));const expected=run(pcm);let actual;const sandbox={self:{},postMessage:d=>{if(d.type==="need"){const buf=new Float32Array(d.starts.length*d.n);d.starts.forEach((start,i)=>{for(let k=0;k<d.n;k++)buf[i*d.n+k]=pcm[start+k]||0});sandbox.self.onmessage({data:{type:"windows",id:2,pcm:buf}})}if(d.type==="done")actual=d;if(d.type==="error")throw Error(d.message)}};vm.runInNewContext(fs.readFileSync("dsp-worker.js","utf8"),sandbox);sandbox.self.onmessage({data:{type:"start",id:2,n:2048,sampleRate:44100,length:pcm.length}});assert.ok(actual);assert.deepEqual(Array.from(actual.output),Array.from(expected.output))});
test("long recording can be analyzed from bounded windows",()=>{let actual,max=0;const sr=48000,n=2048,length=sr*3600*2;const sandbox={self:{},postMessage:d=>{if(d.type==="need"){const buf=new Float32Array(d.starts.length*d.n);max=Math.max(max,buf.byteLength);sandbox.self.onmessage({data:{type:"windows",id:3,pcm:buf}})}if(d.type==="done")actual=d;if(d.type==="error")throw Error(d.message)}};vm.runInNewContext(fs.readFileSync("dsp-worker.js","utf8"),sandbox);sandbox.self.onmessage({data:{type:"start",id:3,n,sampleRate:sr,length,maxCols:32}});assert.ok(actual);assert.equal(actual.frames,720000);assert.equal(actual.cols,32);assert.ok(max<=32*n*4);assert.ok(actual.output.every(v=>v===-120))});

test("batch harmonic search finds repeated quieter tones and rejects single-frequency noise",()=>{const result=new Function(fs.readFileSync("batch-analysis.js","utf8").replace(/^export /gm,"")+"const n=8192,sr=48000,cols=101,bins=n/2+1,output=new Float32Array(cols*bins).fill(-80);const d={n,sampleRate:sr,cols,bins,frames:1001,hop:480,firstFrame:0,output};const frequencies=[322.265625,644.53125,972.65625];for(let x=0;x<cols;x++){if(x>=10&&x<40||x>=60&&x<90){for(let i=0;i<frequencies.length;i++)output[x*bins+Math.round(frequencies[i]*n/sr)]=-20-3*i-(x>=60?10:0)}if(x>=45&&x<50)output[x*bins+55]=-15}\nconst options={start:0,end:10.1,minDb:-45,minContrast:8,minBands:3,minDuration:2,maxDuration:4,maxGap:.15,maxEvents:20,shapeTolerance:10};\nconst rows=trace(d,frequencies,10),scan=scanTrace(rows,frequencies,options);const ref={...d,cols:30,frames:291,firstFrame:100,output:output.slice(10*bins,40*bins)};const inferred=inferFrequencies(ref,250,1100),tpl=templateFrom(ref,frequencies,10),match=matchTrace(rows,tpl,options);\nreturn {scan:scan.events.map(e=>[e.start_s,e.end_s,e.score]),matched:match.events.map(e=>[e.start_s,e.end_s,e.score]),inferred};")();assert.equal(result.scan.length,2);assert.equal(result.matched.length,2);assert.equal(result.inferred.length,3);assert.ok(result.scan[0][0]>.8&&result.scan[0][0]<1.1);assert.ok(result.matched[1][0]>5.8&&result.matched[1][0]<6.1)});

test("workflow: measured call outcomes, duplicate protection, revisions, interruptions and completion",()=>{assert.equal(new Function(fs.readFileSync("workflow.js","utf8").replace(/^export /gm,"")+"const w=new Workflow();w.link(true);w.command({action:\"start\",task:\"Door analysis\",estimated_total:2});w.begin(\"1\",\"manage_workflow\");w.end(\"1\",true);w.begin(\"2\",\"report_analysis_stage\");w.end(\"2\",true);if(w.snapshot().finished!==0)throw Error(\"Control calls counted\");w.begin(\"3\",\"scan_frequency\");w.end(\"3\",true);w.end(\"3\",true);w.begin(\"4\",\"inspect_regions_batch\");w.end(\"4\",false);if(w.snapshot().finished!==2||w.snapshot().failed!==1||w.snapshot().status!==\"estimate_reached\")throw Error(\"Outcomes\");w.command({action:\"revise\",estimated_total:4});if(w.snapshot().progress_percent!==50)throw Error(\"Revision\");w.begin(\"5\",\"inspect_regions_batch\");w.link(false);if(w.snapshot().status!==\"paused\"||w.snapshot().interrupted!==1)throw Error(\"Pause\");w.link(true);w.begin(\"6\",\"get_audio_info\");w.end(\"6\",true);w.command({action:\"finish\"});if(w.snapshot().status!==\"finished\"||w.snapshot().finished!==3||w.snapshot().estimated_total!==4)throw Error(\"Finish\");w.clear();if(w.snapshot().status!==\"idle\")throw Error(\"Reset\");return true;")(),true)});

test("annotation styles infer legacy categories, preserve overrides, and resize within bounds",()=>{const v=new Function(fs.readFileSync("annotation-style.js","utf8").replace(/^export /gm,"")+";return {annotationStyle,stylePatch,resizeRectangle}")();assert.equal(v.annotationStyle({label:"Pitch Bend Low Freinage"}).color,"violet");assert.equal(v.annotationStyle({label:"Bruit Blanc Tram"}).category,"broadband_noise");assert.equal(v.annotationStyle({label:"Sonnerie",color:"orange"}).color,"orange");assert.throws(()=>v.stylePatch({color:"#ffffff"}));const b={start_s:1,end_s:2,frequency_min_hz:100,frequency_max_hz:200};assert.deepEqual(v.resizeRectangle(b,"ne",{t:4,f:500},3,400,.01,1),{a:{t:1,f:100},b:{t:3,f:400}});assert.deepEqual(v.resizeRectangle(b,"sw",{t:-1,f:-5},3,400,.01,1),{a:{t:0,f:0},b:{t:2,f:200}})});

 test("GeoTrack retains validated GPS separately, matches stops and parses quoted GTFS",()=>{const sd=new Function(fs.readFileSync("sensor-data.js","utf8").replace(/^export /gm,"")+";return {parseSensorEntries}")();const d=sd.parseSensorEntries([{name:"session.json",text:JSON.stringify({boot:1,startNs:1000000000})},{name:"raw-sensors.tsv",text:"1\\tFIX\\t1000\\t4\\t0\\t0\\t43.2\\t5.4\\n1\\tNORMAL_FIX\\t3000\\t5\\t2\\t0\\t43.2001\\t5.4001".replace(/\\t/g,"\t").replace(/\\n/g,"\n")}]);assert.equal(d.positions.length,2);assert.equal(d.positions[0].t_s,0);assert.equal(d.positions[0].accuracy_m,4);assert.deepEqual(d.channels.map(c=>c.id),["gps_speed"]);const g=new Function(fs.readFileSync("geo-track.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"")+";return {distance,csv,nearestFix,matchStops}")();assert.equal(g.csv('stop_id,stop_name\na,"Test, station"')[0].stop_name,"Test, station");assert.equal(g.nearestFix(d.positions,100),null);const m=g.matchStops(d.positions,[{id:"a",kind:"arrival",start_s:0,source:"human",station:"Preserve"}],[{id:"b",name:"Nearby",lat:43.2,lon:5.4}]);assert.equal(m[0].existing_station,"Preserve");assert.equal(m[0].candidates[0].distance_m,0)});

test("SensorData remote clocks support both sides of audio and protect native bounds",()=>{
 const sd=new Function(fs.readFileSync("sensor-data.js","utf8").replace(/^export /gm,"")+";return {validEvent,sampleWindow,windowStats}")();
 const Rack=new Function("validEvent","sampleWindow","windowStats",fs.readFileSync("sensor-rack.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"").replaceAll("import.meta.url",JSON.stringify("file:///sensor-rack.js"))+";return SensorRack")(sd.validEvent,sd.sampleWindow,sd.windowStats);
 let authorized=true;const rack=Object.assign(Object.create(Rack.prototype),{id:"rec",data:{id:"sd",duration_s:10,positions:[{t_s:1,lat:43.2,lon:5.4}],channels:[{id:"pressure",stride:1,times:Float64Array.from([1,5,8]),values:Float32Array.from([991,992,993])}]},pending:false,drag:null,geo:{get share(){return authorized},route:"B1",matches:[],excluded:new Set()},host:{recordingId:()=>"rec",duration:()=>3,autoAuthorized:()=>authorized},offset:-4,scale:1,events:[],save(){},render(){},notes:""});
 const read=(name,args)=>rack.remote(name,args,"auto");
 assert.equal(read("get_sensor_info",{}).audio_aligned_start_s,-4);
 const p=read("read_geo_positions",{clock:"sensor",start_s:0,end_s:3}).positions[0];assert.equal(p.t_s,1);assert.equal(p.audio_time_s,-3);
 assert.equal(read("read_geo_positions",{start_s:-4,end_s:-1}).positions[0].t_s,-3);
 assert.equal(read("read_sensor_samples",{clock:"sensor",channel:"pressure",start_s:7,end_s:10}).samples[0].audio_time_s,4);
 assert.equal(read("inspect_sensor_window",{channel:"pressure",start_s:0,end_s:6}).axes.mag.mean,992.5);
 const args={kind:"station",label:"Terminus",expected_recording_id:"rec",expected_sensor_dataset_id:"sd"};
 assert.equal(read("create_sensor_event",{...args,clock:"sensor",start_s:1}).audio_start_s,-3);
 assert.equal(read("create_sensor_event",{...args,start_s:4}).sensor_start_s,8);
 assert.throws(()=>read("create_sensor_event",{...args,clock:"sensor",start_s:11}),/Invalid event/);
 assert.throws(()=>read("read_geo_positions",{clock:"sensor",start_s:-1,end_s:1}),/bounds/);
 authorized=false;assert.equal(read("get_sensor_info",{}).available,false);assert.equal(read("get_geo_info",{}).available,false);assert.throws(()=>read("read_geo_positions",{start_s:-4,end_s:-1}),/not authorized/);
});

test("sound bank preserves temporal crops, provenance, PCM16 and ZIP CRC",async()=>{
 const api=new Function(fs.readFileSync("sound-bank.js","utf8").replace(/^export /gm,"")+";return {planClips,encodeClip,crc32,zipStored,buildSoundBank}")();
 const source={sampleRate:100,length:200,read:async(start,count)=>Float32Array.from({length:count},(_,i)=>(start+i)/200)};
 const anns=[{id:"a",type:"rectangle",operation:"ADD",start_s:.25,end_s:.5,label:"Bip Porte",category:"door_chime",source:"human",frequency_min_hz:10,frequency_max_hz:20},{id:"b",type:"time_marker",time_s:.2,label:"start",source:"ai"},{id:"c",type:"rectangle",operation:"SUB",start_s:0,end_s:1}];
 const plan=api.planClips(anns,source,{marker_radius_s:.5});assert.equal(plan.clips.length,2);assert.equal(plan.skipped.length,1);assert.equal(plan.clips[0].source,"human");assert.equal(plan.clips[1].start_s,0);assert.equal(plan.clips[1].end_s,.7);
 const wav=await api.encodeClip(source,plan.clips[0]);const v=new DataView(wav.buffer);assert.equal(v.getUint32(24,true),100);assert.equal(v.getUint32(40,true),50);assert.equal(v.getInt16(44,true),4096);assert.equal(api.crc32(new TextEncoder().encode("123456789")),0xcbf43926);
 const zip=await api.buildSoundBank(source,{recording_id:"r",sample_rate_hz:100,...plan});const z=new DataView(await zip.arrayBuffer());assert.equal(z.getUint32(0,true),0x04034b50);assert.equal(z.getUint32(z.byteLength-22,true),0x06054b50);assert.equal(z.getUint16(z.byteLength-12,true),4);
 assert.throws(()=>api.planClips(anns,source,{annotation_ids:["missing"]}),/Unknown/);
});

test("complete trip archive preserves original bytes and negative audio-relative sensor timestamps",async()=>{
 const api=new Function(fs.readFileSync("sound-bank.js","utf8").replace(/^export /gm,"")+";return {buildTripArchive}")();
 const audio=Object.assign(new Blob([Uint8Array.of(9,8,7,6)]),{name:"B1.m4a"}),sensorFile=new Blob([Uint8Array.of(80,75,3,4,0,9)]);
 const source={sampleRate:100,length:200,read:async(start,count)=>new Float32Array(count)};
 const manifest={recording_id:"r",trip_name:"B1-Castelane-Luminy",sample_rate_hz:100,clips:[],skipped:[]};
 const session={annotations:[{id:"a",type:"time_marker",time_s:.5,label:"test",source:"human"}]};
 const sensor={offset:-4,scale:1,events:[{id:"s",kind:"arrival",start_s:1,source:"human"}],notes:"notes",data:{id:"sd",positions:[],channels:[{id:"pressure",times:Float64Array.of(1,2),values:Float32Array.of(991,992)}]}};
 const {blob,meta}=await api.buildTripArchive({source,manifest,originalAudio:audio,originalSensor:{file:sensorFile,name:"MUCA.zip"},session,sensor});
 const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer),files=new Map();let p=0;while(view.getUint32(p,true)===0x04034b50){const n=view.getUint16(p+26,true),size=view.getUint32(p+18,true),name=new TextDecoder().decode(bytes.slice(p+30,p+30+n));files.set(name,bytes.slice(p+30+n,p+30+n+size));p+=30+n+size}
 assert.deepEqual([...files.get("originals/audio/B1.m4a")],[9,8,7,6]);assert.deepEqual([...files.get("originals/muca/MUCA.zip")],[80,75,3,4,0,9]);assert.equal(meta.sensor_original_missing,false);assert.ok(files.has("SoundBank.zip"));assert.ok(files.has("report.md"));assert.equal(JSON.parse(new TextDecoder().decode(files.get("sensordata/session.json"))).events[0].audio_start_s,-3);
 const missing=await api.buildTripArchive({source,manifest,originalAudio:audio,session,sensor});assert.equal(missing.meta.sensor_original_missing,true);
});

test("MCP alignment persists native clock mapping, rejects stale writes and preserves events",async()=>{
 const Rack=new Function(fs.readFileSync("sensor-rack.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"").replaceAll("import.meta.url",JSON.stringify("file:///sensor-rack.js"))+";return SensorRack")();
 let authorized=true,saved;const event={id:"e",start_s:7,end_s:8,source:"human"};
 const rack=Object.assign(Object.create(Rack.prototype),{id:"rec",data:{id:"sd",duration_s:20},offset:0,scale:1,events:[event],generation:0,pending:false,drag:null,visible:new Set(),geo:{stops:[],route:"",excluded:new Set(),refresh(){}},host:{recordingId:()=>"rec",duration:()=>10,autoAuthorized:()=>authorized,save:async(id,s)=>{saved=structuredClone(s)},redraw(){}},renderAlignment(){},schedule(){},status(){}});
 const args={expected_recording_id:"rec",expected_sensor_dataset_id:"sd",expected_audio_shift_s:0,expected_audio_scale:1,audio_shift_s:4,audio_scale:1.02};
 const out=await rack.remote("set_sensor_alignment",args,"auto");assert.equal(out.saved,true);assert.equal(out.previous.audio_shift_s,0);assert.equal(out.audio_shift_s,4);assert.equal(out.audio_scale,1.02);assert.equal(saved.offset,-4);assert.equal(saved.scale,1.02);assert.deepEqual(saved.events,[event]);assert.equal(rack.events[0],event);assert.equal(rack.toSensor(0),4);assert.ok(Math.abs(rack.toAudio(7)-3/1.02)<1e-10);
 await assert.rejects(rack.remote("set_sensor_alignment",args,"auto"),/Alignment changed/);
 const current={...args,expected_audio_shift_s:4,expected_audio_scale:1.02};
 assert.equal((await rack.remote("set_sensor_alignment",current,"auto")).changed,false);
 await assert.rejects(rack.remote("set_sensor_alignment",{...current,audio_shift_s:25},"auto"),/overlap/);
 await assert.rejects(rack.remote("set_sensor_alignment",{...current,expected_sensor_dataset_id:"wrong"},"auto"),/matching/);
 authorized=false;assert.throws(()=>rack.remote("set_sensor_alignment",current,"auto"),/not authorized/);
});

test("Expanded mask capacity supports more than 200 SoundBank clips",()=>{
 const {planClips}=new Function(fs.readFileSync("sound-bank.js","utf8").replace(/^export /gm,"")+";return {planClips}")();
 const annotations=Array.from({length:256},(_,i)=>({id:"mask-"+i,type:"rectangle",operation:"ADD",start_s:i*.1,end_s:i*.1+.1,source:"human",frequency_min_hz:100,frequency_max_hz:200}));
 const plan=planClips(annotations,{sampleRate:48000,length:48000*30});assert.equal(plan.clips.length,256);assert.equal(plan.skipped.length,0);
 const src=fs.readFileSync("app.js","utf8"),restore=fs.readFileSync("trip-import.js","utf8");assert.match(src,/shapes\.length>=256/);assert.match(src,/shapes\.length\+gg\.length>256/);assert.match(restore,/shapes\.length<=256/);assert.match(restore,/arr\(s\.annotations,1256\)/);
});

test("VS detects station approaches independently, prefers later stops and preserves human evidence",()=>{
 const {detectStops}=new Function(fs.readFileSync("vs/compare.js","utf8").replace(/^export /gm,"")+";return {detectStops}")();
 const point=(t_s,lon,speed_m_s)=>({t_s,lat:43,lon,speed_m_s,accuracy_m:3});
 const p=[point(0,5,0),point(2,5,0.02),point(4,5,0.04),point(6,5.0001,2),point(8,5.0002,0),point(10,5.0002,.04),point(12,5.0002,.02),point(14,5.0003,3),point(30,5.002,0),point(32,5.002,.01),point(34,5.0021,2)];
 const stops=[{id:"s",name:"Test",lat:43,lon:5.0002}];
 const a=detectStops(p,stops,[],0,1);assert.equal(a.length,3);assert.equal(a[0].status,"Approach probable");assert.equal(a[1].priority,"Later stop preferred");assert.equal(a[2].status,"Other probable");
 const b=detectStops(p,stops,[{id:"h",kind:"Door opening",source:"human",start_s:1,end_s:2}],0,1);assert.equal(b[0].status,"Door confirmed");assert.equal(b[0].human,true);
 const c=detectStops(p,stops,[],-10,1,{preferLater:false});assert.equal(c[0].status,"GPS candidate");assert.equal(c[0].audio_start_s,-10);
 assert.equal(detectStops([point(0,5,0),point(20,5,0)],stops,[],0,1).length,0);
});

test("VS morph generates eight strictly intermediate, labeled variants and preserves missing samples",()=>{
 const load=(file,name)=>new Function(fs.readFileSync(file,"utf8").replace(/^export /gm,"")+";return "+name)();
 const auditMorph=load("vs/morph-audit.js","auditMorph"),synthesizeSensors=load("vs/synthetic-sensors.js","synthesizeSensors");
 const {morphTrips}=new Function("auditMorph","synthesizeSensors",fs.readFileSync("vs/morph.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"")+";return {morphTrips}")(auditMorph,synthesizeSensors);
 const make=(id,dwell,move,speed)=>({id,label:id,episodes:[{station:"A",distance_m:3,status:"GPS candidate",start_s:0,end_s:dwell-2,resume_s:dwell},{station:"B",distance_m:4,status:"GPS candidate",start_s:dwell+move,end_s:dwell+move+4,resume_s:null}],sensor:{positions:Array.from({length:(dwell+move)/2+1},(_,i)=>({t_s:i*2,speed_m_s:i*2<dwell?0:speed}))}});
 const a=make("a",10,20,4),b=make("b",20,40,8),m=morphTrips(a,b);assert.equal(m.variants.length,8);assert.equal(m.synthetic,true);assert.deepEqual(m.matched_stations,["A","B"]);assert.deepEqual(m.source_ranges,[{from:"A",to:"B",a_start_s:0,a_end_s:30,b_start_s:0,b_end_s:60,a_dwell_s:10,b_dwell_s:20}]);assert.ok(Math.abs(m.variants[0].duration_s-(30+30/9))<1e-8);assert.equal(m.variants[0].segments[0].speed_m_s.length,64);assert.ok(m.variants.every(v=>v.synthetic&&v.weight>0&&v.weight<1));assert.throws(()=>morphTrips(a,a),/distinct/);assert.throws(()=>morphTrips(a,b,17),/1–16/);
 assert.equal(m.schema_version,3);assert.equal(m.variants[0].audit.status,"screened_not_validated");assert.ok(m.variants[0].segments[0].audit.flags.includes("low_geo_coverage"));
 const channel=(value,end)=>({id:"gravity",unit:"m/s²",stride:3,times:Array.from({length:end+1},(_,i)=>i),values:Array.from({length:end+1},()=>[0,0,value]).flat()});
 a.sensor.rawChannels=[channel(9,30)];b.sensor.rawChannels=[channel(10,60)];
 for(const t of [a,b])for(const p of t.sensor.positions){p.lat=43;p.lon=5+p.t_s*.00001}
 const v=morphTrips(a,b,1).variants[0],s=v.segments[0],c=s.sensor_channels[0];assert.equal(c.coverage,1);assert.deepEqual(c.values[0],[0,0,9.5]);assert.ok(c.times_s.length<=128);assert.equal(s.audit.geo_coverage,1);assert.equal(s.audit.mean_gravity_norm,9.5);assert.equal(v.audit.channels[0].coverage,1);
 b.sensor.positions=b.sensor.positions.filter(p=>p.t_s<26||p.t_s>40);assert.ok(morphTrips(a,b).variants[0].segments[0].speed_m_s.includes(null));
});
test("VS tools separate human and AI and paginate without transferring raw audio",async()=>{
 const median=xs=>xs.length?[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)]:null;
 const {createVSTools}=new Function("median",fs.readFileSync("vs/tools.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"")+";return {createVSTools}")(median);
 const trips=[{id:"rec",label:"test",annotations:[{id:"h",kind:"Door opening",source:"human",start_s:1,end_s:2},{id:"a",kind:"Door opening",source:"ai",start_s:3,end_s:5}],clips:[],channels:[],episodes:[]}];
 const run=createVSTools(trips,{inspectClip:()=>{},getMorph:()=>null,getSettings:()=>({})});
 const info=await run("vs_get_sessions");assert.equal(info.raw_audio_access,false);assert.equal(info.archives[0].annotation_count,2);const list=await run("vs_list_annotations",{recording_id:"rec",limit:1});assert.equal(list.next_offset,1);assert.equal(list.rows[0].id,"h");const human=await run("vs_compare_events",{source:"human"});assert.equal(human.archives[0].groups[0].count,1);assert.equal((await run("vs_get_morph")).available,false);await assert.rejects(run("vs_inspect_clip",{recording_id:"rec",annotation_id:"h"}),/No exported clip/);
});

test("CompleteTrip restores MUCA buffered samples before session origin without shifting timestamps",async()=>{
 const code=fs.readFileSync("trip-import.js","utf8").replace(/^import .*$/gm,"").replace(/^export /gm,"");
 const restore=new Function("validEvent","stylePatch",code+";return restoreSensors")(()=>true,()=>({}));
 const s={id:"12345678-1234-1234-1234-123456789abc",origin_s:706316.619122705,duration_s:1648.0738772950135,clock:"monotonic",time_reference:"health_tracker_session_start",event_clock:"sensor",offset:-115,scale:1,channels:[{id:"cell_signal",path:"sensordata/channels/00-cell.json",stride:1}],events:[],positions:[],geo_stops:[],geo_excluded:[],sample_count:3};
 const channel={id:"cell_signal",name:"Cellular signal",unit:"dBm",stride:1,times:[-2.7151227049762383,0.12,1647.120877295034],values:[-90,-89,-85]};
 const z={json:async p=>p==="sensordata/session.json"?s:channel};
 const d=await restore(z);assert.deepEqual(Array.from(d.data.channels[0].times),channel.times);assert.equal(d.data.sample_count,3);assert.equal(d.offset,-115);
 s.time_reference="first_sample";await assert.rejects(restore(z),/Invalid channel times: cell_signal at index 0/);
 s.time_reference="health_tracker_session_start";channel.times=[-2.715,0.12,0.12];await assert.rejects(restore(z),/Invalid channel times: cell_signal at index 2/);
 channel.times=[-86401,0.12,1];await assert.rejects(restore(z),/Invalid channel times/);
});

test("VS waterfall keeps originals at endpoints, preserves source gaps and scales to display pixel density",()=>{
 const src=fs.readFileSync("vs/app.js","utf8"),code=src.slice(src.indexOf("function sourceMorphRow("),src.indexOf('$("morphSpacing").oninput'));
 const morph={parents:[{id:"a"},{id:"b"}],source_ranges:[{a_start_s:0,a_end_s:20,b_start_s:0,b_end_s:20}],variants:[{id:"morph-1",weight:.5,duration_s:20,segments:[{start_s:0,dwell_s:4,moving_s:16,speed_m_s:[2,null,4]}]}]};
 const trip=id=>({id,label:id,sensor:{duration:30,positions:[{t_s:0,speed_m_s:0},{t_s:2,speed_m_s:1},{t_s:12,speed_m_s:3},{t_s:20,speed_m_s:2},{t_s:30,speed_m_s:0}]}});
 const calls=[],ctx=new Proxy({},{get:(o,k)=>o[k]??((...args)=>{if(k==="fillText")calls.push(args[0])}),set:(o,k,v)=>(o[k]=v,true)});
 const canvas={clientWidth:1000,style:{},dataset:{},getContext:()=>ctx},els={morphPlot:canvas,morphOriginalScope:{value:"matched"},morphSpacing:{value:"108"},morphPlotNote:{}};
 const api=new Function("$","morph","trips","window","time","fmt",code+";return {sourceMorphRow,syntheticMorphRow,drawMorph}")(id=>els[id],morph,[trip("a"),trip("b")],{devicePixelRatio:2},String,(n,d)=>n.toFixed(d));
 const row=api.sourceMorphRow(trip("a"),0,false);assert.equal(row.lines.length,3);assert.equal(row.lines[0][0][1],0);assert.equal(row.lines[2][0][0],1);assert.equal(api.syntheticMorphRow(morph.variants[0]).lines.length,3);
 api.drawMorph();assert.equal(canvas.dataset.profileCount,"3");assert.equal(canvas.dataset.originalCount,"2");assert.equal(canvas.width,2000);assert.equal(canvas.height,2*(78+3*108));assert.ok(calls.includes("A / ORIGINAL"));assert.ok(calls.includes("B / ORIGINAL"));assert.ok(calls.includes("M01 / 50.0%"));
 els.morphSpacing.value="144";api.drawMorph();assert.equal(canvas.style.height,(78+3*144)+"px");els.morphOriginalScope.value="full";api.drawMorph();assert.match(els.morphPlotNote.textContent,/complete native GNSS/);
});

test("VS multisensor waterfalls show native endpoints, signed axes, gaps and unmatched channels",()=>{
 const code=fs.readFileSync("vs/sensor-waterfalls.js","utf8").replace(/^export /gm,"");
 const {sensorSpecs,sensorRows,nativeSensorLines,syntheticSensorLines}=new Function(code+";return {sensorSpecs,sensorRows,nativeSensorLines,syntheticSensorLines}")();
 const scalar={id:"pressure",name:"Pressure",unit:"hPa",stride:1,times:[0,1,2,10,11],values:[1010,1011,1012,1008,1009]};
 const vector={id:"accel",name:"Acceleration",unit:"m/s²",stride:3,times:[0,1],values:[-3,4,0,3,-4,0]};
 const a={label:"A",sensor:{duration:11,rawChannels:[scalar,vector]}},b={label:"B",sensor:{duration:11,rawChannels:[{...scalar,values:[1000,1001,1002,998,999]}]}};
 const m={source_ranges:[{a_start_s:0,a_end_s:11,b_start_s:0,b_end_s:11}],variants:[{id:"morph-1",weight:.5,duration_s:11,segments:[{sensor_channels:[{id:"pressure",unit:"hPa",stride:1,times_s:[0,1,2,10,11],values:[[1005],[1006],null,[1003],[1004]]}]}]}]};
 const specs=sensorSpecs(m,a,b),p=specs.find(x=>x.id==="pressure"),v=specs.find(x=>x.id==="accel");
 const rows=sensorRows(m,a,b,p,"0",false);assert.equal(rows.length,3);assert.equal(rows[0].label,"A / ORIGINAL");assert.equal(rows[2].label,"B / ORIGINAL");assert.equal(rows[0].lines.length,2);assert.equal(rows[1].lines.length,2);assert.equal(rows[1].lines[0][0][1],1005);assert.equal(rows[2].lines[0][0][1],1000);
 assert.deepEqual(nativeSensorLines(vector,[{start:0,end:1}],"0"),[[[0,-3],[1,3]]]);assert.deepEqual(nativeSensorLines(vector,[{start:0,end:1}],"magnitude"),[[[0,5],[1,5]]]);assert.equal(sensorRows(m,a,b,v,"0",true)[1].lines.length,0);assert.equal(sensorRows(m,a,b,v,"0",true)[2].lines.length,0);
 const peak={...scalar,times:Array.from({length:4000},(_,i)=>i/4000),values:Array.from({length:4000},(_,i)=>i===1234?999:1)};assert.ok(nativeSensorLines(peak,[{start:0,end:1}],"0").flat().some(p=>p[1]===999));
});
