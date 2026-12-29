'use strict';
// UzbDuo secure prototype backend. Node.js 18+; no npm dependencies.
// Start: BOT_TOKEN=... ADMIN_TELEGRAM_IDS=OWNER_ID[,OWNER_ID2] node server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { BOT_TOKEN, ADMIN_TELEGRAM_IDS = '8675023286', PORT = 3000, DATA_FILE, MINI_APP_URL = '', SUPABASE_URL = '', SUPABASE_SERVICE_ROLE_KEY = '', TELEGRAM_WEBHOOK_SECRET = '', PUBLIC_BASE_URL = '' } = process.env;
if (!BOT_TOKEN || !/^\d+:[A-Za-z0-9_-]{20,}$/.test(BOT_TOKEN)) {
  throw new Error('BOT_TOKEN server muhit o‘zgaruvchisida to‘g‘ri kiritilishi kerak.');
}
const FILE = DATA_FILE || path.join(__dirname, 'data.json');
const OWNERS = [...new Set(ADMIN_TELEGRAM_IDS.split(',').map(s => s.trim()).filter(s => /^\d{5,15}$/.test(s)))];
if (!OWNERS.length) throw new Error('ADMIN_TELEGRAM_IDS ichiga asosiy admin Telegram ID sini kiriting.');
const MAX_BODY = 5 * 1024 * 1024;
const MAX_IMAGE = 3 * 1024 * 1024;
const MAX_FILE = 2 * 1024 * 1024;
const DAY = 86400;

const blank = () => ({ v: 1, orderNo: 0, reqNo: 0, orders: [], requests: [], addresses: [], chats: {}, read: {}, admins: [], banners: [], cargos: [], cards: [], faq: null, users: {}, settings: {}, botUpdates: [], supportMode: {} });
let db = blank();
if (fs.existsSync(FILE)) {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('data.json formati noto‘g‘ri');
    db = { ...blank(), ...saved };
    for (const k of ['orders','requests','addresses','admins','banners','cargos','cards']) if (!Array.isArray(db[k])) throw new Error(`${k} ro‘yxati noto‘g‘ri`);
    if (!db.chats || typeof db.chats !== 'object' || Array.isArray(db.chats)) db.chats = {};
    if (!db.read || typeof db.read !== 'object' || Array.isArray(db.read)) db.read = {};
    if (!Array.isArray(db.botUpdates)) db.botUpdates = [];
    if (!db.supportMode || typeof db.supportMode !== 'object' || Array.isArray(db.supportMode)) db.supportMode = {};
  } catch (e) {
    throw new Error(`Ma’lumotlar faylini o‘qib bo‘lmadi (${FILE}): ${e.message}. Faylni o‘chirmang; avval zaxira nusxa oling.`);
  }
}

function save() { db.v = (Number(db.v) || 0) + 1; }
// Saqlash: Supabase (tavsiya) yoki lokal fayl.
const SB = SUPABASE_URL.replace(/\/+$/, '');
if (!SB !== !SUPABASE_SERVICE_ROLE_KEY) throw new Error('SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY ikkalasi ham kerak.');
async function sb(query, init = {}) {
  const k = SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${SB}/rest/v1/uzbduo_state${query}`, { ...init, signal: AbortSignal.timeout(15000),
    headers: { apikey: k, ...(k.startsWith('eyJ') ? { Authorization: `Bearer ${k}` } : {}), 'Content-Type': 'application/json', ...init.headers } });
  if (!r.ok) throw new Error(`Supabase xatosi ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}
