/* admin */
atoken=store.get('a');let data=null;
function ashow(){$('alogin').hidden=!!atoken;$('panel').hidden=!atoken;if(atoken)load(true)}
function alogout(){atoken=data=null;store.set('a');ashow()}
$('alogin').onsubmit=async e=>{e.preventDefault();try{const d=await call('admin/login',{pin:$('apin').value});atoken=d.token;store.set('a',atoken);$('apin').value='';say('amsg','');ashow()}catch(err){say('amsg',err.message,false)}};
$('aout').onclick=alogout;
const HEAD=['Tanggal','Jam','NIP','Nama','Jenis','Keterangan','Jarak (m)','Terlambat','Status'];
const line=r=>[r.date,r.time,r.nip||'',r.name,r.kind,r.note,r.place==='-'?'':r.distance,r.late?'Ya':'Tidak',r.status];
const item=r=>`<div class="item"><img src="${esc(r.photo)}" alt="Foto"><div><b>${esc(r.nip?r.nip+' · ':'')}${esc(r.name)}</b> ${badge(r.status)}<small>${esc(r.date)} ${esc(r.time)} · ${esc(r.kind)}${r.late?' · Terlambat':''}</small><small>${r.place==='-'?'':esc(r.distance)+' m dari kantor'}${r.note?(r.place==='-'?'':' · ')+esc(r.note):''}</small><div class="act">${r.doc?`<button data-id="${esc(r.id)}" data-doc="1">Lihat surat dokter</button>`:''}<button data-id="${esc(r.id)}" data-s="Disetujui">Setujui</button><button data-id="${esc(r.id)}" data-s="Ditolak">Tolak</button></div></div></div>`;
async function load(fill){
 try{data=await call('admin/data',null,atoken)}catch(e){return say('pmsg',e.message,false)}
 say('pmsg','Diperbarui '+new Date().toLocaleTimeString('en-GB'));
 const {rows,today,employees,settings}=data,q=rows.filter(r=>r.status==='Menunggu'),td=rows.filter(r=>r.date===today);
 $('queue').innerHTML=q.map(item).join('')||'<p>Tidak ada antrean.</p>';
 $('sP').textContent=q.length;$('sS').textContent=td.filter(r=>r.status==='Disetujui').length;$('sL').textContent=td.filter(r=>r.late&&r.status!=='Ditolak').length;
 const K=['Masuk','Cuti','Ijin','Sakit','Geser Jam'],n={};rows.filter(r=>r.date.slice(0,7)===today.slice(0,7)&&r.status!=='Ditolak'&&K.includes(r.kind)).forEach(r=>(n[(r.nip?r.nip+' · ':'')+r.name]=n[(r.nip?r.nip+' · ':'')+r.name]||[0,0,0,0,0])[K.indexOf(r.kind)]++);
 $('usage').innerHTML=table(['Nama','Hadir','Cuti','Ijin','Sakit','Geser Jam'],Object.entries(n).sort((a,b)=>a[0].localeCompare(b[0])).map(([x,c])=>[x,...c]));
 $('rekap').innerHTML=table(HEAD,rows.map(line));
 $('docs').innerHTML=docs(rows).map(r=>`<div class="item" style="justify-content:space-between;align-items:center"><span>${esc(r.date)} · ${esc(r.nip?r.nip+' · ':'')}${esc(r.name)}</span><button data-id="${esc(r.id)}">Lihat surat</button></div>`).join('')||'<p>Belum ada data.</p>';
 $('faces').innerHTML=employees.map(f=>`<div class="item" style="justify-content:space-between;align-items:center"><span>${esc((f.nip?f.nip+' · ':'')+f.name)}</span><button data-id="${esc(f.id)}">Hapus</button></div>`).join('');
 if(fill)for(const k of['jam','tol','lat','lng'])$(k).value=settings[k];
}
async function viewDoc(id){try{const d=await call('admin/doc',{id},atoken);$('docimg').src=d.data;$('docview').style.display='flex'}catch(e){say('pmsg',e.message,false)}}
$('docview').onclick=()=>{$('docview').style.display='none';$('docimg').src=''};
const docs=rows=>rows.filter(r=>r.doc);
$('docs').onclick=e=>{const b=e.target.closest('button');if(b)viewDoc(b.dataset.id)};
$('queue').onclick=async e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.doc)return viewDoc(b.dataset.id);b.disabled=true;try{await call('admin/status',{id:b.dataset.id,status:b.dataset.s},atoken);await load()}catch(err){b.disabled=false;say('pmsg',err.message,false)}};
$('faces').onclick=async e=>{const b=e.target.closest('button');if(!b)return;if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Yakin hapus?';return}try{await call('admin/remove',{id:b.dataset.id},atoken);await load()}catch(err){say('ehint',err.message,false)}};
$('daftar').onclick=()=>{const nip=$('nip').value.trim().toUpperCase(),nama=$('baru').value.trim(),pin=$('npin').value;
 if(!nip)return say('ehint','Isi kode NIP dulu.',false);
 if(!nama)return say('ehint','Isi nama dulu.',false);
 if(!/^\d{6}$/.test(pin))return say('ehint','PIN harus 6 angka.',false);
 if(!$('setuju').checked)return say('ehint','Centang persetujuan karyawan dulu.',false);
 withCamera($('evid'),'ehint',async()=>{const got=[];
  while(got.length<3){const f=await waitFor($('evid'),'ehint','Lihat kamera, mulut tertutup ('+(got.length+1)+'/3)',closed);got.push(f.descriptor);await sleep(400)}
  try{await call('admin/employee',{nip,name:nama,pin,face:Array.from(got[0],(_,i)=>(got[0][i]+got[1][i]+got[2][i])/3)},atoken);$('nip').value=$('baru').value=$('npin').value='';$('setuju').checked=false;say('ehint',nip+' · '+nama+' terdaftar.',true);load()}catch(err){say('ehint',err.message,false)}})};
$('here').onclick=async()=>{try{say('rmsg','Mengambil lokasi…');const p=await position();$('lat').value=p.latitude.toFixed(6);$('lng').value=p.longitude.toFixed(6);say('rmsg',`Akurasi ${Math.round(p.accuracy)} m. Tekan Simpan.`)}catch(e){say('rmsg',e.message,false)}};
$('rules').onsubmit=async e=>{e.preventDefault();try{await call('admin/settings',Object.fromEntries(['jam','tol','lat','lng'].map(k=>[k,$(k).value.trim()])),atoken);say('rmsg','Tersimpan.',true)}catch(err){say('rmsg',err.message,false)}};
$('csv').onclick=()=>{if(!data)return;const cell=v=>{v=String(v);if(/^[=+\-@]/.test(v))v="'"+v;return'"'+v.replace(/"/g,'""')+'"'};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+[HEAD,...data.rows.map(line)].map(r=>r.map(cell).join(',')).join('\n')],{type:'text/csv'}));a.download='absensi.csv';a.click()};
setInterval(()=>{if(atoken&&!document.hidden&&!busy)load()},15000);

ashow();
