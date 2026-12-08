const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),zlib=require("node:zlib");
const load=()=>import("data:text/javascript;base64,"+Buffer.from(fs.readFileSync("sensor-data.js")).toString("base64"));
const batch=(boot,sensor,rows)=>boot+"\tRAW_SENSOR\t1000\t2000\tandroid.sensor."+sensor+"\t"+rows.join(";");
test("Health Tracker monotonic RAW_SENSOR batches retain axes and common origin",async()=>{
 const {parseSensorEntries,windowStats,sampleWindow}=await load();
 const d=parseSensorEntries([{name:"raw.tsv",text:[batch(1,"accelerometer",["1000000000,3,3,4,0","1020000000,3,0,0,0","5000000000,3,0,0,12"]),batch(1,"pressure",["1010000000,3,991.5","1030000000,3,992"])].join("\n")}]);
 assert.equal(d.clock,"monotonic");assert.equal(d.duration_s,4);assert.equal(d.sample_count,5);
 const a=d.channels.find(c=>c.id==="accelerometer"),p=d.channels.find(c=>c.id==="pressure");assert.equal(a.stride,3);assert.ok(Math.abs(p.times[0]-.01)<1e-8);
 assert.equal(windowStats(a,0,4.1).max,12);assert.equal(windowStats(a,0,.03,"x").mean,1.5);assert.equal(windowStats(a,1,3).count,0);
 assert.equal(sampleWindow(a,0,4.1,2).samples.length,2);
});
test("CSV/JSON explicit units, UTC clock and unsupported files",async()=>{
 const {parseSensorEntries}=await load();const d=parseSensorEntries([{name:"pressure.csv",text:"timestamp_ms,value\n1700000000000,991\n1700000000200,992"},{name:"README.txt",text:"not raw data"}]);
 assert.equal(d.clock,"utc");assert.equal(d.skipped.length,1);assert.equal(d.channels[0].unit,"hPa");
 const j=parseSensorEntries([{name:"records.json",text:JSON.stringify([{sensor:"gravity",timestamp_ns:5000000000,values:[0,0,9.81]},{sensor:"gravity",timestamp_ns:6000000000,values:[0,0,9.8]}])}]);assert.equal(j.duration_s,1);
});
test("mixed boot IDs and ambiguous timestamp units are rejected",async()=>{
 const {parseSensorEntries}=await load();assert.throws(()=>parseSensorEntries([{name:"raw.tsv",text:[batch(1,"pressure",["1000000000,3,991"]),batch(2,"pressure",["2000000000,3,992"])].join("\n")}]),/boot/);assert.throws(()=>parseSensorEntries([{name:"pressure.csv",text:"timestamp,value\n1234,991"}]),/No recognized/);
});
function crc(b){let c=-1;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return(c^-1)>>>0}
function zip(name,content,method=8){const n=Buffer.from(name),raw=Buffer.from(content),data=method===8?zlib.deflateRawSync(raw):raw,l=Buffer.alloc(30),c=Buffer.alloc(46),e=Buffer.alloc(22);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(method,8);l.writeUInt32LE(crc(raw),14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(raw.length,22);l.writeUInt16LE(n.length,26);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(method,10);c.writeUInt32LE(crc(raw),16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(1,8);e.writeUInt16LE(1,10);e.writeUInt32LE(c.length+n.length,12);e.writeUInt32LE(l.length+n.length+data.length,16);return Buffer.concat([l,n,data,c,n,e])}
test("stored and deflated ZIP entries verify size and CRC",async()=>{const {zipEntries,parseSensorEntries}=await load();for(const method of [0,8]){const bytes=zip("pressure.csv","timestamp_s,value\n0,991\n1,992",method),entries=await zipEntries(new Blob([bytes]));assert.equal(parseSensorEntries(entries).duration_s,1);const damaged=Buffer.from(bytes);damaged[30+"pressure.csv".length]^=1;await assert.rejects(zipEntries(new Blob([damaged])))}})

test("current HTR session.json, research batches and numeric radio/GNSS signals",async()=>{const {parseSensorEntries}=await load();const d=parseSensorEntries([{name:"session.json",text:JSON.stringify({boot:"345",startNs:1000000000,startUtc:"2026-12-08T10:00:00Z"})},{name:"signaux-bruts.tsv",text:"345\tRESEARCH_RAW_SENSOR\t1100\t2000\tandroid.sensor.accelerometer\t1200000000,3,1,2,3;1300000000,3,4,5,6\n345\tWIFI_LINK\t1400\t-55\t2462\tprivate SSID\n345\tCELL\t1500\tLTE\t-90\tcell identifier\n345\tNORMAL_GNSS\t1600\t10\t8\t30.2\t5\n345\tNORMAL_FIX\t1700\t10\t4.5\t1\t43.123\t5.456"}]);assert.equal(d.time_reference,"health_tracker_session_start");assert.ok(Math.abs(d.channels.find(c=>c.id==="accelerometer").times[0]-.2)<1e-8);assert.equal(d.channels.find(c=>c.id==="wifi_signal").values[0],-55);assert.equal(d.channels.find(c=>c.id==="gps_speed").values[0],4.5);assert.ok(!JSON.stringify(d).includes("private SSID"));assert.ok(!JSON.stringify(d.channels).includes("43.123"));assert.equal(d.positions.length,1);assert.equal(d.positions[0].lat,43.123);assert.equal(d.positions[0].lon,5.456);assert.equal(d.sample_count,6)});
