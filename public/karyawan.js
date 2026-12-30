/* karyawan */
token=store.get('t');let name=store.get('n'),proof=null;
const resetProof=()=>{proof=null;$('preview').style.display='none';say('hint','')};
function show(){$('login').hidden=!!token;$('me').hidden=!token;$('who').textContent=name||'';if(token)loadMine()}
function logout(){if($('surat'))$('surat').value='',$('docprev').style.display='none',doc='';token=name=null;store.set('t');store.set('n');resetProof();show()}
async function loadMine(){try{const d=await call('me',null,token);$('mine').innerHTML=table(['Tanggal','Jam','Jenis','Terlambat','Status'],d.rows.map(r=>[r.date,r.time,r.kind,r.late?'Ya':'Tidak',r.status]))}catch(e){$('mine').textContent=e.message}}
$('login').onsubmit=async e=>{e.preventDefault();try{const d=await call('login',{nip:$('lname').value,pin:$('lpin').value});token=d.token;name=d.name;store.set('t',token);store.set('n',name);$('lpin').value='';say('lmsg','');show()}catch(err){say('lmsg',err.message,false)}};
$('out').onclick=logout;

/* buka mulut lalu tutup, baru kirim wajah ke server untuk dicocokkan */
$('scan').onclick=()=>{resetProof();withCamera($('vid'),'hint',async()=>{
 const first=await waitFor($('vid'),'hint','Lihat kamera, mulut tertutup.',closed);
 await waitFor($('vid'),'hint','Sekarang BUKA MULUT lebar.',f=>mouth(f.landmarks)>.45);
 const last=await waitFor($('vid'),'hint','Tutup mulut lagi.',closed);
 if(faceapi.euclideanDistance(first.descriptor,last.descriptor)>.5)return say('hint','Wajah berubah saat scan. Ulangi.',false);
 proof={face:Array.from(last.descriptor),photo:thumb($('vid')),at:Date.now()};
 $('preview').src=proof.photo;$('preview').style.display='block';say('hint','Wajah terbaca. Tekan Kirim absen.',true)})};
const kind=()=>document.querySelector('input[name=jenis]:checked').value,isLeave=()=>!['Masuk','Pulang'].includes(kind());
const today=()=>new Date(Date.now()+7*36e5).toISOString().slice(0,10);
let doc='';
const clearDoc=()=>{doc='';$('surat').value='';$('docprev').style.display='none'};
function shrink(file){return new Promise((ok,no)=>{const img=new Image(),url=URL.createObjectURL(file);
 img.onload=()=>{URL.revokeObjectURL(url);let side=1400,out;
  do{const s=Math.min(1,side/Math.max(img.width,img.height)),c=document.createElement('canvas');c.width=img.width*s;c.height=img.height*s;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);out=c.toDataURL('image/jpeg',.7);side*=.8}while(out.length>450000);ok(out)};
 img.onerror=()=>{URL.revokeObjectURL(url);no(new Error('Foto tidak bisa dibaca. Pilih foto lain.'))};img.src=url})}
$('surat').onchange=async()=>{const f=$('surat').files[0];doc='';$('docprev').style.display='none';if(!f)return;
 try{doc=await shrink(f);$('docprev').src=doc;$('docprev').style.display='block';say('msg','')}catch(e){clearDoc();say('msg',e.message,false)}};
$('jenis').onchange=()=>{$('docbox').hidden=kind()!=='Sakit';const l=isLeave();$('tglbox').hidden=!l;if(l&&!$('tgl').value)$('tgl').value=today();
 $('ket').placeholder=!l?'Opsional':kind()==='Geser Jam'?'Wajib. Contoh: masuk 10.00, pulang 18.00':'Wajib. Tulis alasannya';say('msg','')};
$('form').onsubmit=async e=>{e.preventDefault();
 if(!proof||Date.now()-proof.at>120000)return say('msg','Scan wajah dulu (berlaku 2 menit).',false);
 if(isLeave()&&!$('ket').value.trim())return say('msg','Isi keterangan dulu.',false);
 $('send').disabled=true;
 try{const l=isLeave(),jenis=kind();let loc={};
  if(!l){say('msg','Mengambil lokasi…');const p=await position();loc={lat:p.latitude,lng:p.longitude,accuracy:p.accuracy}}else say('msg','Mengirim…');
  const r=await call('attend',{kind:jenis,date:l?$('tgl').value:undefined,note:$('ket').value,...loc,doc:jenis==='Sakit'&&doc?doc:undefined,face:proof.face,photo:proof.photo},token);
  $('ket').value='';clearDoc();resetProof();say('msg',l?`${jenis} tanggal ${r.date} terkirim. Menunggu persetujuan.`:`Terkirim pukul ${r.time} ${r.late?' (terlambat)':''}. Menunggu persetujuan.`,true);loadMine()}
 catch(err){say('msg',err.message,false)}finally{$('send').disabled=false}};

const tick=()=>{const d=new Date();$('clock').textContent=d.toLocaleTimeString('en-GB');$('date').textContent=d.toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})};
tick();setInterval(tick,1000);show();