async function persist() {
  if (SB) return void await sb('?on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: 1, data: db, updated_at: new Date().toISOString() }) });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  try { fs.chmodSync(FILE, 0o600); } catch {}
}
let queue = Promise.resolve();
function transaction(fn) {
  const run = queue.then(async () => {
    const snapshot = JSON.stringify(db);
    try { const result = fn(); if (JSON.stringify(db) !== snapshot) await persist(); return result; }
    catch (e) { db = JSON.parse(snapshot); throw e; }
  });
  queue = run.catch(() => {});
  return run;
}
function remember(id, from = {}) {
  const next = { first: str(from.first_name, 60), last: str(from.last_name, 60), username: str(from.username, 40) };
  if (JSON.stringify(db.users[id]) !== JSON.stringify(next)) { db.users[id] = next; save(); }
}
const about = () => ({ title: db.settings.aboutTitle || 'UzbDuo', text: db.settings.aboutText || 'Xitoydan mahsulot topish va buyurtma qilishga yordam beruvchi xizmat.' });
const greeting = () => db.settings.greeting || 'Assalomu alaykum! 👋\n\nUzbDuo’ga xush kelibsiz! Xitoydan kerakli mahsulotlarni topish va buyurtma qilishda yordam beramiz.';
const admins = () => [...new Set([...OWNERS, ...db.admins.map(String).filter(x => /^\d{5,15}$/.test(x))])];
const fail = (message, code = 400) => { throw Object.assign(new Error(message), { code }); };
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const number = (v, label = 'son') => {
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 0) fail(`Noto‘g‘ri ${label}.`);
  return n;
};
const image = v => typeof v === 'string' && v.length <= MAX_IMAGE * 1.4 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(v) ? v : '';
const fileData = f => {
  if (!f || typeof f !== 'object' || typeof f.data !== 'string' || f.data.length > MAX_FILE * 1.4) return undefined;
  if (!/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/]+=*$/.test(f.data)) return undefined;
  return { name: str(f.name, 100), image: /^data:image\//.test(f.data), data: f.data };
};
const productUrl = value => {
  let u;
  try { u = new URL(String(value || '')); } catch { return fail('Pinduoduo havolasini kiriting.'); }
  if (u.protocol !== 'https:' || !/(^|\.)(pinduoduo\.com|yangkeduo\.com)$/.test(u.hostname)) fail('Faqat Pinduoduo havolasi qabul qilinadi.');
  return u.href;
};
const safeList = (list, fields, max = 100) => {
  if (!Array.isArray(list)) fail('Ro‘yxat formati noto‘g‘ri.');
  return list.slice(0, max).map(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) fail('Ro‘yxat elementi noto‘g‘ri.');
    const out = {};
    for (const k of fields) out[k] = k === 'image' ? image(item[k]) : str(item[k], k === 'text' || k === 'a' ? 2000 : 500);
    return out;
  });
};
// Telefon: + ixtiyoriy, 7–15 raqam (bo‘shliq, qavs, chiziqcha olib tashlanadi). Frontend va serverda bir xil.
const cleanPhone = v => String(v ?? '').replace(/[\s()-]/g, '');
const validPhone = v => {
  if (!/^\+?[1-9]\d{6,14}$/.test(v)) return false;
  const n = v.replace('+', '');
  if (v[0] !== '+' && n.length === 9) return true; // kodsiz mahalliy raqam
  if (n.startsWith('998')) return n.length === 12; // O‘zbekiston
  if (n.startsWith('86')) return /^86\d{10,11}$/.test(n); // Xitoy
  return true;
};
const norm = v => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const cargoFor = a => a && db.cargos.find(c => ['zip','address'].some(k => norm(a[k]) && norm(c[k]) === norm(a[k])));
const dead = o => !!o.cancelled || (!o.paid && !o.claimed && !!o.payUntil && Date.now() > o.payUntil);

function auth(initData) {
  if (typeof initData !== 'string' || initData.length < 20 || initData.length > 10000) fail('Telegram orqali ilovani qayta oching.', 401);
  const p = new URLSearchParams(initData);
  const hash = p.get('hash') || '';
  const authDate = Number(p.get('auth_date'));
  const rawUser = p.get('user');
  if (!/^[a-f0-9]{64}$/i.test(hash) || !Number.isSafeInteger(authDate) || !rawUser) fail('Telegram tasdiqlashi noto‘g‘ri. Ilovani qayta oching.', 401);
  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 60 || now - authDate > DAY) fail('Telegram sessiyasi eskirgan. Ilovani qayta oching.', 401);
  p.delete('hash');
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const expected = crypto.createHmac('sha256', secret).update(check).digest();
  const actual = Buffer.from(hash, 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) fail('Telegram imzosi tasdiqlanmadi.', 401);
  let user;
  try { user = JSON.parse(rawUser); } catch { fail('Telegram foydalanuvchi ma’lumoti noto‘g‘ri.', 401); }
  if (!user || !/^\d{1,20}$/.test(String(user.id || ''))) fail('Telegram foydalanuvchi ID si topilmadi.', 401);
  return user;
}

async function notify(ids, message) {
  const unique = [...new Set(ids.map(String).filter(x => /^\d{1,20}$/.test(x)))];
  if (!unique.length) return true;
  const results = await Promise.all(unique.map(async id => {
    try {
      const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: id, text: message, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(7000)
      });
      if (!r.ok) return false;
      const data = await r.json();
      return data?.ok === true;
    } catch { return false; }
  }));
  return results.every(Boolean);
}

