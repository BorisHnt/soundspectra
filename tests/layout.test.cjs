const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root=process.cwd();
const server=http.createServer((req,res)=>{const file=path.resolve(root,"."+new URL(req.url,"http://localhost").pathname.replace(/\/$/,"/index.html"));if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}const ext=path.extname(file);res.setHeader("Content-Type",{".html":"text/html",".css":"text/css",".js":"application/javascript"}[ext]||"text/plain");fs.createReadStream(file).pipe(res)});
(async()=>{let browser;try{
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
browser=await chromium.launch({headless:true});
for(const [width,height] of [[2560,1080],[1920,1080],[1721,864],[1600,1000],[1440,900],[1366,768],[1280,720],[1024,600]]){
 const page=await browser.newPage({viewport:{width,height}});const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.goto("http://127.0.0.1:"+server.address().port+"/",{waitUntil:"domcontentloaded"});
 await page.waitForFunction(()=>document.querySelectorAll("#tools button").length===9&&!document.querySelector("#import").disabled);
 await page.evaluate(()=>document.fonts.ready);
 assert.ok(await page.locator("#sensorRack").isVisible(),"SensorData must be visible by default");await page.locator("#sensorRackToggle").click();
 assert.equal(await page.locator("#meters,.meter,#lamp-GPU").count(),0,"Unused hardware indicators must be removed");
 assert.ok(await page.locator("#auxiliaryBay").isVisible(),"Workflow display must remain visible");
 const bay=await page.locator("#auxiliaryBay").boundingBox(),foot=await page.locator("footer").boundingBox();assert.ok(bay.x>=foot.x&&bay.y>=foot.y&&bay.x+bay.width<=foot.x+foot.width+1&&bay.y+bay.height<=foot.y+foot.height+1,"Workflow display outside footer");
 const screws=await page.locator(".fasteners i").evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el),slot=getComputedStyle(el,"::after");return {w:r.width,h:r.height,fill:s.backgroundColor,slot:slot.backgroundColor,slotWidth:slot.width}}));assert.equal(screws.length,4);for(const screw of screws)assert.deepEqual(screw,screws[0]);assert.notEqual(screws[0].slot,"rgba(0, 0, 0, 0)");
 const layout=await page.evaluate(()=>{const box=s=>{const el=document.querySelector(s),r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight}};return {docWidth:document.documentElement.scrollWidth,docHeight:document.documentElement.scrollHeight,shell:box("#console-shell"),header:box("header"),main:box("main"),footer:box("footer"),tools:box("main>aside.panel"),plot:box(".plot"),timeline:box(".timeline"),mcp:box(".right>.panel:first-child"),inspector:box(".right>.panel:last-child"),play:box("#play"),cancel:box("#cancel"),marker:box("#marker")};});
 console.log(width+"x"+height,JSON.stringify(layout));
 assert.equal(errors.length,0,errors.join(";"));assert.ok(layout.docWidth<=width+1&&layout.docHeight<=height+1,"Document overflows viewport");
 for(const name of ["header","main","footer","plot","timeline","mcp","inspector","play","cancel","marker"]){const r=layout[name];assert.ok(r.x>=0&&r.y>=0&&r.right<=width+1&&r.bottom<=height+1&&r.w>0&&r.h>0,name+" outside viewport");}
 assert.ok(Math.abs(layout.shell.w/layout.shell.h-1.6)<.02,"Console must retain Penpot aspect ratio");assert.ok(Math.abs(layout.shell.x-(width-layout.shell.w)/2)<2,"Console must be centered horizontally");assert.ok(Math.abs(layout.shell.y-(height-layout.shell.h)/2)<2,"Console must be centered vertically");assert.ok(layout.plot.w>layout.tools.w,"Spectrogram must dominate");assert.ok(layout.plot.h>=100,"Plot too small");assert.ok(layout.play.bottom<=layout.timeline.bottom+1,"Playback controls clipped");assert.ok(layout.cancel.bottom<=layout.mcp.bottom+1,"MCP stop control clipped");assert.ok(layout.marker.bottom<=layout.inspector.bottom+1,"Annotation controls clipped");
 const readout=await page.evaluate(()=>{const box=s=>{const r=document.querySelector(s).getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}};return {lcd:box(".annotation-id"),title:box("#annotation"),count:box("#annotationCount"),name:box("#annotationName"),details:box(".annotation-details")}});
 assert.ok(readout.title.right<=readout.count.left+1,"Annotation title overlaps count");assert.ok(Math.max(readout.title.bottom,readout.count.bottom)<=readout.name.top+1,"Annotation title/count overlaps name");assert.ok(readout.name.bottom<=readout.lcd.bottom+1,"Annotation name outside LCD");assert.ok(readout.lcd.bottom<=readout.details.top+1,"Annotation LCD overlaps details");
 if(width===1440){
  const sr=44100,n=sr*2,wav=Buffer.alloc(44+n*2);
  wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(n*2,40);
  for(let i=0;i<n;i++)wav.writeInt16LE(Math.round(16383*Math.sin(2*Math.PI*1000*i/sr)),44+2*i);
  await page.locator("#audioFile").setInputFiles({name:"test-tone.wav",mimeType:"audio/wav",buffer:wav});
  await page.waitForFunction(()=>document.querySelector("#operation").textContent==="COMPLETE",{},{timeout:30000});
  assert.equal(await page.locator("#filename").textContent(),"test-tone.wav");
  assert.ok(await page.locator("#empty").isHidden());
  assert.equal(await page.locator("#progress").getAttribute("aria-valuenow"),"100");
  assert.ok(await page.evaluate(()=>{const c=document.querySelector("#plot"),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data;let max=0;for(let i=0;i<d.length;i+=4)max=Math.max(max,d[i]);return max>40}),"Spectrogram should contain measured signal");
  await page.locator('[data-view="waveform"]').click();
  await page.locator('[data-view="spectrum"]').click();
  await page.locator('[data-view="spectrogram"]').click();
  await page.locator("#zoomIn").click();
  assert.equal(await page.locator("#zoomValue").textContent(),"200%");
  await page.locator("#zoomOut").click();
  assert.equal(await page.locator("#zoomValue").textContent(),"100%");
  await page.locator("#marker").click();
  assert.equal(await page.locator("#annotationCount").textContent(),"1 MARKERS");
  await page.locator("#speed").click();
  assert.equal(await page.locator("audio").evaluate(a=>a.playbackRate),1.25);
  await page.locator("#play").click();
  await page.waitForFunction(()=>document.querySelector("audio").currentTime>0);
  await page.locator("#stop").click();
  assert.ok(await page.locator("audio").evaluate(a=>a.paused));
  const plot=await page.locator("#plot").boundingBox(),pt=(x,y)=>({x:plot.x+plot.width*x,y:plot.y+plot.height*y});
  const drag=async(name,a,b)=>{await page.locator("#tools button").filter({hasText:new RegExp("^"+name+"$","i")}).click();await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:10});await page.mouse.up()};
  // Tone at 1000 Hz, select a region containing it.
  await drag("Rectangle",pt(.15,1-1400/(sr/2)),pt(.85,1-600/(sr/2)));
  await page.locator("#clipPlay").click();await page.waitForFunction(()=>!document.querySelector("#audio").paused);assert.ok(await page.locator("#plotPlayhead").isVisible());assert.ok(await page.locator("#wavePlayhead").isVisible());await page.waitForFunction(()=>document.querySelector("#audio").paused,{},{timeout:5000});await page.locator("#clipLoop").click();await page.locator("#clipPlay").click();await page.waitForFunction(()=>!document.querySelector("#audio").paused);await page.locator("#audio").evaluate(a=>a.currentTime=1.69);await page.waitForFunction(()=>!document.querySelector("#audio").paused&&document.querySelector("#audio").currentTime<1.2,{},{timeout:5000});await page.locator("#clipLoop").click();await page.locator("#stop").click();
  assert.match(await page.locator("#annotation").textContent(),/RECTANGLE/);
  await page.locator("#measure").click();await page.waitForFunction(()=>document.querySelector("#measureResult").textContent.includes("dBFS"),{},{timeout:20000});
  assert.ok(Math.abs(parseFloat(await page.locator("#measureResult").textContent())-1000)<15);
  await drag("Ellipse",pt(.2,.3),pt(.5,.6));await drag("Interval",pt(.1,.5),pt(.3,.5));await drag("Lasso",pt(.2,.2),pt(.4,.4));
  await page.locator("#tools button").filter({hasText:/^Polygon$/i}).click();for(const p of [pt(.2,.2),pt(.4,.2),pt(.3,.4)])await page.mouse.click(p.x,p.y);await page.keyboard.press("Enter");
  await drag("Brush / mask",pt(.2,.4),pt(.4,.5));await drag("Erase",pt(.25,.45),pt(.3,.5));
  assert.match(await page.locator("#annotationCount").textContent(),/7 MASKS/);
  await page.locator("#editMask").click();assert.equal(await page.locator("#maskList select[aria-label=\"Mask operation\"]").count(),7);await page.locator("#maskList select[aria-label=\"Mask operation\"]").first().selectOption("AND");await page.locator("#maskList select[aria-label=\"Mask operation\"]").first().selectOption("ADD");await page.locator("#maskList button").last().click();await page.locator("#maskClose").click();assert.match(await page.locator("#annotationCount").textContent(),/6 MASKS/);
  await page.locator("#zoomIn").click();await page.waitForFunction(()=>document.querySelector("#previewLabel").textContent==="LOCAL DETAIL",{},{timeout:30000});await page.locator("#zoomOut").click();
  // Delete an individual time marker via Pointer and keyboard, preserving all masks.
  await page.locator("#tools button").filter({hasText:/^Time marker$/i}).click();await page.mouse.click(pt(.95,.5).x,pt(.95,.5).y);assert.match(await page.locator("#annotationCount").textContent(),/2 MARKERS/);
  await page.locator("#tools button").filter({hasText:/^Pointer$/i}).click();await page.mouse.click(pt(.95,.5).x,pt(.95,.5).y);assert.match(await page.locator("#annotation").textContent(),/MARKER 2/);await page.keyboard.press("Delete");assert.equal(await page.locator("#annotationCount").textContent(),"1 MARKERS / 6 MASKS");
  await drag("Rectangle",pt(.7,.2),pt(.85,.4));await page.locator("#tools button").filter({hasText:/^Pointer$/i}).click();await page.mouse.click(pt(.75,.3).x,pt(.75,.3).y);assert.match(await page.locator("#annotation").textContent(),/RECTANGLE/);await page.locator("#clearMarkers").click();assert.equal(await page.locator("#annotationCount").textContent(),"1 MARKERS / 6 MASKS");
  console.log("DELETE_PASS: single marker via keyboard and single geometry via inspector, other annotations preserved");
  const wheel=async(mod,deltaY,x=.5,y=.5)=>{await page.locator("#plot").evaluate((el,p)=>{const r=el.getBoundingClientRect();el.dispatchEvent(new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:r.left+r.width*p.x,clientY:r.top+r.height*p.y,deltaY:p.deltaY,ctrlKey:p.mod==="ctrl",altKey:p.mod==="alt"}))},{mod,deltaY,x,y})};
  const axes=async()=>({x:await page.locator("#axisX").innerText(),y:await page.locator("#axisY").innerText()});
  const baseAxes=await axes();assert.ok(await page.locator("#panXWrap").isHidden());assert.ok(await page.locator("#panYWrap").isHidden());
  await page.keyboard.down("ControlLeft");await wheel("ctrl",-240,.7,.5);await page.keyboard.up("ControlLeft");assert.ok(await page.locator("#panXWrap").isVisible());assert.ok(await page.locator("#panYWrap").isHidden());assert.equal((await axes()).y,baseAxes.y);assert.notEqual((await axes()).x,baseAxes.x);
  await page.waitForFunction(()=>document.querySelector("#previewLabel").textContent==="LOCAL DETAIL",{},{timeout:30000});
  const xAxes=await axes();await wheel("alt",-240,.5,.75);assert.ok(await page.locator("#panYWrap").isVisible());assert.equal((await axes()).x,xAxes.x);assert.notEqual((await axes()).y,baseAxes.y);
  await page.locator("#panY").evaluate(el=>{el.value="1";el.dispatchEvent(new Event("input",{bubbles:true}))});const top=await axes();assert.notEqual(top.y,baseAxes.y);assert.equal(top.x,xAxes.x);
  await page.locator("#panX").evaluate(el=>{el.value="0";el.dispatchEvent(new Event("input",{bubbles:true}))});assert.equal((await axes()).y,top.y);
  for(let i=0;i<5;i++){await wheel("alt",240);await wheel("ctrl",240)}
  assert.ok(await page.locator("#panXWrap").isHidden());assert.ok(await page.locator("#panYWrap").isHidden());assert.deepEqual(await axes(),baseAxes);console.log("AXIS_ZOOM_PASS: independent wheel zoom, both sliders, reset and axes");
  console.log("SELECTION_PASS: all geometries, mask editor, sampled measurement, adaptive zoom");
  // Rename a marker and a mask locally, without altering geometry or deleting them.
  await page.locator("#editMask").click();assert.equal(await page.locator("#maskList input").count(),7);
  await page.locator("#maskList input").first().fill("Arrival marker");await page.locator("#maskList input").first().press("Enter");
  await page.locator("#maskList input").nth(1).fill("Motor harmonic");await page.locator("#maskList input").nth(1).press("Enter");await page.locator("#maskClose").click();
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>document.querySelector("#operation").textContent==="COMPLETE"&&!document.querySelector("#import").disabled,{},{timeout:30000});
  await page.locator("#editMask").click();assert.equal(await page.locator("#maskList input").first().inputValue(),"Arrival marker");assert.equal(await page.locator("#maskList input").nth(1).inputValue(),"Motor harmonic");await page.locator("#maskClose").click();
  const downloading=page.waitForEvent("download");await page.locator("#export").click();const download=await downloading;
  assert.equal(download.suggestedFilename(),"soundspectra-session.json");
  const session=JSON.parse(fs.readFileSync(await download.path(),"utf8"));assert.equal(session.annotations.length,1);assert.equal(session.masks.length,6);assert.equal(session.annotations[0].label,"Arrival marker");assert.equal(session.masks[0].label,"Motor harmonic");console.log("ANNOTATION_NAMES_PASS: rename markers and masks, cache reload, JSON export");
  assert.equal(errors.length,0,errors.join(";"));
  await page.screenshot({path:"layout-audio-1440x900.png"});
  console.log("AUDIO_SMOKE_PASS: import, spectrogram, views, zoom, marker, speed, playback, export");
  if(!await page.locator("#sensorRack").isVisible())await page.locator("#sensorRackToggle").click();await page.locator("#sensorRack").waitFor({state:"visible"});
  await page.locator("#sdFile").setInputFiles({name:"accelerometer.csv",mimeType:"text/csv",buffer:Buffer.from("timestamp_s,x,y,z\n0,0,0,9\n0.1,1,2,9\n1,0,0,10\n1.5,2,3,8")});
  await page.waitForFunction(()=>document.querySelector("#sdMeta").textContent.includes("1 CHANNELS"));
  assert.equal(await page.locator("#sdSignals canvas").count(),2);assert.equal(await page.locator("#sdShare").isChecked(),false);
  await page.locator("#sdEventNew").click();await page.locator("#sdKind").selectOption("station");await page.locator("#sdStart").fill("0.5");await page.locator("#sdStation").fill("Test station");await page.locator("#sdLabel").fill("Arrival");await page.locator("#sdEventSave").click();assert.match(await page.locator("#sdEvents option").last().textContent(),/Test station/);
  await page.locator("#sdNotes").fill("Field note test");await page.locator("#sdAudioShift").fill("-0.240");await page.locator("#sdAudioShift").press("Tab");await page.locator("#sdAudioScale").fill("102.500");await page.locator("#sdAudioScale").press("Tab");await page.locator("#sdShare").check();await page.waitForTimeout(500);
  await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>document.querySelector("#operation").textContent==="COMPLETE",{},{timeout:30000});if(!await page.locator("#sensorRack").isVisible())await page.locator("#sensorRackToggle").click();
  assert.equal(await page.locator("#sdNotes").inputValue(),"Field note test");assert.equal(await page.locator("#sdAudioShift").inputValue(),"-0.240");assert.equal(await page.locator("#sdAudioScale").inputValue(),"102.500");assert.equal(await page.locator("#sdShare").isChecked(),true);await page.locator("#sdFit").click();const track=page.locator("#sdSignals canvas[data-channel=audio]");await track.evaluate(el=>{const r=el.getBoundingClientRect();const plain=new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:r.left+r.width*.5,clientY:r.top+10,deltaY:-300});el.dispatchEvent(plain);if(plain.defaultPrevented)throw Error("Plain wheel must scroll normally");el.dispatchEvent(new WheelEvent("wheel",{bubbles:true,cancelable:true,ctrlKey:true,clientX:r.left+r.width*.5,clientY:r.top+10,deltaY:-300}))});await page.waitForFunction(()=>!document.querySelector("#sdPan").disabled);await page.locator("#sdPan").evaluate(el=>{el.value=1000;el.dispatchEvent(new Event("input",{bubbles:true}))});await page.waitForFunction(()=>document.querySelector("#sdPan").value==="1000");await page.locator("#sdFit").click();await page.waitForFunction(()=>document.querySelector("#sdPan").disabled);assert.match(await page.locator("#sdEvents option").last().textContent(),/Test station/);
  page.once("dialog",d=>d.accept());await page.locator("#sdFile").setInputFiles({name:"gps.tsv",mimeType:"text/tab-separated-values",buffer:Buffer.from("1\tFIX\t1000\t4\t0\t0\t43.2\t5.4\n1\tFIX\t1500\t4\t0\t0\t43.2\t5.4\n1\tFIX\t2000\t4\t2\t0\t43.201\t5.401")});await page.waitForFunction(()=>document.querySelector("#geoStatus").textContent.includes("3 GNSS FIXES"));await page.locator("#sdEventNew").click();await page.locator("#sdKind").selectOption("station");await page.locator("#sdStart").fill("0.5");await page.locator("#sdLabel").fill("Arrival");await page.locator("#sdEventSave").click();await page.locator("#geoFile").setInputFiles({name:"stops.txt",mimeType:"text/plain",buffer:Buffer.from("stop_id,stop_name,stop_lat,stop_lon\na,Nearby,43.2,5.4\nb,Far,43.3,5.5")});await page.waitForFunction(()=>document.querySelector("#geoMapCount").textContent.includes("1 / 2 STOPS"));await page.locator("#geoStopMode").selectOption("all");assert.match(await page.locator("#geoMapCount").textContent(),/2 \/ 2 STOPS/);await page.locator("#geoStopMode").selectOption("matched");const map=page.locator("#geoMap");await map.scrollIntoViewIfNeeded();await map.evaluate(el=>{const r=el.getBoundingClientRect();const plain=new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,deltaY:-300});el.dispatchEvent(plain);if(plain.defaultPrevented)throw Error("Geo plain wheel prevented");const ctrl=new WheelEvent("wheel",{bubbles:true,cancelable:true,ctrlKey:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2,deltaY:-300});el.dispatchEvent(ctrl);if(!ctrl.defaultPrevented)throw Error("Geo Ctrl-wheel not handled")});assert.match(await page.locator("#geoMapCount").textContent(),/2\.5×/);const geoBox=await map.boundingBox();const before=await map.evaluate(el=>el.toDataURL());await page.mouse.move(geoBox.x+geoBox.width/2,geoBox.y+geoBox.height/2);await page.mouse.down();await page.mouse.move(geoBox.x+geoBox.width/2+40,geoBox.y+geoBox.height/2+20,{steps:4});await page.mouse.up();assert.notEqual(await map.evaluate(el=>el.toDataURL()),before);await page.locator("#geoFit").click();assert.match(await page.locator("#geoMapCount").textContent(),/1\.0×/);console.log("GEOTRACK_NAVIGATION_PASS: stop filter, Ctrl-wheel zoom, drag and fit");
  assert.equal(errors.length,0,errors.join(";"));await page.locator("#sdClose").click();console.log("SENSOR_RACK_PASS: import, tracks, station event, offset, notes, consent and reload");
  // Sparse PCM fixture: 22 minutes / >100 MiB without allocating a huge buffer.
  const longDir=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"spectra-long-")),longPath=path.join(longDir,"long-test.wav"),longSamples=sr*22*60,longBytes=longSamples*2,header=Buffer.from(wav.subarray(0,44));
  header.writeUInt32LE(longBytes+36,4);header.writeUInt32LE(longBytes,40);const fd=fs.openSync(longPath,"w");try{fs.writeSync(fd,header);fs.ftruncateSync(fd,longBytes+44)}finally{fs.closeSync(fd)}
  try{await page.locator("#audioFile").setInputFiles(longPath);await page.waitForFunction(()=>document.querySelector("#filename").textContent==="long-test.wav"&&document.querySelector("#operation").textContent==="COMPLETE",{},{timeout:60000});assert.ok((await page.locator("#metadata").textContent()).includes("22:00"));assert.ok((await page.locator("#log").textContent()).includes("WAV-SLICED"));assert.equal(errors.length,0,errors.join(";"));console.log("LONG_WAV_PASS: 22 minutes, "+(longBytes/1048576).toFixed(1)+" MiB, file-sliced PCM analysis");await page.reload({waitUntil:"domcontentloaded"});await page.waitForFunction(()=>document.querySelector("#filename").textContent==="long-test.wav"&&document.querySelector("#operation").textContent==="COMPLETE",{},{timeout:60000});assert.ok((await page.locator("#metadata").textContent()).includes("22:00"));assert.ok((await page.locator("#log").textContent()).includes("LOCAL AUDIO RESTORED"));await page.locator("#session").click();assert.match(await page.locator("#cacheStatus").textContent(),/RECORDING SAVED LOCALLY/);page.once("dialog",d=>d.accept());await page.locator("#forgetRecording").click();await page.waitForFunction(()=>document.querySelector("#filename").textContent==="NO RECORDING"&&!document.querySelector("#import").disabled,{},{timeout:30000});console.log("LONG_CACHE_PASS: 111 MiB WAV restored after reload and local cache cleared")}finally{fs.rmSync(longDir,{recursive:true,force:true})}
 }
 await page.close();
}
}finally{if(browser)await browser.close();server.close()}})().catch(e=>{console.error(e);process.exitCode=1});
