/* The phone app's stand-in for the server (server/server.js).
   Inside the Android app the website's files are part of the app and there is no server to call,
   so the same requests are answered here and kept in the app's own storage. Nothing leaves the phone.
   The rules, answers and error codes follow server/server.js: change both together.
   Left out on purpose: the admin panel (it stays on the website) and emailed links. */

/* The address the Android app shows its packed files under (android/.../SiteFiles.java). */
const ON_DEVICE = location.hostname === 'appassets.androidplatform.net';
if (ON_DEVICE) document.documentElement.classList.add('in-app'); /* css/style.css has a few rules for the app only */
/* The website's address, for links shared from the app. Change it when the site gets its own address. */
const SHARE_BASE = ON_DEVICE ? 'https://nexflix-yla9.onrender.com/' : location.origin + location.pathname;

const DEVICE_KEY = 'nexflix.device.v1';
const DEVICE_SESSION = 'nexflix.device.session';
/* One code that works once for each account, so the voucher screens can be tried without a reseller. */
const DEVICE_TEST_VOUCHER = 'NXF-DEMO-FREE-2026';
const DEVICE_HASH_ROUNDS = 150000;

function deviceLoad() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(DEVICE_KEY)); } catch (e) { /* starts empty */ }
  return Object.assign({
    users: [], subs: {}, payments: [], progress: {}, lists: {}, likes: {}, hits: {}, voucherFails: {}, vouchersUsed: {}, resets: [], nextPayment: 1,
    settings: { overrides: {}, custom_titles: [], share_links: [], banner: DEFAULT_BANNER.slice(), row_order: DEFAULT_ROWS.slice() },
  }, saved && typeof saved === 'object' ? saved : {});
}