async function sendBot(chatId, text, reply_markup) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({chat_id:chatId, text:String(text).slice(0,4000), disable_web_page_preview:true, ...(reply_markup ? {reply_markup} : {})}),
      signal:AbortSignal.timeout(7000)
    });
    const data = await r.json(); return data?.ok === true;
  } catch { return false; }
}
const botMenu = () => { return ({ keyboard:[
  [{text:'🛍 Mahsulot topish'},{text:'📦 Buyurtmalarim'}],
  [{text:'❓ FAQ'},{text:'🏢 Biz haqimizda'}],
  [{text:'💬 Support'},{text:'📱 Mini App’ni ochish'}]
], resize_keyboard:true, is_persistent:true}); };
const isProductUrl = value => { try { const u=new URL(value); return u.protocol==='https:' && /(^|\.)(pinduoduo\.com|yangkeduo\.com)$/.test(u.hostname); } catch { return false; } };
function miniAppUrl(product='') {
  if (!/^https:\/\//i.test(MINI_APP_URL)) return '';
  try { const u=new URL(MINI_APP_URL); if (product) u.searchParams.set('product', product); return u.href; } catch { return ''; }
}
function handleBotUpdate(update, out) {
  const botSend = (...a) => out.push(() => sendBot(...a));
  const send = (...a) => out.push(() => notify(...a));
  if (!update || !Number.isSafeInteger(update.update_id)) return;
  if (db.botUpdates.includes(update.update_id)) return;
  db.botUpdates.push(update.update_id); if (db.botUpdates.length>1000) db.botUpdates=db.botUpdates.slice(-1000);
  const m=update.message;
  if (!m || !m.chat || m.chat.type!=='private' || !m.from) { save(); return; }
  const id=String(m.from.id), text=String(m.text || '').trim();
  if (!/^\d{1,20}$/.test(id)) { save(); return; }
  const menu=botMenu();
  remember(id, m.from);
  if (/^(\/(start|orders|faq|about)|📦|❓|🏢|🛍|📱)/u.test(text)) db.supportMode[id]=false;
  // Admin mijoz xabariga Telegram’ning "Reply" funksiyasi bilan javob beradi.
  const replyTo = admins().includes(id) && m.reply_to_message?.from?.is_bot && String(m.reply_to_message.text || '').match(/Telegram ID: (\d{5,20})/)?.[1];
  const command = admins().includes(id) && text.match(/^\/reply\s+(\d{5,20})\s+([\s\S]+)/i);
  if (replyTo || command) {
    const target = command ? command[1] : replyTo, msg = str(command ? command[2] : text, 1000);
    if (!msg) return void botSend(id, 'Faqat matnli javob yuboring.', menu);
    if (!db.users[target] && !db.chats[target]) return void botSend(id, 'Mijoz topilmadi.', menu);
    (db.chats[target] ||= []).push({ from:'admin', text:msg, ref:'', at:Date.now() });
    db.read['admin' + target] = Date.now(); save();
    botSend(target, '💬 UzbDuo support javobi:\n' + msg); botSend(id, 'Javob mijozga yuborildi.', menu); return;
  }
  if (/^\/start(?:\s|$)/i.test(text)) {
    db.supportMode[id]=false; save();
    botSend(id, greeting() + '\n\nQuyidagi menyudan kerakli bo‘limni tanlang.', menu); return;
  }
  if (/^\/reply\s+/i.test(text) && OWNERS.includes(id)) {
    const match=text.match(/^\/reply\s+(\d{5,20})\s+([\s\S]+)/i);
    if (!match) { botSend(id,'Format: /reply TELEGRAM_ID xabar matni',menu); return; }
    const target=match[1], msg=match[2].trim();
    if (!msg) { botSend(id,'Xabar matni bo‘sh.',menu); return; }
    (db.chats[target] ||= []).push({from:'admin',text:msg,file:undefined,ref:'',at:Date.now()});
    if (db.chats[target].length>500) db.chats[target]=db.chats[target].slice(-500);
    save(); botSend(target,'💬 UzbDuo support javobi:\n'+msg); botSend(id,'Javob mijozga yuborildi.',menu); return;
  }
  if (/^📦?\s*Buyurtmalarim$/i.test(text) || /^\/orders$/i.test(text)) {
    const mine=db.orders.filter(o=>o.user===id).slice(0,10);
    const out=mine.length ? mine.map(o=>`№ ${o.id} — ${o.name}\nHolati: ${['Buyurtma qabul qilindi','Narx tasdiqlandi','Xarid qilindi','Xitoy kuryeriga berildi'][o.status] || 'Kutilmoqda'}\nTo‘lov: ${o.paid?'To‘langan':o.claimed?'Tekshirilmoqda':'Kutilmoqda'}`).join('\n\n') : 'Hozircha buyurtmalaringiz yo‘q.';
    const reqs=db.requests.filter(q=>q.user===id && q.state!=='ordered').slice(0,10).map(q=>`So‘rov № ${q.num}: ${{search:'Topilmoqda',found:'Topildi, savatchada',rejected:'Rad etildi'}[q.state]}`).join('\n');
    botSend(id,'📦 Buyurtmalarim\n\n'+out+(reqs?'\n\n'+reqs:''),menu); return;
  }
  if (/^❓?\s*FAQ$/i.test(text) || /^\/faq$/i.test(text)) {
    const faqs=db.faq || [{q:'Qanday buyurtma beraman?',a:'Pinduoduo havolasini yuboring. Mahsulot topilgach savatchangizga qo‘shiladi.'},{q:'Qanday to‘layman?',a:'Narx tasdiqlangach, buyurtma sahifasidagi ko‘rsatma bo‘yicha to‘laysiz.'},{q:'Buyurtmani qayerdan ko‘raman?',a:'Buyurtmalarim bo‘limidan.'}];
    botSend(id,'❓ FAQ\n\n'+faqs.map((x,i)=>`${i+1}. ${x.q}\n${x.a}`).join('\n\n'),menu); return;
  }
  if (/^🏢?\s*Biz haqimizda$/i.test(text) || /^\/about$/i.test(text)) {
    botSend(id,`🏢 ${about().title}\n\n${about().text}`,menu); return;
  }
  if (/^💬?\s*Support$/i.test(text) || /^\/support$/i.test(text)) {
    db.supportMode[id]=true; save(); botSend(id,'💬 Supportga xabaringizni yozing. Xabaringiz UzbDuo adminlariga yuboriladi. Chiqish uchun menyudagi boshqa bo‘limni tanlang.',menu); return;
  }
  if (/^🛍?\s*Mahsulot topish$/i.test(text) || /^📱?\s*Mini App(’ni ochish)?$/iu.test(text)) {
    const url=miniAppUrl();
    botSend(id, url ? 'Mini App’ni ochish uchun quyidagi tugmani bosing.' : 'Mini App manzili serverda hali sozlanmagan. Keyinroq urinib ko‘ring.', url ? {inline_keyboard:[[{text:'📱 UzbDuo Mini App’ni ochish',web_app:{url}}]]} : menu); return;
  }
  const found=text.match(/https:\/\/[^\s]+/i)?.[0]?.replace(/[),.]+$/,'');
  if (found && isProductUrl(found)) {
    db.supportMode[id]=false; save(); const url=miniAppUrl(found);
    botSend(id, url ? '✅ Pinduoduo havolasi qabul qilindi. Buyurtmani davom ettirish uchun Mini App tugmasini bosing. Mahsulot ma’lumotlari API ulanmaguncha avtomatik olinmaydi.' : 'Havola qabul qilindi, ammo Mini App manzili hali sozlanmagan.', url ? {inline_keyboard:[[{text:'🛍 Mini App’da davom etish',web_app:{url}}]]} : menu); return;
  }
  if (db.supportMode[id] && text) {
    (db.chats[id] ||= []).push({from:'customer',text,file:undefined,ref:'',at:Date.now()});
    if (db.chats[id].length>500) db.chats[id]=db.chats[id].slice(-500);
    save(); send(admins(),`💬 Bot support xabari\nMijoz Telegram ID: ${id}\n${text.slice(0,1000)}\n\n↩️ Javob berish uchun shu xabarga Reply qiling.`);
    botSend(id,'Xabaringiz adminlarga yuborildi. Javob bot va Mini App support chatida ko‘rinadi.',menu); return;
  }
  if (db.supportMode[id]) return void botSend(id,'Botda hozircha faqat matn qabul qilinadi. Rasm yoki faylni Mini App support chatidan yuboring.',menu);
  botSend(id,'Kerakli bo‘limni menyudan tanlang yoki Pinduoduo mahsulot havolasini yuboring.',menu);
}

