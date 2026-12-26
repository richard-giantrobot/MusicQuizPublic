import http from 'node:http';
import { readFile, readdir, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
import { screens } from '../content/show.js';
import { Game } from './game.js';
import { loadAll } from './packs.js';
import { resolveTracks, wanted } from './media.js';
import { wifi, wifiCode } from './wifi.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
if (existsSync(path.join(ROOT, '.env'))) process.loadEnvFile(path.join(ROOT, '.env'));

// Demo (npm run demo): eigen poort, alleen bereikbaar vanaf deze computer, eigen wachtwoorden, bewaart niets.
const DEMO = process.env.DEMO === '1' && process.env.NODE_ENV !== 'production';
const PORT = DEMO ? Number(process.env.DEMO_PORT ?? 2001) : Number(process.env.PORT ?? 2000);
const JOIN = (!DEMO && process.env.JOIN_PASSWORD) || 'kerstplaat';
const PIN = (!DEMO && process.env.HOST_PASSWORD) || String(randomInt(100000, 999999));
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const DATA = process.env.DATA_DIR || path.join(ROOT, 'data');
const CONTROLE = DEMO && process.env.CONTROLE; // npm run controle: een quiz nakijken
const FOTOS = path.resolve(DATA, CONTROLE ? 'fotos-controle' : DEMO ? 'fotos-demo' : 'fotos'); // foto's die spelers zelf maken of kiezen
const MAX_PLAYERS = 24, MAX_FOTO = 600e3;
/** Adressen van deze computer op het eigen netwerk; gewone thuisadressen eerst. */
const lan = () => Object.values(networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')).map(a => a.address)
  .sort((a, b) => b.startsWith('192.168.') - a.startsWith('192.168.'));

await mkdir(FOTOS, { recursive: true });
const laadPacks = () => loadAll(path.join(ROOT, 'content'));
const zoekTracks = packs => resolveTracks([...packs.flatMap(p => p.questions), ...Object.values(screens).map(s => ({ media: s }))], path.join(DATA, 'tracks.json'));
const packs = await laadPacks(), tracks = await zoekTracks(packs);
/** Alles voor de demo en de controlepagina. Bij het nakijken telkens vers, zodat nieuwe en herstelde pakketten er na vernieuwen bij staan. */
async function demoConfig() {
  const nu = CONTROLE ? await laadPacks() : packs, per = f => Object.fromEntries(nu.map(p => [p.id, f(p)]));
  return { join: JOIN, pin: PIN, packs: per(p => p.questions), names: per(p => p.name), games: per(p => Object.fromEntries(Object.entries(p.games).map(([k, g]) => [k, g.title]))), tracks: CONTROLE ? await zoekTracks(nu) : tracks };
}

// ---- avatars: ingebouwde koppen plus alles wat in /avatars staat
const PHOTO = /\.(png|jpe?g|webp|gif)$/i;
const photos = async () => (await readdir(path.join(ROOT, 'avatars')).catch(() => [])).filter(f => PHOTO.test(f)).sort();
const BUILTIN = 12;
const TEKENINGEN = false; // getekende koppen ook laten kiezen? In de demo, en als alle foto's gekozen zijn, staan ze er altijd bij

// ---- spel
const save = path.join(DATA, 'game.json');
let saving = Promise.resolve();
const persist = () => { if (DEMO) return; saving = saving.then(async () => { await writeFile(save + '.tmp', JSON.stringify(game.save())); await rename(save + '.tmp', save); }).catch(e => console.warn('Opslaan mislukt:', e.message)); };
const game = new Game(packs, { husselen: !DEMO, /* de demo tikt op vaste plekken */ onChange: () => { broadcast(); persist(); }, onEvent: ev => sendAll({ t: 'event', ...ev }, ['tv', 'host']) });
if (!DEMO) try { game.load(JSON.parse(readFileSync(save, 'utf8'))); console.log('Vorige stand geladen:', game.players.size, 'spelers'); } catch {}

// ---- http
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', woff2: 'font/woff2', mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', mp4: 'video/mp4' };
const MOUNTS = [
  ['/vendor/', 'node_modules/gsap/dist', /^[\w.]+\.min\.js$/],
  ['/fonts/', 'node_modules/@fontsource-variable', /^[\w-]+\/files\/[\w-]+\.woff2$/],
  ['/fonts-vast/', 'node_modules/@fontsource', /^[\w-]+\/files\/[\w-]+\.woff2$/],
  ['/knip/', 'node_modules/@mediapipe/tasks-vision', /^(vision_bundle\.mjs|wasm\/vision_wasm_[a-z_]*internal\.(js|wasm))$/], // achtergrond van foto's wegknippen
  ['/avatars/', 'avatars', PHOTO],
  ['/fotos/', FOTOS, /^[0-9a-f]{32}\.jpg$/],
  ...(DEMO ? [['/demo/', 'dev', /^[\w-]+\.(js|css)$/]] : []),
  ['/', 'public', /^[\w/-]+\.(js|css|svg|png|jpg|tflite|mp4)$/],
];
const PAGES = { '/': 'public/play/index.html', '/tv': 'public/tv/index.html', '/host': 'public/host/index.html', ...(DEMO && { '/demo': 'dev/demo.html', '/stijl': 'dev/stijl.html', '/controle': 'dev/controle.html' }) };
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://www.youtube.com; frame-src " + (DEMO ? "'self' " : '') + "https://www.youtube.com; img-src 'self' data: blob: https://*.mzstatic.com https://i.ytimg.com; media-src 'self' blob:; connect-src 'self' ws: wss: https://*.itunes.apple.com; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors " + (DEMO ? "'self'" : "'none'");

const server = http.createServer(async (req, res) => {
  const head = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Content-Security-Policy': CSP, 'X-Robots-Tag': 'noindex' };
  const fail = c => { res.writeHead(c, head); res.end(); };
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return fail(400); }
  if (req.method === 'POST' && p === '/foto') return ontvangFoto(req, res, head).catch(e => { console.warn('Foto ontvangen mislukt:', e.message); if (!res.headersSent) fail(500); });
  if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
  if (p === '/healthz') { res.writeHead(200, head); return res.end('ok'); }
  if (DEMO && p === '/demo/config.json') {
    let config; try { config = await demoConfig(); } catch (e) { console.warn('Pakketten laden mislukt:', e.message); return fail(500); }
    res.writeHead(200, { ...head, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(config));
  }
  let file, cache = 'no-cache';
  if (PAGES[p]) file = path.join(ROOT, PAGES[p]);
  else for (const [pre, dir, ok] of MOUNTS) {
    if (!p.startsWith(pre)) continue;
    const rel = p.slice(pre.length);
    if (/\.\.|[\\\0]/.test(rel) || !ok.test(rel)) return fail(404);
    file = path.resolve(ROOT, dir, rel);
    if (pre === '/vendor/' || pre === '/knip/' || pre.startsWith('/fonts')) cache = 'public, max-age=604800';
    break;
  }
  if (!file) return fail(404);
  try {
    const body = await readFile(file);
    res.writeHead(200, { ...head, 'Content-Type': MIME[path.extname(file).slice(1).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': cache });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { fail(404); }
});

// ---- eigen foto's
/** Alleen wie het spelerswachtwoord al gaf en nog aan het aanmelden is, heeft een kaartje om een foto te sturen. */
async function ontvangFoto(req, res, head) {
  const fail = c => { res.writeHead(c, { ...head, Connection: 'close' }); res.end(); };
  const kaartje = req.headers['x-kaartje'], ws = kaartje && [...wss.clients].find(w => w.kaartje === kaartje && ((w.allowed && !w.role) || (w.role === 'player' && game.phase === 'lobby')));
  if (!ws) return fail(403);
  if ((ws.fotos = (ws.fotos ?? 0) + 1) > 20) return fail(429);
  if (Number(req.headers['content-length']) > MAX_FOTO) return fail(413);
  const delen = []; let n = 0;
  for await (const d of req) { if ((n += d.length) > MAX_FOTO) return fail(413); delen.push(d); }
  const body = Buffer.concat(delen);
  if (body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) return fail(415); // de telefoon maakt er altijd een jpg van
  const id = randomBytes(16).toString('hex');
  ws.foto = 'foto:' + id; // eerst onthouden, dan bewaren: anders ruimt ruimOp hem meteen op
  await writeFile(path.join(FOTOS, id + '.jpg'), body);
  res.writeHead(200, { ...head, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ avatar: ws.foto }));
}
/** Gooit foto's weg die bij niemand meer horen. */
async function ruimOp() {
  const files = await readdir(FOTOS), nodig = new Set([...game.active.map(p => p.avatar), ...[...wss.clients].map(w => w.foto)]);
  for (const f of files) if (/^[0-9a-f]{32}\.jpg$/.test(f) && !nodig.has('foto:' + f.slice(0, -4))) await rm(path.join(FOTOS, f), { force: true });
}
const opruimen = () => ruimOp().catch(e => console.warn('Foto\'s opruimen mislukt:', e.message));

// ---- toegang
const hash = s => createHash('sha256').update(String(s)).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));
const simple = s => String(s ?? '').trim().toLowerCase();
const fails = new Map(); // ip -> tijdstippen van foute pogingen
const WINDOW = 10 * 60e3;
const recent = k => { const l = (fails.get(k) ?? []).filter(t => Date.now() - t < WINDOW); if (l.length) fails.set(k, l); else fails.delete(k); return l; };
const blocked = (ip, kind) => recent(kind + ip).length >= (kind === 'pin' ? 8 : 20) || recent(kind + '*').length >= 300;
const failed = (ip, kind) => { for (const k of [kind + ip, kind + '*']) fails.set(k, [...recent(k), Date.now()]); };
const ipOf = req => (TRUST_PROXY && (req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for']?.split(',').at(-1).trim())) || req.socket.remoteAddress;

// ---- sockets
const sameOrigin = ({ req, origin }) => {
  try { return !origin || new URL(origin).host === ((TRUST_PROXY && req.headers['x-forwarded-host']) || req.headers.host); } catch { return false; }
};
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096, verifyClient: sameOrigin });
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const sendAll = (m, roles) => { for (const ws of wss.clients) if (roles.includes(ws.role)) send(ws, m); };
/** Wat een nieuwe speler kan kiezen, en welke koppen en namen al weg zijn. */
const keuze = async () => {
  const foto = await photos(), taken = game.active.map(p => p.avatar);
  return { t: 'allowed', photos: foto, builtin: TEKENINGEN || DEMO || foto.every(f => taken.includes(f)) ? BUILTIN : 0, taken, names: game.active.filter(p => p.online).map(p => p.name), weg: game.active.filter(p => !p.online).map(p => ({ name: p.name, avatar: p.avatar })) };
};
let gekozen = '';
/** Wie nog aan het aanmelden is, ziet meteen welke kop net gekozen is. */
async function deelKeuze() {
  const nu = game.active.map(p => p.id + p.online + p.avatar).join(); if (nu === gekozen) return; gekozen = nu;
  const k = await keuze(); for (const ws of wss.clients) if (ws.allowed && !ws.role) send(ws, k);
}
let queued = false;
function broadcast() {
  deelKeuze().catch(e => console.error(e));
  if (queued) return; queued = true;
  setImmediate(() => { queued = false; try { for (const ws of wss.clients) if (ws.role) send(ws, { t: 'state', ...game.view(ws.role, ws.pid) }); } catch (e) { console.error('Beeld bijwerken mislukt:', e); } });
}

const enter = async (ws, role, extra = {}) => {
  ws.role = role;
  send(ws, { t: 'welcome', role, photos: await photos(), builtin: BUILTIN, ...extra });
  send(ws, { t: 'state', ...game.view(role, ws.pid) });
};

async function hello(ws, m) {
  if (m.role === 'player') {
    const known = game.byToken(m.token);
    if (known) { ws.pid = known.id; known.online = true; await enter(ws, 'player', { token: known.token }); return game.presence(); }
    if (m.token && !m.password) return send(ws, { t: 'denied', why: 'nieuw' });
  }
  const kind = m.role === 'player' ? 'pw' : 'pin';
  if (blocked(ws.ip, kind)) return send(ws, { t: 'denied', why: 'wacht' });
  const ok = kind === 'pw' ? same(simple(m.password), simple(JOIN)) : same(simple(m.pin), simple(PIN));
  if (!ok) { failed(ws.ip, kind); return send(ws, { t: 'denied', why: 'fout' }); }
  if (m.role === 'player') { ws.allowed = true; ws.kaartje ??= randomBytes(18).toString('base64url'); return send(ws, { ...await keuze(), kaartje: ws.kaartje }); }
  if (m.role === 'host') return enter(ws, 'host');
  if (m.role === 'tv') {
    let url = (!DEMO && process.env.PUBLIC_URL) || (/^https?:\/\/[\w.:-]+$/.test(m.origin) ? m.origin : '');
    if (!DEMO && /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(url) && lan()[0]) url = 'http://' + lan()[0] + ':' + PORT; // aan 'localhost' heeft een telefoon niets
    game.restarted(); // een (her)laden tv begint weer bij de eerste plaat
    const link = url.replace(/\/$/, '') + '/#' + encodeURIComponent(JOIN);
    const net = DEMO ? null : await wifi();
    if (net) net.qr = await QRCode.toString(wifiCode(net), { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
    return enter(ws, 'tv', { url: url.replace(/^https?:\/\//, ''), password: JOIN, wifi: net, songs: screens, tracks, packTracks: Object.fromEntries(packs.map(p => [p.id, wanted(p.questions)])), qr: await QRCode.toString(link, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }) });
  }
}

const HOST = {
  next: m => game.tap(m.phase, m.qi),
  pack: m => game.choose(m.id),
  judge: m => game.judge(!!m.ok),
  replay: () => game.replay(),
  kick: m => { game.kick(m.id); for (const ws of wss.clients) if (ws.pid === m.id) { send(ws, { t: 'denied', why: 'nieuw' }); ws.close(); } opruimen(); },
  adjust: m => game.adjust(m.id, m.d),
  mode: m => game.setAuto(m.auto === true),
  verdict: m => game.verdict(m.id, m.ok ?? null, m.qi),
  show: m => { if (m.screen !== 'stil' || DEMO) game.show(m.screen ?? null); }, // 'stil' = beeld bevriezen, alleen voor de demo
  jump: m => game.toQuestion(m.i),
  reset: () => { game.reset(); game.changed(); opruimen(); },
};

wss.on('connection', (ws, req) => {
  ws.ip = ipOf(req); ws.alive = true; ws.budget = 40;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', async raw => {
    if (--ws.budget < 0) return ws.close(1008);
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    try {
      if (m.t === 'hello') { if (!ws.role) await hello(ws, m); }
      else if (m.t === 'join' && ws.allowed && !ws.role) {
        const name = String(m.name ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14);
        const avatar = String(m.avatar ?? '');
        const k = await keuze(), alle = [...k.photos, ...Array.from({ length: k.builtin }, (_, i) => 'b' + i)];
        const okAvatar = /^b\d+$/.test(avatar) ? Number(avatar.slice(1)) < BUILTIN : avatar.startsWith('foto:') ? avatar === ws.foto : k.photos.includes(avatar);
        if (ws.role) return;
        if (!name) return send(ws, { t: 'denied', why: 'naam' });
        const terug = game.comeback(name, avatar);
        if (terug) { ws.pid = terug.id; terug.online = true; await enter(ws, 'player', { token: terug.token }); return game.presence(); }
        if (game.active.some(p => p.name.toLowerCase() === name.toLowerCase())) return send(ws, { t: 'denied', why: 'bezet' });
        if (game.players.size >= MAX_PLAYERS) return send(ws, { t: 'denied', why: 'vol' });
        if (avatar.startsWith('foto:') && !okAvatar) return send(ws, { t: 'denied', why: 'foto' });
        const weg = game.active.map(p => p.avatar);
        if (weg.includes(avatar) && alle.some(a => !weg.includes(a))) return send(ws, { t: 'denied', why: 'kop' });
        ws.role = 'player'; ws.kaartje = null;
        const p = game.join(name, okAvatar ? avatar : 'b0');
        ws.pid = p.id; await enter(ws, 'player', { token: p.token });
      }
      else if (ws.role === 'player') {
        if (m.t === 'answer') game.answer(ws.pid, m.value);
        else if (m.t === 'stake') game.setStake(ws.pid, m.value);
        else if (m.t === 'klaar') game.setReady(ws.pid, m.on === true);
        else if (m.t === 'pauze') game.pause(ws.pid, m.on === true);
        else if (m.t === 'stand') game.pause(ws.pid, true, 'stand');
        else if (m.t === 'stop') { game.stop(ws.pid); opruimen(); }
        else if (m.t === 'pack' && game.auto && ws.pid === game.kiezer) game.choose(m.id);
        else if (m.t === 'wissel' && game.phase === 'lobby') { ws.kaartje = randomBytes(18).toString('base64url'); send(ws, { ...await keuze(), t: 'wissel', kaartje: ws.kaartje }); }
        else if (m.t === 'avatar') { // andere kop of foto, alleen in de wachtkamer
          const avatar = String(m.avatar ?? ''), k = await keuze(), p = game.players.get(ws.pid); if (!p || game.phase !== 'lobby') return;
          const weg = game.active.filter(x => x !== p).map(x => x.avatar), alle = [...k.photos, ...Array.from({ length: k.builtin }, (_, i) => 'b' + i)];
          if (avatar !== p.avatar) {
            if (avatar.startsWith('foto:') ? avatar !== ws.foto : !alle.includes(avatar)) return send(ws, { t: 'denied', why: avatar.startsWith('foto:') ? 'foto' : 'kop' });
            if (weg.includes(avatar) && alle.some(a => !weg.includes(a))) return send(ws, { t: 'denied', why: 'kop' });
          }
          p.avatar = avatar; ws.kaartje = null; if (ws.foto !== avatar) ws.foto = null;
          send(ws, { t: 'gewisseld' }); game.changed(); opruimen();
        }
      }
      else if (m.t === 'media' && ws.role === 'tv') { if (m.qi === game.qi) game.mediaStarted(); }
      else if ((ws.role === 'host' || ws.role === 'tv') && Object.hasOwn(HOST, m.t)) HOST[m.t](m);
    } catch (e) { console.error(e); }
  });
  ws.on('close', () => {
    if (ws.foto) { ws.foto = null; opruimen(); }
    const p = ws.role === 'player' && game.players.get(ws.pid);
    if (p && ![...wss.clients].some(o => o !== ws && o.pid === ws.pid && o.readyState === 1)) { p.online = false; p.seen = Date.now(); game.presence(); }
  });
});
setInterval(() => { for (const ws of wss.clients) ws.budget = 40; }, 2000).unref();
setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 15000).unref();

const net = DEMO ? null : await wifi();
await ruimOp().catch(() => {});
server.listen(PORT, DEMO ? '127.0.0.1' : undefined, () => console.log(CONTROLE ? `
  Quiz nakijken: open http://localhost:${PORT}/controle${packs.some(p => p.id === CONTROLE) ? '#' + CONTROLE : ''}
` : DEMO ? `
  Demo klaar: open http://localhost:${PORT}/demo en druk op Speel
` : `
  Plaat voor je kop (${packs.map(p => p.name + ': ' + p.questions.length + ' vragen').join(', ')})
  tv         http://localhost:${PORT}/tv   (op deze computer)
${(lan().length ? lan() : ['localhost']).map(a => `  quizmaster http://${a}:${PORT}/host
  spelers    http://${a}:${PORT}/`).join('\n')}
  wachtwoord spelers: ${JOIN}   quizmaster: ${PIN}${process.env.HOST_PASSWORD ? '' : ' (willekeurig; zet HOST_PASSWORD in .env)'}${net ? `
  wifi op de tv: ${net.name}` : process.env.WIFI_PASSWORD ? '\n  wifi: de naam van je netwerk is niet te vinden; zet WIFI_NAME in .env, dan komt hij op de tv' : ''}
`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await saving; process.exit(0); });
