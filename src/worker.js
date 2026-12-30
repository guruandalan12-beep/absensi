const json = (d, s = 200) => Response.json(d, { status: s, headers: { 'cache-control': 'no-store' } });
class Bad extends Error { constructor(m, s = 400) { super(m); this.status = s; } }
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const slug = n => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function hashPin(pin, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}
const wib = () => { const s = new Date(Date.now() + 7 * 36e5).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
const code = v => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
const vector = v => { if (!Array.isArray(v) || v.length !== 128 || !v.every(Number.isFinite)) throw new Bad('Data wajah tidak valid.'); return v; };
const faceDistance = (a, b) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0));
function meters(a, b, c, d) {
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return Math.round(12742000 * Math.asin(Math.sqrt(h)));
}
async function settings(db) {
  const { results } = await db.prepare('SELECT k,v FROM settings').all();
  return { jam: '08:00', tol: '10', lat: '', lng: '', ...Object.fromEntries(results.map(r => [r.k, r.v])) };
}
// 5 kali salah = dikunci 15 menit
async function guard(db, id, check) {
  const now = Date.now();
  const f = await db.prepare('SELECT n,until FROM fails WHERE id=?').bind(id).first();
  if (f && f.until > now) throw new Bad('Terlalu banyak percobaan salah. Coba lagi 15 menit lagi.', 429);
  if (await check()) { await db.prepare('DELETE FROM fails WHERE id=?').bind(id).run(); return; }
  const n = (f && !f.until ? f.n : 0) + 1;
  await db.prepare('INSERT OR REPLACE INTO fails (id,n,until) VALUES (?,?,?)').bind(id, n, n >= 5 ? now + 9e5 : 0).run();
  throw new Bad('NIP atau PIN salah.', 401);
}
async function session(db, emp, admin) {
  const token = rand(), expires = Date.now() + (admin ? 2 : 12) * 36e5;
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires<?').bind(Date.now()),
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').bind(token, emp, admin, expires),
  ]);
  return token;
}
async function auth(req, db, admin) {
  const token = (req.headers.get('authorization') || '').slice(7);
  const s = token && await db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').bind(token, Date.now()).first();
  if (!s || !!s.admin !== admin) throw new Bad('Sesi habis. Masuk lagi.', 401);
  return s;
}