const actions = {
  session() {},
  request(p, u) {
    const q = {
      ...Object.fromEntries(['size','note','name','color'].map(k => [k, str(p[k], k === 'note' ? 500 : 120)])),
      url: productUrl(p.url), qty: Math.min(999, Math.max(1, number(p.qty, 'miqdor'))),
      image: image(p.image), id: 'R' + crypto.randomUUID(), num: ++db.reqNo, user: u.id, state: 'search'
    };
    db.requests.unshift(q); u.tell(admins(), `Yangi so‘rov № ${q.num}`);
  },
  resolve(p, u) {
    const q = db.requests.find(x => x.id === p.id && (u.admin || x.user === u.id)) || fail('So‘rov topilmadi.', 404);
    if (!u.admin) {
      if (q.state !== 'found') fail('Ruxsat yo‘q.', 403);
      q.qty = Math.min(999, Math.max(1, number(p.qty, 'miqdor')));
      return;
    }
    if (q.state !== 'search') fail('Bu so‘rov allaqachon ko‘rib chiqilgan.');
    if (p.state === 'rejected') q.state = 'rejected';
    else {
      const name = str(p.name, 180);
      const price = number(p.price, 'narx');
      if (!name || price < 1) fail('Mahsulot nomi va narxini to‘g‘ri kiriting.');
      q.state = 'found'; q.found = productUrl(p.found); q.name = name;
      q.info = str(p.info, 2000); q.image = image(p.image) || q.image;
      q.price = price; q.ship = number(p.ship, 'yetkazish narxi');
    }
    u.tell([q.user], `So‘rov № ${q.num}: ${q.state === 'found' ? 'mahsulot topildi, savatchangizda' : 'mahsulot topilmadi'}`);
  },
  unrequest(p, u) { db.requests = db.requests.filter(q => !(q.id === p.id && q.user === u.id && q.state === 'found')); },
  address(p, u) {
    const hadAddress = db.addresses.some(a => a.id === u.id);
    let next = null;
    if (p.data) {
      const d = p.data;
      next = { id: u.id, first: str(d.first, 60), last: str(d.last, 60), address: str(d.address, 300), phone: cleanPhone(str(d.phone, 40)), zip: str(d.zip, 20) };
      if (!next.first || !next.address || !validPhone(next.phone) || !next.zip) fail('Ism, manzil, telefon va pochta indeksini to‘liq kiriting.');
    }
    db.addresses = db.addresses.filter(a => a.id !== u.id);
    if (next) {
      db.addresses.push(next);
      u.tell(admins(), `📍 Mijoz yetkazib berish manzilini ${hadAddress ? 'yangiladi' : 'qo‘shdi'}.\nTelegram ID: ${u.id}\nManzil: ${next.address}\nTelefon: ${next.phone}\nPochta indeksi: ${next.zip}`);
    }
  },
  create(p, u) {
    const requestId = str(p.requestId, 100);
    if (!/^[\w-]{8,100}$/.test(requestId)) fail('Buyurtma so‘rovi identifikatori noto‘g‘ri.');
    const old = db.orders.find(o => o.user === u.id && o.requestId === requestId);
    if (old) return old.id;
    if (p.payment !== 'card') fail('Hozircha faqat bank kartasi orqali to‘lov tanlanadi.');
    const a = db.addresses.find(x => x.id === u.id) || fail('Avval yetkazib berish manzilini kiriting.');
    const cargo = cargoFor(a) || fail('Manzil uchun cargo admin tomonidan hali tasdiqlanmagan.');
    if (!Array.isArray(p.items) || !p.items.length || p.items.length > 30) fail('Savatcha bo‘sh yoki noto‘g‘ri.');
    const ids = p.items.map(x => str(x?.rid, 100));
    if (new Set(ids).size !== ids.length) fail('Savatchada takroriy mahsulot bor.');
    const qs = ids.map(id => db.requests.find(q => q.id === id && q.user === u.id && q.state === 'found')).filter(Boolean);
    if (qs.length !== ids.length) fail('Savatchadagi mahsulotlardan biri topilmadi. Sahifani yangilang.');
    const items = qs.map(q => ({ rid:q.id, name:q.name, image:q.image, url:q.found, color:q.color, size:q.size, note:q.note, qty:q.qty, price:q.price, ship:q.ship }));
    const id = 'UD' + String(++db.orderNo).padStart(6, '0');
    const now = Date.now();
    db.orders.unshift({ id, user:u.id, requestId, items, name:items[0].name + (items.length > 1 ? ` +${items.length - 1}` : ''), url:items[0].url, image:items[0].image,
      phone:a.phone, address:a, cargo:cargo.company, cost:items.reduce((n,q) => n + q.price * q.qty, 0), ship:items.reduce((n,q) => n + q.ship, 0),
      status:1, payUntil:now + DAY * 1000, history:[[0,now],[1,now]] });
    qs.forEach(q => { q.state = 'ordered'; });
    u.tell(admins(), `🛍 Yangi buyurtma: № ${id}\nTelegram ID: ${u.id}\nMahsulotlar: ${items.length} ta\nMahsulot jami: ${items.reduce((n,q) => n + q.price * q.qty, 0).toLocaleString('ru-RU')} so‘m\nCargo: ${cargo.company}`);
    u.tell([u.id], `✅ Buyurtmangiz qabul qilindi!\nRaqami: № ${id}\nBuyurtma holatini Mini App’dagi “Buyurtmalarim” bo‘limidan kuzatishingiz mumkin.`);
    return id;
  },
  update(p, u) {
    const o = db.orders.find(x => x.id === p.id && (u.admin || x.user === u.id)) || fail('Buyurtma topilmadi.', 404);
    if (dead(o)) fail('Buyurtma bekor qilingan.');
    if (!u.admin) {
      if (o.paid) fail('Buyurtma allaqachon to‘langan.');
      if (p.cancelled === true) {
        if (o.claimed) fail('Chek tekshirilmoqda.');
        o.cancelled = true; u.tell(admins(), `№ ${o.id} bekor qilindi`);
      } else {
        const receipt = image(p.receipt);
        if (!receipt) fail('Chek rasmini yuklang.');
        o.receipt = receipt; o.claimed = true; u.tell(admins(), `Yangi chek: № ${o.id}`);
      }
      return;
    }
    if (p.paid === true) { o.paid = true; u.tell([o.user], `№ ${o.id}: to‘lov qabul qilindi`); }
    if (p.claimed === false && !o.paid) { Object.assign(o, { claimed:false, receipt:'', payUntil:Date.now() + DAY * 1000 }); u.tell([o.user], `№ ${o.id}: chek qabul qilinmadi, qayta yuklang`); }
    if (p.cost !== undefined && o.status < 2) { const n = number(p.cost, 'narx'); if (n < 1) fail('Mahsulot narxi 0 dan katta bo‘lishi kerak.'); o.cost = n; }
    if (p.ship !== undefined && o.status < 2) o.ship = number(p.ship, 'yetkazish narxi');
    if (p.name !== undefined) o.name = str(p.name, 180);
    if (p.image !== undefined && image(p.image)) o.image = image(p.image);
    if (p.track !== undefined) o.track = str(p.track, 60);
    if (p.status !== undefined && p.status !== o.status) {
      if (!Number.isInteger(p.status) || p.status !== o.status + 1 || p.status > 3 || !o.paid) fail('Keyingi holatga o‘tishdan oldin to‘lovni tasdiqlang.');
      if (p.status === 3 && !o.track) fail('Avval trek raqamni kiriting.');
      o.status = p.status; o.history.push([o.status, Date.now()]);
      u.tell([o.user], `№ ${o.id}: ${['','','Xarid qilindi','Xitoy kuryeriga berildi'][o.status]}${o.status === 3 ? '\nTrek: ' + o.track : ''}`);
    }
  },
  chat(p, u) {
    const id = u.admin ? str(p.id, 30) : u.id;
    const message = str(p.text, 1000);
    const file = fileData(p.file);
    if (!/^\d{1,20}$/.test(id) || (!message && !file)) fail('Xabar bo‘sh yoki noto‘g‘ri.');
    if (u.admin && !db.users[id] && !db.chats[id] && !db.requests.some(q => q.user === id) && !db.addresses.some(a => a.id === id) && !db.orders.some(o => o.user === id)) fail('Mijoz topilmadi.', 404);
    (db.chats[id] ||= []).push({ from:u.admin ? 'admin' : 'customer', text:message, file, ref:str(p.ref, 60), at:Date.now() });
    if (db.chats[id].length > 500) db.chats[id] = db.chats[id].slice(-500);
    const preview = message ? message.slice(0, 180) : 'Fayl yuborildi';
    u.tell(u.admin ? [id] : admins(), u.admin
      ? `💬 UzbDuo support javob berdi.\n${preview}`
      : `💬 Supportga yangi xabar.\nMijoz Telegram ID: ${u.id}\n${preview}`);
  },
  read(p, u) {
    const id = u.admin ? str(p.id, 30) : u.id;
    if (u.admin && !/^\d{1,20}$/.test(id)) fail('Mijoz ID noto‘g‘ri.');
    db.read[(u.admin ? 'admin' : 'customer') + id] = Date.now();
  },
  cargos(p, u) { if (!u.admin) fail('Ruxsat yo‘q.', 403); db.cargos = safeList(p.list, ['company','address','phone','zip']); },
  cards(p, u) { if (!u.admin) fail('Ruxsat yo‘q.', 403); db.cards = safeList(p.list, ['number','holder']); },
  faq(p, u) { if (!u.admin) fail('Ruxsat yo‘q.', 403); db.faq = safeList(p.list, ['q','a']); },
  banners(p, u) { if (!u.admin) fail('Ruxsat yo‘q.', 403); db.banners = safeList(p.list, ['title','text','image']); },
  settings(p, u) {
    if (!u.admin) fail('Ruxsat yo‘q.', 403);
    db.settings = { aboutTitle: str(p.aboutTitle, 80), aboutText: str(p.aboutText, 2000), greeting: str(p.greeting, 1000) };
  },
  admins(p, u) {
    if (!OWNERS.includes(u.id)) fail('Faqat asosiy admin qo‘sha oladi.', 403);
    if (!Array.isArray(p.list)) fail('Adminlar ro‘yxati noto‘g‘ri.');
    db.admins = [...new Set(p.list.map(String).filter(x => /^\d{5,15}$/.test(x) && !OWNERS.includes(x)))].slice(0, 50);
  }
};

