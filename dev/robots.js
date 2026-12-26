// Drie computerspelers voor een proefpotje op de echte server: node dev/robots.js
// Ze gebruiken getekende koppen, zodat alle foto's vrij blijven. STIL=1: niet hardop praten. TEMPO=.2: sneller antwoorden (testen).
import path from 'node:path';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { WebSocket } from 'ws';
import { loadAll } from '../server/packs.js';

const ENV = path.join(import.meta.dirname, '../.env'); if (existsSync(ENV)) process.loadEnvFile(ENV); // zelfde poort en wachtwoord als de server
const URL_WS = 'ws://localhost:' + (process.env.PORT ?? 2000) + '/ws', JOIN = process.env.JOIN_PASSWORD || 'kerstplaat', TEMPO = Number(process.env.TEMPO ?? 1);
const sleutel = q => q?.id + '|' + q?.prompt; // een gekopieerde quiz kan dezelfde id's hebben
const vragen = new Map((await loadAll(path.join(import.meta.dirname, '../content'))).flatMap(p => p.questions).map(q => [sleutel(q), q]));
const ROBOTS = [{ naam: 'Robo Riet', kop: 'b6', slim: .75 }, { naam: 'Robo Wim', kop: 'b3', slim: .55 }, { naam: 'Robo Kim', kop: 'b8', slim: .4 }];
const tussen = (a, b) => a + Math.random() * (b - a), kies = l => l[Math.floor(Math.random() * l.length)];
const praat = t => { if (process.env.STIL !== '1' && process.platform === 'darwin') spawn('say', ['-v', 'Xander', t], { stdio: 'ignore' }).on('error', () => {}); };

function antwoord(q, goed) {
  switch (q.type) {
    case 'choice': case 'cover': return goed ? q.answer : kies(q.options.map((_, i) => i).filter(i => i !== q.answer));
    case 'typed': return goed ? { artist: q.accept.artist[0], title: Math.random() < .6 ? q.accept.title[0] : '' } : { artist: '2 Unlimited', title: 'No Limit' };
    case 'memory': return { artist: goed ? q.accept.artist[0] : 'Ilse DeLange' };
    case 'year': return Math.max(q.min, Math.min(q.max, q.answer + (goed ? kies([0, 1, -1]) : kies([-7, -4, -3, 3, 5, 8]))));
    case 'order': { const l = q.items.map((_, i) => i); if (!goed) { const i = Math.floor(Math.random() * (l.length - 1)); [l[i], l[i + 1]] = [l[i + 1], l[i]]; } return l; }
    case 'buzzer': return 1;
  }
}

function robot({ naam, kop, slim }) {
  let token = null, S = null, ws, binnen = false, plan = null, inzet = null, sprak = null;
  const stuur = m => ws.readyState === 1 && ws.send(JSON.stringify(m)), zeg = t => console.log(naam + ': ' + t);
  function open() {
    ws = new WebSocket(URL_WS); binnen = false; let weg = false;
    ws.on('open', () => stuur({ t: 'hello', role: 'player', ...(token ? { token } : { password: JOIN }) }));
    ws.on('message', d => {
      const m = JSON.parse(d);
      if (m.t === 'allowed' && !binnen) stuur({ t: 'join', name: naam, avatar: kop });
      if (m.t === 'welcome') { binnen = true; token = m.token; zeg('doet mee'); }
      if (m.t === 'state') S = m;
      if (m.t === 'denied') {
        if (m.why === 'nieuw' && binnen) { weg = true; zeg('is eruit gezet'); }
        else if (m.why === 'nieuw') { token = null; stuur({ t: 'hello', role: 'player', password: JOIN }); }
        else if (m.why === 'fout') { weg = true; zeg('stopt: het wachtwoord klopt niet (JOIN_PASSWORD)'); ws.close(); } // blijven proberen blokkeert ook echte spelers
        else { zeg('mag er niet in (' + m.why + '), nieuwe poging over 20 seconden'); setTimeout(() => ws.close(), 20000); }
      }
    });
    ws.on('error', () => {});
    ws.on('close', () => { S = null; if (weg) clearInterval(klok); else setTimeout(open, 1500); });
  }
  const klok = setInterval(() => {
    if (!S || S.screen) return; // bij een pauze staat ook de robot stil
    if (S.phase === 'lobby') plan = inzet = sprak = null;
    if (S.auto && ['lobby', 'podium'].includes(S.phase) && !S.players.find(p => p.id === S.me)?.done) stuur({ t: 'klaar', on: true }); // zonder quizmaster: altijd klaar
    if (S.phase === 'stake' && inzet !== S.qi) { inzet = S.qi; const n = kies([1, 3, 5]); setTimeout(() => stuur({ t: 'stake', value: n }), tussen(1500, 5000) * TEMPO); }
    const q = vragen.get(sleutel(S.q)); if (!q) return;
    const inBeeld = (q, v) => q.options ? S.q.options.indexOf(q.options[v]) : v; // de server husselt de keuzes
    if (S.phase === 'open') {
      // drukken gaat laat: een mens moet ook een kans krijgen
      if (plan?.qi !== S.qi) { const [a, b] = q.type === 'buzzer' ? [.35, .85] : q.type === 'memory' ? [.2, .85] : [.2, .7]; plan = { qi: S.qi, over: q.seconds * 1000 * tussen(a, b) * TEMPO, goed: Math.random() < slim }; }
      plan.over -= 250;
      if (plan.over <= 0 && S.myAnswer === null && !S.players.find(p => p.id === S.me)?.out) { stuur({ t: 'answer', value: inBeeld(q, antwoord(q, plan.goed)) }); plan.over = 3000; }
    }
    if (S.phase === 'buzzed' && S.buzzed === S.me && sprak !== S.qi) {
      sprak = S.qi; if (S.auto) { const v = plan?.goed ? { artist: q.accept.artist[0], title: q.accept.title[0] } : { artist: 'Van Halen', title: 'Panama' }; return void setTimeout(() => { zeg('typt: ' + v.artist + ', ' + v.title); stuur({ t: 'answer', value: v }); }, 5000 * TEMPO); }
      const t = plan?.goed ? q.answerText : 'Eh, Van Halen, met Jump?';
      setTimeout(() => { zeg('zegt hardop: ' + t + (plan?.goed ? ' (goed)' : ' (fout)')); praat(t); }, 1500 * TEMPO);
    }
  }, 250);
  open();
}
ROBOTS.forEach((r, i) => setTimeout(() => robot(r), i * 700));
