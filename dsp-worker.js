// Window-batched STFT. No complete PCM copy is required.
// Precompute twiddles once per worker/FFT size instead of calling sin/cos in every butterfly.
let fftTables=null;
function tables(n){if(fftTables?.n===n)return fftTables;const cos=new Float64Array(n/2),sin=new Float64Array(n/2),reverse=new Uint32Array(n);for(let k=0;k<n/2;k++){cos[k]=Math.cos(-2*Math.PI*k/n);sin[k]=Math.sin(-2*Math.PI*k/n)}for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;reverse[i]=j}return fftTables={n,cos,sin,reverse}}
function fft(re,im){const n=re.length,{cos,sin,reverse}=tables(n);for(let i=1;i<n;i++){const j=reverse[i];if(i<j){let v=re[i];re[i]=re[j];re[j]=v;v=im[i];im[i]=im[j];im[j]=v}}for(let len=2;len<=n;len*=2){const half=len/2,stride=n/len;for(let i=0;i<n;i+=len)for(let k=0;k<half;k++){const j=i+k,h=j+half,c=cos[k*stride],s=sin[k*stride],r=re[h]*c-im[h]*s,m=re[h]*s+im[h]*c;re[h]=re[j]-r;im[h]=im[j]-m;re[j]+=r;im[j]+=m}}}

let job=null;
function setup(id,n,sampleRate,length,rangeStart=0,rangeEnd=length,maxCols=900){
 if(![2048,4096,8192].includes(n)||!Number.isSafeInteger(length)||length<=0||!Number.isFinite(sampleRate)||sampleRate<=0)throw Error("Invalid input");
 const hop=Math.max(1,Math.round(sampleRate*.01)),firstFrame=Math.max(0,Math.ceil(rangeStart/hop)),lastFrame=Math.min(Math.ceil(length/hop)-1,Math.max(firstFrame,Math.ceil(rangeEnd/hop)-1)),frames=Math.max(1,lastFrame-firstFrame+1),cols=Math.min(maxCols,frames),bins=n/2+1;
 const win=new Float32Array(n);let sum=0;for(let j=0;j<n;j++){win[j]=.5-.5*Math.cos(2*Math.PI*j/(n-1));sum+=win[j]}
 return {id,n,sampleRate,length,hop,firstFrame,frames,cols,bins,win,sum,re:new Float64Array(n),im:new Float64Array(n),output:new Float32Array(cols*bins),next:0};
}
function windowStart(j,x){return (j.firstFrame+(j.cols===1?0:Math.round(x*(j.frames-1)/(j.cols-1))))*j.hop-Math.floor(j.n/2)}
function process(j,x,pcm,offset){const {n,re,im,win,sum,bins,output}=j;for(let k=0;k<n;k++){re[k]=(pcm[offset+k]||0)*win[k];im[k]=0}fft(re,im);for(let k=0;k<bins;k++){const a=Math.hypot(re[k],im[k])*(k===0||k===n/2?1:2)/sum;output[x*bins+k]=Math.max(-120,20*Math.log10(Math.max(a,1e-6)))}}
function done(j){const {id,cols,bins,hop,sampleRate,frames,n,output,firstFrame}=j;postMessage({type:"done",id,cols,bins,hop,sampleRate,frames,n,output,firstFrame},[output.buffer])}
function request(j){if(j.next>=j.cols){done(j);job=null;return}const count=Math.min(32,j.cols-j.next),starts=Array.from({length:count},(_,i)=>windowStart(j,j.next+i));postMessage({type:"need",id:j.id,starts,n:j.n})}
self.onmessage=({data:d})=>{try{
 if(d.type==="analyze"){const j=setup(d.id,d.n,d.sampleRate,d.pcm.length);for(let x=0;x<j.cols;x++){process(j,x,d.pcm,windowStart(j,x));if(x%20===0)postMessage({type:"progress",id:j.id,value:(x+1)/j.cols})}done(j)}
 else if(d.type==="start"){job=setup(d.id,d.n,d.sampleRate,d.length,d.rangeStart,d.rangeEnd,d.maxCols);request(job)}
 else if(d.type==="windows"&&job?.id===d.id){const j=job,count=Math.min(32,j.cols-j.next);if(!(d.pcm.length===count*j.n))throw Error("Wrong window batch size");for(let i=0;i<count;i++)process(j,j.next+i,d.pcm,i*j.n);j.next+=count;postMessage({type:"progress",id:j.id,value:j.next/j.cols});request(j)}
 }catch(e){job=null;postMessage({type:"error",id:d.id,message:String(e.message||e)})}};