function view(u) {
  const mine = id => u.admin || id === u.id;
  const a = db.addresses.find(x => x.id === u.id);
  return {
    role: u.admin ? 'admin' : 'customer', v: `${db.v}:${u.id}`,
    orders: db.orders.filter(o => mine(o.user)),
    shop: {
      me:u.id, requests:db.requests.filter(q => mine(q.user)), addresses:db.addresses.filter(x => mine(x.id)),
      chats:Object.fromEntries(Object.entries(db.chats).filter(([id]) => mine(id))),
      read:u.admin ? db.read : Object.fromEntries(['admin','customer'].map(r => [r + u.id, db.read[r + u.id]])),
      admins:u.admin ? admins() : [], cargos:u.admin ? db.cargos : [cargoFor(a)].filter(Boolean),
      users:u.admin ? db.users : {}, settings:db.settings, cards:db.cards, faq:db.faq, banners:db.banners
    }
  };
}

// Har bir tasdiqlangan foydalanuvchi uchun limit.
const buckets = new Map();
function rateLimit(key) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now - b.start > 60_000) b = { start:now, count:0 };
  b.count++; buckets.set(key, b);
  if (b.count > 120) fail('Juda ko‘p so‘rov yuborildi. Bir ozdan keyin urinib ko‘ring.', 429);
  if (buckets.size > 5000) for (const [k,v] of buckets) if (now - v.start > 120_000) buckets.delete(k);
}