class DeviceError extends Error { constructor(status, code, msg) { super(msg || code); this.status = status; this.code = code; } }
const deviceFail = (status, code, msg) => { throw new DeviceError(status, code, msg); };
const deviceStr = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const deviceHex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const deviceRandom = n => deviceHex(crypto.getRandomValues(new Uint8Array(n)));
function deviceUuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const h = deviceRandom(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`;
}

/* Passwords are never kept as typed, only as a slow one-way hash. */
async function devicePbkdf(password, saltHex, rounds) {
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return deviceHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256));
}
async function deviceHashPassword(password) {
  const salt = deviceRandom(16);
  return `pbkdf2$${DEVICE_HASH_ROUNDS}$${salt}$${await devicePbkdf(password, salt, DEVICE_HASH_ROUNDS)}`;
}
async function deviceCheckPassword(password, stored) {
  const [kind, rounds, salt, want] = String(stored).split('$');
  if (kind !== 'pbkdf2' || !/^[0-9a-f]{32}$/.test(salt || '')) return false;
  const got = await devicePbkdf(password, salt, Number(rounds));
  let diff = got.length ^ want.length;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i % want.length);
  return diff === 0;
}

/* Too many tries in a short time are refused for a while. */
function deviceLimit(d, key, max, windowMs) {
  const now = Date.now();
  const hits = (d.hits[key] || []).filter(at => at > now - windowMs);
  d.hits[key] = hits;
  if (hits.length >= max) deviceFail(429, 'too_many', 'Too many tries. Wait a few minutes.');
  hits.push(now);
}

/* "Keep me signed in" lasts 30 days. Without it, closing the app signs out. */
function deviceSession() {
  for (const box of [sessionStorage, localStorage]) {
    try { const s = JSON.parse(box.getItem(DEVICE_SESSION)); if (s && s.expires > Date.now()) return s; } catch (e) { /* not signed in */ }
  }
  return null;
}
function deviceSignOut() { sessionStorage.removeItem(DEVICE_SESSION); localStorage.removeItem(DEVICE_SESSION); }
function deviceSignIn(uid, remember = true) {
  deviceSignOut();
  (remember ? localStorage : sessionStorage).setItem(DEVICE_SESSION, JSON.stringify({ uid, expires: Date.now() + (remember ? 30 : 1) * DAY }));
}

const devicePrice = u => { const c = deviceCountry(u.country) ? COUNTRIES[u.country] : COUNTRIES.LK; return { currency: c.currency, amount: c.amount }; };
function deviceSub(d, uid) {
  if (!d.subs[uid]) d.subs[uid] = { status: 'none', trial_used: false, method: null, started_at: null, period_end: null, cancel_reason: null };
  return d.subs[uid];
}
function devicePay(d, u, method, amount, status, ref) {
  d.payments.push({ id: d.nextPayment++, user_id: u.id, created_at: Date.now(), method, amount, currency: devicePrice(u).currency, status, ref: ref || 'DEMO-' + deviceRandom(4).toUpperCase() });
}
function deviceAccount(d, u) {
  return {
    user: { id: u.id, name: u.name, email: u.email, role: u.role, country: u.country, since: u.created_at },
    sub: Object.assign({}, deviceSub(d, u.id)),
    payments: d.payments.filter(p => p.user_id === u.id).sort((a, b) => b.created_at - a.created_at || b.id - a.id).slice(0, 50)
      .map(p => ({ created_at: p.created_at, method: p.method, amount: p.amount, currency: p.currency, status: p.status, ref: p.ref })),
    progress: Object.values(d.progress[u.id] || {}),
    list: Object.entries(d.lists[u.id] || {}).map(([title_id, added_at]) => ({ title_id, added_at })),
    likes: Object.entries(d.likes[u.id] || {}).map(([title_id, liked_at]) => ({ title_id, liked_at })),
  };
}
/* A new password must be 8 characters or more, and not one of the first guesses anyone would try. (The same list is in server/server.js.) */
const DEVICE_EASY_PASSWORDS = ['password', 'password1', 'password12', 'password123', 'passw0rd', '12345678', '123456789', '1234567890', '87654321', '11223344', 'qwertyui', 'qwertyuiop', 'qwerty123', 'abcdefgh', 'abcd1234', '1q2w3e4r', 'iloveyou', 'letmein1', 'welcome1', 'nexflix1', 'nexflix123', 'srilanka', 'srilanka1'];
function deviceCheckNewPassword(pw) {
  if (pw.length < 8 || pw.length > 200) deviceFail(400, 'weak_password', 'Use at least 8 characters.');
  const plain = pw.toLowerCase().replace(/\s+/g, '');
  if (!plain || /^(.)\1*$/.test(plain) || DEVICE_EASY_PASSWORDS.includes(plain)) deviceFail(400, 'easy_password', 'That password is too easy to guess.');
}
const deviceCountry = c => typeof c === 'string' && Object.prototype.hasOwnProperty.call(COUNTRIES, c);

/* The same addresses as the server's, without "/api/". `auth` needs a signed-in member. */
const DEVICE_ROUTES = {
  'GET session': { fn: ({ d, user }) => (user ? deviceAccount(d, user) : { user: null }) },

  'POST signup': { fn: async ({ d, body }) => {
    deviceLimit(d, 'signup', 20, 60 * 60000);
    const email = deviceStr(body.email).toLowerCase(), name = deviceStr(body.name, 80), password = typeof body.password === 'string' ? body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) deviceFail(400, 'bad_email', 'Please enter a real email address.');
    if (!name) deviceFail(400, 'bad_name', 'Please enter your name.');
    deviceCheckNewPassword(password);
    if (d.users.some(u => u.email === email)) deviceFail(409, 'exists', 'An account with this email already exists.');
    const u = { id: deviceUuid(), email, name, country: deviceCountry(body.country) ? body.country : 'LK', role: 'viewer', password_hash: await deviceHashPassword(password), created_at: Date.now() };
    d.users.push(u);
    deviceSignIn(u.id);
    return deviceAccount(d, u);
  } },

  'POST login': { fn: async ({ d, body }) => {
    const email = deviceStr(body.email).toLowerCase();
    deviceLimit(d, 'login:' + email, 10, 15 * 60000);
    const u = d.users.find(x => x.email === email);
    if (!u || !(await deviceCheckPassword(String(body.password || ''), u.password_hash))) deviceFail(401, 'bad_login', 'That email or password is wrong.');
    deviceSignIn(u.id, body.remember !== false);
    return deviceAccount(d, u);
  } },

  'POST logout': { fn: () => { deviceSignOut(); return { ok: true }; } },

  /* The account lives only on this phone and no email can be sent, so the reset code is handed
     straight back to the app, which opens the "choose a new password" page. Whoever holds the
     unlocked phone could also wipe the app's storage, so this gives them nothing extra. */
  'POST reset-request': { fn: ({ d, body }) => {
    deviceLimit(d, 'reset', 10, 60 * 60000);
    const u = d.users.find(x => x.email === deviceStr(body.email).toLowerCase());
    if (!u) return { ok: true };
    const token = deviceRandom(32);
    d.resets = d.resets.filter(r => r.expires > Date.now() && r.user_id !== u.id).concat({ token, user_id: u.id, expires: Date.now() + 60 * 60000 });
    return { ok: true, token };
  } },

  'POST reset-password': { fn: async ({ d, body }) => {
    const password = typeof body.password === 'string' ? body.password : '';
    deviceCheckNewPassword(password);
    const r = d.resets.find(x => x.token === deviceStr(body.token, 100) && x.expires > Date.now());
    const u = r && d.users.find(x => x.id === r.user_id);
    if (!u) deviceFail(400, 'bad_token', 'This reset link has expired or was already used. Ask for a new one.');
    u.password_hash = await deviceHashPassword(password);
    d.resets = d.resets.filter(x => x.user_id !== u.id);
    deviceSignIn(u.id);
    return deviceAccount(d, u);
  } },

  'POST profile': { auth: true, fn: ({ body, user }) => {
    if (body.country !== undefined) {
      if (!deviceCountry(body.country)) deviceFail(400, 'bad_country');
      user.country = body.country;
    }
    if (body.name !== undefined) {
      const name = deviceStr(body.name, 80);
      if (!name) deviceFail(400, 'bad_name');
      user.name = name;
    }
    return { ok: true };
  } },

  /* The current password is asked for again, so a phone left unlocked is not enough to change it. */
  'POST password': { auth: true, fn: async ({ d, body, user }) => {
    deviceLimit(d, 'password:' + user.id, 10, 15 * 60000);
    const password = typeof body.password === 'string' ? body.password : '';
    deviceCheckNewPassword(password);
    if (!(await deviceCheckPassword(String(body.current || ''), user.password_hash))) deviceFail(400, 'bad_current', 'Your current password is wrong.');
    user.password_hash = await deviceHashPassword(password);
    d.resets = d.resets.filter(x => x.user_id !== user.id);
    return { ok: true };
  } },

  /* Deleting the account asks for the password again. Everything kept for that member goes with it. */
  'POST account/delete': { auth: true, fn: async ({ d, body, user }) => {
    deviceLimit(d, 'delete:' + user.id, 10, 15 * 60000);
    if (!(await deviceCheckPassword(String(body.password || ''), user.password_hash))) deviceFail(400, 'bad_password', 'That password is wrong.');
    d.users = d.users.filter(u => u.id !== user.id);
    [d.subs, d.progress, d.lists, d.likes, d.voucherFails, d.vouchersUsed].forEach(kept => { delete kept[user.id]; });
    d.payments = d.payments.filter(p => p.user_id !== user.id);
    d.resets = d.resets.filter(r => r.user_id !== user.id);
    deviceSignOut();
    return { ok: true };
  } },

  /* Likes: `on` marks the title as liked, anything else takes the like back. */
  'POST like': { auth: true, fn: ({ d, body, user }) => {
    const id = typeof body.title_id === 'string' ? body.title_id : '';
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) deviceFail(400, 'bad_title', 'That title cannot be liked.');
    const mine = d.likes[user.id] || (d.likes[user.id] = {});
    if (body.on === true) {
      if (!mine[id] && Object.keys(mine).length >= 500) deviceFail(400, 'list_full', 'You have liked too many titles.');
      mine[id] = mine[id] || Date.now();
    } else delete mine[id];
    return { ok: true };
  } },

  /* My List: `on` saves the title, anything else takes it off. */
  'POST mylist': { auth: true, fn: ({ d, body, user }) => {
    const id = typeof body.title_id === 'string' ? body.title_id : '';
    if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) deviceFail(400, 'bad_title', 'That title cannot be saved.');
    const mine = d.lists[user.id] || (d.lists[user.id] = {});
    if (body.on === true) {
      if (!mine[id] && Object.keys(mine).length >= 500) deviceFail(400, 'list_full', 'Your list is full.');
      mine[id] = mine[id] || Date.now();
    } else delete mine[id];
    return { ok: true };
  } },

  'GET settings': { fn: ({ d }) => d.settings },
  'POST settings': { auth: true, fn: () => deviceFail(403, 'admins_only', 'Admins only.') },

  'POST progress': { auth: true, fn: ({ d, body, user }) => {
    const n = v => Math.max(0, Math.round(Number(v) || 0));
    const mine = d.progress[user.id] || (d.progress[user.id] = {});
    (Array.isArray(body.rows) ? body.rows.slice(0, 100) : []).forEach(r => {
      const id = deviceStr(r.title_id, 100);
      if (id) mine[id] = { title_id: id, season: n(r.season) || 1, episode: n(r.episode) || 1, pos: n(r.pos), dur: n(r.dur), done: !!r.done, updated_at: n(r.updated_at) || Date.now() };
    });
    /* `remove` takes titles off Continue watching. */
    (Array.isArray(body.remove) ? body.remove.slice(0, 100) : []).forEach(id => { delete mine[deviceStr(id, 100)]; });
    return { ok: true };
  } },

  /* DEMO PAYMENT, as on the server: nothing is charged. */
  'POST membership/start': { auth: true, fn: ({ d, body, user }) => {
    if (!['card', 'dialog'].includes(body.method)) deviceFail(400, 'bad_method');
    const s = deviceSub(d, user.id), now = Date.now();
    if (['trial', 'active'].includes(s.status) && s.period_end > now) return { ok: false, error: 'already' };
    const trial = !s.trial_used;
    Object.assign(s, { status: trial ? 'trial' : 'active', trial_used: true, method: body.method, started_at: now, period_end: now + (trial ? 7 : 30) * DAY, cancel_reason: null });
    devicePay(d, user, body.method, trial ? 0 : devicePrice(user).amount, trial ? 'trial' : 'paid');
    return { ok: true, trial };
  } },

  'POST membership/failed': { auth: true, fn: ({ d, body, user }) => {
    devicePay(d, user, body.method === 'dialog' ? 'dialog' : 'card', devicePrice(user).amount, 'failed');
    return { ok: true };
  } },

  'POST membership/voucher': { auth: true, fn: ({ d, body, user }) => {
    const now = Date.now();
    const fails = (d.voucherFails[user.id] || []).filter(at => at > now - 60 * 60000);
    d.voucherFails[user.id] = fails;
    if (fails.length >= 5) return { ok: false, error: 'too_many' };
    if (deviceStr(body.code, 60).toUpperCase() !== DEVICE_TEST_VOUCHER) { fails.push(now); return { ok: false, error: 'invalid', left: 5 - fails.length }; }
    if (d.vouchersUsed[user.id]) return { ok: false, error: 'used' };
    d.vouchersUsed[user.id] = now;
    d.voucherFails[user.id] = [];
    const s = deviceSub(d, user.id);
    const stillOn = ['trial', 'active'].includes(s.status) && s.period_end > now;
    Object.assign(s, {
      status: stillOn ? s.status : 'active', method: stillOn ? (s.method || 'voucher') : 'voucher', started_at: s.started_at || now,
      period_end: Math.max(now, s.period_end || now) + 30 * DAY, cancel_reason: stillOn ? s.cancel_reason : null,
    });
    devicePay(d, user, 'voucher', devicePrice(user).amount, 'paid', 'VCH-' + deviceRandom(4).toUpperCase());
    return { ok: true, months: 1 };
  } },

  'POST membership/cancel': { auth: true, fn: ({ d, body, user }) => {
    const s = deviceSub(d, user.id);
    if (['trial', 'active'].includes(s.status)) Object.assign(s, { status: 'cancelled', cancel_reason: ['price', 'content', 'quality', 'time', 'other'].includes(body.reason) ? body.reason : 'other' });
    return { ok: true };
  } },

  /* Restarting only works while paid time is left. After that the member pays again. */
  'POST membership/restart': { auth: true, fn: ({ d, user }) => {
    const s = deviceSub(d, user.id);
    if (s.status !== 'cancelled' || !s.period_end || s.period_end <= Date.now()) return { ok: false, error: 'pay' };
    Object.assign(s, { status: 'active', cancel_reason: null });
    return { ok: true };
  } },
};

/* Requests are answered one at a time, so two that overlap can't overwrite each other's changes. */
let deviceQueue = Promise.resolve();
function deviceRequest(path, body) {
  const run = async () => {
    const route = DEVICE_ROUTES[`${body === undefined ? 'GET' : 'POST'} ${path.split('?')[0]}`];
    if (!route) {
      const admin = path.startsWith('admin/');
      return { status: admin ? 403 : 404, data: admin ? { error: 'Admins only.', code: 'admins_only' } : { error: 'Not found', code: 'not_found' } };
    }
    const d = deviceLoad();
    const s = deviceSession();
    const user = (s && d.users.find(u => u.id === s.uid)) || null;
    let out;
    try {
      if (route.auth && !user) deviceFail(401, 'signed_out', 'Please sign in again.');
      out = { status: 200, data: await route.fn({ d, user, body: body && typeof body === 'object' ? body : {} }) };
    } catch (e) {
      if (!(e instanceof DeviceError)) { console.error(e); return { status: 500, data: { error: 'Something went wrong in the app.', code: 'server' } }; }
      out = { status: e.status, data: { error: e.message, code: e.code } };
    }
    /* Saved even after a refusal, so counted tries are remembered. Answers are copies, never the stored objects. */
    try { localStorage.setItem(DEVICE_KEY, JSON.stringify(d)); } catch (e) { return { status: 500, data: { error: 'The phone has no room to save this.', code: 'storage' } }; }
    return { status: out.status, data: JSON.parse(JSON.stringify(out.data)) };
  };
  deviceQueue = deviceQueue.then(run, run);
  return deviceQueue;
}
