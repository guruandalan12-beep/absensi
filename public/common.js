const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const say=(id,t,ok)=>{$(id).textContent=t;$(id).style.color=ok===true?'var(--ok)':ok===false?'var(--no)':'var(--ink)'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const store={get:k=>{try{return sessionStorage.getItem(k)}catch(e){return null}},set:(k,v)=>{try{v?sessionStorage.setItem(k,v):sessionStorage.removeItem(k)}catch(e){}}};
let token=null,atoken=null;

async function call(path,body,tk){
 const res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{...(tk&&{authorization:'Bearer '+tk})},body:body&&JSON.stringify(body)}).catch(()=>{throw new Error('Tidak ada koneksi internet.')});
 const j=await res.json().catch(()=>({error:'Server bermasalah.'}));
 if(!res.ok){const e=new Error(j.error);e.status=res.status;
  if(res.status===401&&tk){tk===token?logout():alogout()}throw e}
 return j;
}
/* model wajah */
let ready;
function models(){return ready||=(async()=>{
 for(const[f,net]of[['m-det',faceapi.nets.tinyFaceDetector],['m-lm',faceapi.nets.faceLandmark68Net],['m-rec',faceapi.nets.faceRecognitionNet]]){
  const parts=f==='m-rec'?[1,2,3].map(i=>f+'-'+i):[f];
  const text=await Promise.all(parts.map(async p=>{const res=await fetch('/'+p+'.json');if(!res.ok)throw new Error('model');return res.text()}));
  const j=JSON.parse(text.join('')),bin=Uint8Array.from(atob(j.b64),c=>c.charCodeAt(0));
  await net.loadFromWeightMap(faceapi.tf.io.decodeWeights(bin.buffer,j.specs))}
})().catch(e=>{ready=null;throw e})}
const opt=()=>new faceapi.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:.5});
const detect=el=>faceapi.detectAllFaces(el,opt()).withFaceLandmarks().withFaceDescriptors();
const mouth=l=>{const p=l.positions,d=(a,b)=>Math.hypot(p[a].x-p[b].x,p[a].y-p[b].y);return d(62,66)/d(60,64)};
function thumb(el){const w=el.videoWidth||el.width,h=el.videoHeight||el.height,s=96/Math.max(w,h),c=document.createElement('canvas');c.width=w*s;c.height=h*s;c.getContext('2d').drawImage(el,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.6)}

/* kamera */
let busy=false;
async function withCamera(video,hint,job){
 if(busy)return;busy=true;let stream;
 try{
  say(hint,'Membuka kamera…');
  stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}});
  video.srcObject=stream;video.hidden=false;await video.play();
  say(hint,'Memuat model wajah (pertama kali agak lama)…');await models();
  await job();
 }catch(e){
  if(['NotAllowedError','NotFoundError','NotReadableError','TypeError'].includes(e.name)&&!stream){say(hint,'Kamera tidak bisa dipakai di perangkat atau aplikasi ini. Coba buka lewat browser.',false);if(hint==='hint')$('fallback').hidden=false}
  else say(hint,e.message==='timeout'?'Waktu habis. Coba lagi di tempat yang lebih terang.':'Scan gagal. Coba lagi.',false);
 }finally{stream?.getTracks().forEach(t=>t.stop());video.hidden=true;busy=false}
}
async function waitFor(video,hint,text,ok){
 const end=Date.now()+30000;
 while(Date.now()<end){
  const all=await detect(video);
  if(all.length!==1)say(hint,all.length?'Pastikan hanya satu wajah di kamera.':'Arahkan wajah ke kamera.');
  else{const note=ok(all[0]);if(note===true)return all[0];say(hint,note||text)}
  await sleep(120);
 }
 throw new Error('timeout');
}

const position=()=>new Promise((ok,no)=>navigator.geolocation?navigator.geolocation.getCurrentPosition(p=>ok(p.coords),()=>no(new Error('Lokasi ditolak atau tidak terbaca. Aktifkan GPS dan izinkan lokasi.')),{enableHighAccuracy:true,timeout:20000,maximumAge:0}):no(new Error('Perangkat ini tidak punya GPS.')));
const badge=s=>`<span class="badge ${esc(s)}">${esc(s)}</span>`;
const table=(h,b)=>b.length?`<table><tr>${h.map(x=>`<th>${x}</th>`).join('')}</tr>${b.map(r=>`<tr>${r.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>`:'<p>Belum ada data.</p>';

const closed=f=>mouth(f.landmarks)<.25;