const server = http.createServer((req, res) => {
  const path_ = req.url.split('?')[0];
  const reply = (code, body, type = 'application/json') => {
    res.writeHead(code, {
      'Content-Type': type + '; charset=utf-8', 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"frame-ancestors 'self' https://web.telegram.org", 'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
    });
    res.end(body);
  };
  if (req.method === 'GET' && path_ === '/health') return reply(200, JSON.stringify({ok:true, service:'uzbduo', storage:SB ? 'supabase' : 'file'}));
  if ((req.method === 'GET' && (path_ === '/' || path_ === '/index.html')) ) {
    const f = ['index.html','uzbduo.html'].map(n => path.join(__dirname, n)).find(fs.existsSync);
    return f ? reply(200, fs.readFileSync(f), 'text/html') : reply(404, 'index.html topilmadi', 'text/plain');
  }
  const isWebhook = req.method === 'POST' && req.url === '/telegram-webhook';
  if (isWebhook) {
    if (!TELEGRAM_WEBHOOK_SECRET) return reply(503, '{"error":"Webhook secret sozlanmagan"}');
    const supplied=String(req.headers['x-telegram-bot-api-secret-token'] || '');
    const a=Buffer.from(supplied), b=Buffer.from(TELEGRAM_WEBHOOK_SECRET);
    if (a.length!==b.length || !crypto.timingSafeEqual(a,b)) return reply(401, '{"error":"Unauthorized"}');
  } else if (req.method !== 'POST' || req.url !== '/api') return reply(404, '{}');
  const chunks = []; let size = 0; let tooLarge = false;
  req.on('data', chunk => {
    if (tooLarge) return;
    size += chunk.length;
    if (size > MAX_BODY) { tooLarge = true; chunks.length = 0; }
    else chunks.push(chunk);
  });
  req.on('end', async () => {
    if (tooLarge) return reply(413, JSON.stringify({error:'So‘rov hajmi juda katta.'}));
    if (res.writableEnded) return;
    try {
      if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) fail('JSON format talab qilinadi.', 415);
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail('JSON so‘rovi noto‘g‘ri.'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) fail('So‘rov formati noto‘g‘ri.');
      if (isWebhook) {
        const out = [];
        await transaction(() => handleBotUpdate(body, out));
        for (const job of out) await job();
        return reply(200, '{"ok":true}');
      }
      const { action, payload = {}, initData } = body;
      if (typeof action !== 'string' || !Object.hasOwn(actions, action)) fail('Noma’lum amal.');
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('Ma’lumot formati noto‘g‘ri.');
      const user = auth(initData), id = String(user.id), notes = [];
      rateLimit(id);
      const u = { id, admin:admins().includes(id), tell:(ids, message) => notes.push([ids, message]) };
      const result = await transaction(() => { remember(id, user); const r = actions[action](payload, u); if (action !== 'session') save(); return r; });
      const notified = await Promise.all(notes.map(([ids, message]) => notify(ids, message)));
      reply(200, JSON.stringify({ ...view(u), ...(result !== undefined ? {id:result} : {}), notified:notified.every(Boolean) }));
    } catch (e) {
      const status = Number.isInteger(e.code) ? e.code : 500;
      if (status === 500) console.error('UzbDuo server error:', e.message);
      if (!res.writableEnded) reply(status, JSON.stringify({ error:status === 500 ? 'Server xatosi.' : e.message }));
    }
  });
});
async function tg(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body), signal:AbortSignal.timeout(10000) });
  const j = await r.json(); console.log(`${method}: ${j.ok ? 'OK' : j.description}`);
}
async function load() {
  if (!SB) return console.warn('DIQQAT: Supabase sozlanmagan, lokal fayl ishlatilmoqda (Render bepul tarifida o‘chib ketadi).');
  const rows = await (await sb('?id=eq.1&select=data')).json();
  if (rows[0]) db = { ...blank(), ...rows[0].data };
  else await persist(); // birinchi ishga tushish: mavjud data.json ko‘chiriladi
}
load().then(() => server.listen(Number(PORT) || 3000, '0.0.0.0', async () => {
  console.log(`UzbDuo server ${Number(PORT) || 3000} portda ishga tushdi.`);
  if (PUBLIC_BASE_URL) {
    if (!/^https:\/\//i.test(PUBLIC_BASE_URL) || !/^[A-Za-z0-9_-]{1,256}$/.test(TELEGRAM_WEBHOOK_SECRET)) {
      console.error('Webhook sozlanmadi: PUBLIC_BASE_URL HTTPS bo‘lishi va TELEGRAM_WEBHOOK_SECRET faqat harf/raqam/_/- dan iborat bo‘lishi kerak.'); return;
    }
    try {
      await tg('setWebhook', { url:PUBLIC_BASE_URL.replace(/\/$/,'')+'/telegram-webhook', secret_token:TELEGRAM_WEBHOOK_SECRET, allowed_updates:['message'] });
      await tg('setMyCommands', { commands:[['start','Bosh menyu'],['orders','Buyurtmalarim'],['faq','FAQ'],['about','Biz haqimizda'],['support','Support']].map(([command,description])=>({command,description})) });
      if (miniAppUrl()) await tg('setChatMenuButton', { menu_button:{ type:'web_app', text:'UzbDuo', web_app:{ url:miniAppUrl() } } });
    } catch (e) { console.error('Telegram sozlanmadi:', e.message); }
  }
})).catch(e => { console.error('Ishga tushmadi:', e.message); process.exit(1); });
