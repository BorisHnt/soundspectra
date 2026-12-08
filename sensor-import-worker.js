import {importSensors} from "./sensor-data.js";
self.onmessage=async({data:file})=>{try{const data=await importSensors(file);const transfer=data.channels.flatMap(c=>[c.times.buffer,c.values.buffer]);self.postMessage({ok:true,data},transfer)}catch(e){self.postMessage({ok:false,error:String(e.message||e)})}};