async function api(req, env, path) {
  const db = env.DB;
  let body = {};
  if (req.method === 'POST') {
    const text = await req.text();
    if (text.length > (path === '/api/attend' ? 700000 : 60000)) throw new Bad('Data terlalu besar.', 413);
    try { body = JSON.parse(text || '{}'); } catch { throw new Bad('Format salah.'); }
  }
  const route = req.method + ' ' + path;

  if (route === 'POST /api/login') {
    const nip = code(body.nip);
    const e = await db.prepare('SELECT * FROM employees WHERE nip=? AND active=1').bind(nip).first();
    await guard(db, 'e:' + (e ? e.id : slug(nip)), async () => !!e && await hashPin(String(body.pin), e.salt) === e.pin_hash);
    return json({ token: await session(db, e.id, 0), name: `${e.nip} · ${e.name}` });
  }
  if (route === 'POST /api/admin/login') {
    if (!env.ADMIN_PIN || env.ADMIN_PIN.length < 8) throw new Bad('ADMIN_PIN belum diatur di Cloudflare (minimal 8 karakter).', 503);
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    await guard(db, 'a:' + ip, async () => await hashPin(String(body.pin), 'admin') === await hashPin(env.ADMIN_PIN, 'admin'));
    return json({ token: await session(db, 'admin', 1) });
  }

  if (route === 'GET /api/me') {
    const s = await auth(req, db, false), today = wib().date;
    const { results } = await db.prepare('SELECT date,time,kind,place,late,status FROM attendance WHERE emp=? ORDER BY date DESC, time DESC LIMIT 20').bind(s.emp).all();
    return json({ today, rows: results });
  }
  if (route === 'POST /api/attend') {
    const s = await auth(req, db, false);
    const e = await db.prepare('SELECT * FROM employees WHERE id=? AND active=1').bind(s.emp).first();
    if (!e) throw new Bad('Akun tidak aktif.', 403);
    const cfg = await settings(db);
    const { kind, lat, lng, accuracy, photo } = body, note = String(body.note || '').trim().slice(0, 200);
    const leave = ['Cuti', 'Ijin', 'Geser Jam', 'Sakit'].includes(kind);
    if (!leave && !['Masuk', 'Pulang'].includes(kind)) throw new Bad('Jenis absen salah.');
    const now = wib(), time = now.time;
    let date = now.date;
    if (leave) {
      if (!note) throw new Bad('Isi keterangan dulu.');
      date = String(body.date || now.date);
      const diff = (Date.parse(date) - Date.parse(now.date)) / 864e5;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(diff >= -7 && diff <= 90)) throw new Bad('Tanggal hanya boleh dari 7 hari lalu sampai 90 hari ke depan.');
    } else {
      if (!cfg.lat) throw new Bad('Lokasi kantor belum diatur admin.');
      if (![lat, lng, accuracy].every(Number.isFinite)) throw new Bad('Lokasi tidak terbaca.');
      if (accuracy > 150) throw new Bad('GPS belum akurat. Pindah ke tempat terbuka lalu coba lagi.');
    }
    if (typeof photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) || photo.length > 30000) throw new Bad('Foto tidak valid.');
    const doc = kind === 'Sakit' ? String(body.doc || '') : '';
    if (doc && (doc.length > 600000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(doc))) throw new Bad('Foto surat dokter tidak valid.');
    await guard(db, 'f:' + e.id, async () => faceDistance(vector(body.face), JSON.parse(e.face)) < 0.5)
      .catch(err => { throw err.status === 401 ? new Bad('Wajah tidak cocok.') : err; });
    const distance = leave ? 0 : meters(+cfg.lat, +cfg.lng, lat, lng);
    const place = leave ? '-' : 'GPS';
    const [h, m] = cfg.jam.split(':').map(Number), [a, b] = time.split(':').map(Number);
    const late = kind === 'Masuk' && a * 60 + b > h * 60 + m + +cfg.tol ? 1 : 0;
    const r = await db.prepare(`INSERT INTO attendance (id,emp,name,date,time,kind,note,place,distance,late,photo) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET time=excluded.time,note=excluded.note,place=excluded.place,distance=excluded.distance,late=excluded.late,photo=excluded.photo,status='Menunggu' WHERE status='Ditolak'`)
      .bind(`${date}_${e.id}_${kind}`, e.id, e.name, date, time, kind, note, place, distance, late, photo).run();
    if (!r.meta.changes) throw new Bad(`${leave ? kind : 'Absen ' + kind.toLowerCase()} untuk tanggal ${date} sudah tercatat.`, 409);
    const key = `${date}_${e.id}_${kind}`;
    if (doc) await db.prepare('INSERT OR REPLACE INTO docs (id,data) VALUES (?,?)').bind(key, doc).run();
    else if (kind === 'Sakit') await db.prepare('DELETE FROM docs WHERE id=?').bind(key).run();
    return json({ date, time, late });
  }

  if (path.startsWith('/api/admin/')) {
    await auth(req, db, true);
    if (route === 'GET /api/admin/data') {
      const month = wib().date.slice(0, 7);
      const [rows, emps] = await db.batch([
        db.prepare("SELECT a.*, e.nip, EXISTS(SELECT 1 FROM docs d WHERE d.id=a.id) AS doc FROM attendance a LEFT JOIN employees e ON e.id=a.emp WHERE a.date LIKE ? OR a.status='Menunggu' ORDER BY a.date DESC, a.time DESC LIMIT 3000").bind(month + '%'),
        db.prepare('SELECT id,name,nip FROM employees WHERE active=1 ORDER BY nip'),
      ]);
      return json({ today: wib().date, rows: rows.results, employees: emps.results, settings: await settings(db) });
    }
    if (route === 'POST /api/admin/employee') {
      const name = String(body.name || '').trim().slice(0, 50), nip = code(body.nip), pin = String(body.pin || '');
      if (!/^[A-Z0-9-]{3,20}$/.test(nip)) throw new Bad('Isi kode NIP, contoh NSM01.');
      if (!name) throw new Bad('Isi nama.');
      if (!/^\d{6}$/.test(pin)) throw new Bad('PIN harus 6 angka.');
      const salt = rand();
      const old = await db.prepare('SELECT id FROM employees WHERE nip=?').bind(nip).first(), id = old ? old.id : slug(nip);
      await db.batch([
        db.prepare('INSERT OR REPLACE INTO employees (id,name,pin_hash,salt,face,active,nip) VALUES (?,?,?,?,?,1,?)').bind(id, name, await hashPin(pin, salt), salt, JSON.stringify(vector(body.face)), nip),
        db.prepare('DELETE FROM sessions WHERE emp=? AND admin=0').bind(id),
        db.prepare('DELETE FROM fails WHERE id IN (?,?)').bind('e:' + id, 'f:' + id),
      ]);
      return json({ ok: true });
    }
    if (route === 'POST /api/admin/remove') {
      await db.batch([
        db.prepare("UPDATE employees SET active=0, face='[]', pin_hash='' WHERE id=?").bind(String(body.id)),
        db.prepare('DELETE FROM sessions WHERE emp=? AND admin=0').bind(String(body.id)),
      ]);
      return json({ ok: true });
    }
    if (route === 'POST /api/admin/doc') {
      const d = await db.prepare('SELECT data FROM docs WHERE id=?').bind(String(body.id)).first();
      if (!d) throw new Bad('Surat tidak ditemukan.', 404);
      return json({ data: d.data });
    }
    if (route === 'POST /api/admin/status') {
      if (!['Disetujui', 'Ditolak'].includes(body.status)) throw new Bad('Status salah.');
      await db.prepare('UPDATE attendance SET status=? WHERE id=?').bind(body.status, String(body.id)).run();
      return json({ ok: true });
    }
    if (route === 'POST /api/admin/settings') {
      const { jam, tol, lat, lng } = body;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(jam)) throw new Bad('Jam masuk salah.');
      if (!(+tol >= 0 && +tol <= 120)) throw new Bad('Toleransi 0 sampai 120 menit.');
      const empty = lat === '' && lng === '';
      if (!empty && !(Math.abs(+lat) <= 90 && Math.abs(+lng) <= 180 && lat !== '' && lng !== '')) throw new Bad('Koordinat kantor salah.');
      await db.batch(Object.entries({ jam, tol, lat, lng }).map(([k, v]) => db.prepare('INSERT OR REPLACE INTO settings VALUES (?,?)').bind(k, String(v))));
      return json({ ok: true });
    }
  }
  throw new Bad('Tidak ditemukan.', 404);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await api(req, env, pathname); }
    catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Server bermasalah. Coba lagi.' }, 500);
    }
  },
};
