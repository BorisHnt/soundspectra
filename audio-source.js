// Local-only audio sources. PCM WAV uses Blob slices instead of full-file decoding.
// Compressed formats retain the browser's native full-buffer decoder.
const four=(v,o)=>String.fromCharCode(v.getUint8(o),v.getUint8(o+1),v.getUint8(o+2),v.getUint8(o+3));
export async function openAudioSource(file){
 const prefix=new DataView(await file.slice(0,12).arrayBuffer());
 if(prefix.byteLength>=12&&four(prefix,0)==="RIFF"&&four(prefix,8)==="WAVE")return openWav(file);
 if(prefix.byteLength>=12&&["RF64","RIFX"].includes(four(prefix,0)))throw Error("RF64 / big-endian WAV not supported yet");
 const context=new AudioContext();try{
  const decoded=await context.decodeAudioData(await file.arrayBuffer());const pcm=decoded.getChannelData(0);
  return {duration:decoded.duration,length:decoded.length,sampleRate:decoded.sampleRate,numberOfChannels:decoded.numberOfChannels,storageMode:"native-decoded",decodedBytes:decoded.length*decoded.numberOfChannels*4,
   async read(start,count){const out=new Float32Array(count),a=Math.max(0,start),b=Math.min(pcm.length,start+count);if(b>a)out.set(pcm.subarray(a,b),a-start);return out}};
 }finally{await context.close()}
}
async function openWav(file){
 let fmt=null,data=null;const head=new DataView(await file.slice(0,12).arrayBuffer()),limit=Math.min(file.size,head.getUint32(4,true)+8);
 for(let pos=12,steps=0;pos+8<=limit&&steps++<10000;){
  const h=new DataView(await file.slice(pos,pos+8).arrayBuffer()),id=four(h,0),size=h.getUint32(4,true),offset=pos+8;
  if(offset+size>limit)throw Error("Truncated WAV chunk");
  if(id==="fmt "){const f=new DataView(await file.slice(offset,offset+Math.min(size,64)).arrayBuffer());if(f.byteLength<16)throw Error("Invalid WAV format");let format=f.getUint16(0,true);
   const channels=f.getUint16(2,true),sampleRate=f.getUint32(4,true),align=f.getUint16(12,true),bits=f.getUint16(14,true);
   if(format===65534&&f.byteLength>=40){const sub=f.getUint32(24,true),tail=Array.from(new Uint8Array(f.buffer,28,12));if(tail.join(",")!=="0,0,16,0,128,0,0,170,0,56,155,113"||f.getUint16(18,true)!==bits)throw Error("Unsupported WAV extensible subtype / valid bits");format=sub}
   if(!((format===1&&[8,16,24,32].includes(bits))||(format===3&&[32,64].includes(bits)))||!channels||channels>32||!sampleRate||align!==channels*bits/8)throw Error("Unsupported WAV PCM format");fmt={format,channels,sampleRate,align,bits};
  }else if(id==="data"&&!data)data={offset,size};
  if(fmt&&data)break;pos=offset+size+(size&1);
 }
 if(!fmt||!data)throw Error("Missing WAV format or data");const {format,channels,sampleRate,align,bits}=fmt,length=Math.floor(data.size/align);
 if(!length)throw Error("Empty audio");
 return {duration:length/sampleRate,length,sampleRate,numberOfChannels:channels,storageMode:"wav-sliced",decodedBytes:0,async read(start,count){
  const out=new Float32Array(count),a=Math.max(0,start),b=Math.min(length,start+count);if(b<=a)return out;
  const v=new DataView(await file.slice(data.offset+a*align,data.offset+b*align).arrayBuffer());
  for(let i=0;i<b-a;i++){const o=i*align;let x;if(format===3)x=bits===32?v.getFloat32(o,true):v.getFloat64(o,true);else if(bits===8)x=(v.getUint8(o)-128)/128;else if(bits===16)x=v.getInt16(o,true)/32768;else if(bits===24){let n=v.getUint8(o)|(v.getUint8(o+1)<<8)|(v.getUint8(o+2)<<16);if(n&0x800000)n-=0x1000000;x=n/8388608}else x=v.getInt32(o,true)/2147483648;out[a-start+i]=Number.isFinite(x)?x:0}
  return out;
 }};
}
export async function readWindows(source,starts,n){const out=new Float32Array(starts.length*n);for(let i=0;i<starts.length;i++)out.set(await source.read(starts[i],n),i*n);return out}
export async function waveformEnvelope(source,start=0,end=source.length,columns=1024,shouldContinue=()=>true){
 const values=new Float32Array(columns*2);for(let x=0;x<columns;x++){if(!shouldContinue())return null;const a=Math.floor(start+x*(end-start)/columns),b=Math.max(a+1,Math.floor(start+(x+1)*(end-start)/columns)),count=Math.min(512,b-a),offset=a+Math.floor((b-a-count)/2),p=await source.read(offset,count);let lo=0,hi=0;for(const v of p){lo=Math.min(lo,v);hi=Math.max(hi,v)}values[2*x]=lo;values[2*x+1]=hi;if(x%64===63)await new Promise(r=>setTimeout(r,0))}return values;
}
