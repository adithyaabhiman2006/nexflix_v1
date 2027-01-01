// Checks the website server's account requests: My List, the name and the password.
// Start a server with an empty data folder first, then give its port:
//   NEXFLIX_DATA=<empty folder> PORT=8099 node server/server.js
//   node server/tests/account-api.mjs 8099
const PORT = process.argv[2] || 8099;
const B = `http://127.0.0.1:${PORT}/api/`;
let fails = 0; const check = (c, l, d = '') => { console.log(`${c ? '  ✓' : '  ✗'} ${l}${c ? '' : '  -> ' + d}`); if (!c) fails++; };
const jar = {};
const call = async (p, body, cookie = jar.c) => { const r = await fetch(B + p, { method: body === undefined ? 'GET' : 'POST', headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), Origin: `http://127.0.0.1:${PORT}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const sc = r.headers.get('set-cookie'); if (sc && cookie === jar.c) jar.c = sc.split(';')[0]; let d = null; try { d = await r.json(); } catch (e) {} return { status: r.status, ...d }; };
const email = `api-${Date.now()}@example.com`;
const a = await call('signup', { name: 'Api Test', email, password: 'rain over the hills' });
check(a.status === 200 && Array.isArray(a.list) && a.list.length === 0, 'a new account starts with an empty list', JSON.stringify(a).slice(0, 200));
check((await call('mylist', { title_id: 'maya-3d', on: true })).ok, 'a film can be saved');
await call('mylist', { title_id: 'maya-3d', on: true });
let s = await call('session');
check(s.list.length === 1 && s.list[0].title_id === 'maya-3d' && s.list[0].added_at > 0, 'it is in the account, once', JSON.stringify(s.list));
check((await call('mylist', { title_id: 'No Such Film!', on: true })).code === 'bad_title', 'a made-up film name is refused');
await call('mylist', { title_id: 'maya-3d', on: false }); s = await call('session');
check(s.list.length === 0, 'and taken off again');
check((await call('profile', { name: 'New Name' })).ok && (await call('session')).user.name === 'New Name', 'the name can be changed');
check((await call('profile', { name: '   ' })).code === 'bad_name', 'an empty name is refused');
const old = jar.c;
check((await call('password', { current: 'wrong wrong', password: 'a second long password' })).code === 'bad_current', 'a wrong current password is refused');
check((await call('password', { current: 'rain over the hills', password: 'short' })).code === 'weak_password', 'a short new password is refused');
const ch = await call('password', { current: 'rain over the hills', password: 'a second long password' });
check(ch.ok && jar.c !== old, 'the right one changes it and gives a fresh session', JSON.stringify(ch));
check((await call('session')).user.name === 'New Name', 'the person stays signed in');
check((await call('session', undefined, old)).user === null, 'the old session (other devices) is signed out');
check((await call('login', { email, password: 'rain over the hills' }, 'none=1')).code === 'bad_login', 'the old password no longer works');
check(!!(await call('login', { email, password: 'a second long password' }, 'none=1')).user, 'the new one does');
check((await call('mylist', { title_id: 'maya-3d', on: true }, 'none=1')).status === 401, 'nobody signed out can change a list');

/* Likes, and passwords that are too easy to guess. */
check((await call('like', { title_id: 'maya-3d', on: true })).ok, 'a film can be liked');
await call('like', { title_id: 'maya-3d', on: true });
s = await call('session');
check(Array.isArray(s.likes) && s.likes.length === 1 && s.likes[0].title_id === 'maya-3d' && s.likes[0].liked_at > 0, 'the like is kept once with the account', JSON.stringify(s.likes));
check((await call('like', { title_id: 'No Such Film!', on: true })).code === 'bad_title', 'a made-up film name cannot be liked');
await call('like', { title_id: 'maya-3d', on: false }); s = await call('session');
check(Array.isArray(s.likes) && s.likes.length === 0, 'a like can be taken back', JSON.stringify(s.likes));
check((await call('like', { title_id: 'maya-3d', on: true }, 'none=1')).status === 401, 'nobody signed out can like a film');
for (const pw of ['12345678', '        ', 'password', 'Pass Word 1', 'aaaaaaaa', 'QWERTYUI'])
  check((await call('password', { current: 'a second long password', password: pw })).code === 'easy_password', `the easy password "${pw}" is refused as a new password`);
check((await call('signup', { name: 'Easy', email: `easy-${Date.now()}@example.com`, password: '12345678' }, 'none=1')).code === 'easy_password', 'and refused when joining');
check((await call('password', { current: 'wrong one here', password: 'rain over the hills' })).code === 'bad_current', 'a good new password still needs the right current one');
check((await call('password', { current: 'x', password: 'a second long password' }, 'none=1')).status === 401, 'or a password');

// Continue watching: a title can be taken off again.
await call('login', { email, password: 'a second long password' });
await call('progress', { rows: [{ title_id: 'wes', season: 1, episode: 2, pos: 300, dur: 1800, done: false }, { title_id: 'ayu', season: 1, episode: 1, pos: 60, dur: 7200, done: false }] });
await call('progress', { rows: [], remove: ['wes', 42, 'never-watched'] });
s = await call('session');
check(s.progress.length === 1 && s.progress[0].title_id === 'ayu', 'a title can be taken off Continue watching, and the others stay', JSON.stringify(s.progress));

// Deleting the account.
await call('mylist', { title_id: 'wes', on: true });
await call('membership/start', { method: 'card' });
check((await call('account/delete', { password: 'x' }, 'none=1')).status === 401, 'nobody signed out can delete an account');
check((await call('account/delete', { password: 'not the password' })).code === 'bad_password', 'a wrong password deletes nothing');
check((await call('session')).user.email === email, 'the account is still there after the wrong password');
const mine = jar.c;
const del = await call('account/delete', { password: 'a second long password' });
check(del.ok === true, 'the right password deletes it', JSON.stringify(del));
check((await call('session', undefined, mine)).user === null, 'the person is signed out');
check((await call('login', { email, password: 'a second long password' }, 'none=1')).code === 'bad_login', 'nobody can sign in to it again');
const again = await call('signup', { name: 'Same Email', email, password: 'rain over the hills' }, 'none=1');
check(again.status === 200 && again.list.length === 0 && again.progress.length === 0 && again.payments.length === 0 && again.sub.status === 'none', 'the email is free again, and nothing of the old account comes back', JSON.stringify(again).slice(0, 300));
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
