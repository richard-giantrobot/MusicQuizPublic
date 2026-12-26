#!/usr/bin/env node
// Kijkt een vragenpakket na op wat het spel zelf niet controleert.
// Gebruik: controle.mjs <pakket-id> [--offline]   of   controle.mjs --gebruikt
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { clipInfo, top2000 } from './zoek.mjs';

const ROOT = path.resolve(import.meta.dirname, '../../../..'), PACKS = path.join(ROOT, 'content/packs');
const { check, soort } = await import(pathToFileURL(path.join(ROOT, 'server/packs.js')).href);
const { norm } = await import(pathToFileURL(path.join(ROOT, 'server/scoring.js')).href);
const laad = id => import(pathToFileURL(path.join(PACKS, id + '.js')).href);
const ids = (await readdir(PACKS)).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort();
const args = process.argv.slice(2), id = args.find(a => !a.startsWith('--'))?.replace(/^.*\//, '').replace(/\.js$/, '');

if (args.includes('--gebruikt')) {
  for (const p of ids) { console.log('\n' + p); for (const q of (await laad(p)).questions) console.log(`  ${q.game}: ${q.answerText}${q.items ? ' (' + q.items.map(i => i.sub + ', ' + i.label).join('; ') + ')' : ''}${q.type === 'year' ? ' | ' + q.story : ''}${/^(bodem|film|kerst|inzet)$/.test(q.game) ? ' | ' + q.prompt : ''}`); }
  process.exit();
}
if (!ids.includes(id)) { console.error('Kies een pakket: ' + ids.join(', ')); process.exit(2); }

let fouten = 0, letop = 0;
const fout = t => { fouten++; console.log('FOUT    ' + t); }, let_op = t => { letop++; console.log('LET OP  ' + t); };
const m = await laad(id), Q = m.questions ?? [];
try { check(m); soort(m); } catch (e) { fout(e.message); console.log('Los eerst de vorm op.'); process.exit(1); }

// ---- vorm en tekst
const iconen = new Set([...(await readFile(path.join(ROOT, 'public/tv/icons.js'), 'utf8')).matchAll(/^ {2}([a-z]+):/gm)].map(x => x[1]));
const bronnen = await readFile(path.join(ROOT, 'content/BRONNEN.md'), 'utf8');
for (const q of Q) {
  const f = t => fout(q.id + ': ' + t), l = t => let_op(q.id + ': ' + t), { media = {}, reveal } = q;
  if (!reveal) f('reveal ontbreekt'); else if (!reveal.track) f('reveal heeft geen track als reserve');
  if (!Object.keys(media).length) f('media ontbreekt');
  if (!bronnen.includes('`' + q.id + '`')) l('geen bron in content/BRONNEN.md');
  if (!q.story) l('geen story'); else if (q.story.length > 230) l('story is lang (' + q.story.length + ' tekens)');
  if (q.prompt.length > 90) l('prompt is lang (' + q.prompt.length + ' tekens)');
  if (/["']/.test([q.prompt, q.story, q.answerText, ...(q.options ?? [])].join(' '))) l('rechte aanhalingstekens, gebruik “ ” en ’');
  for (const x of [media, reveal ?? {}]) if (x.yt && !(x.end > x.start)) f('clip zonder geldige start en end');
  if (q.options) {
    if (q.options.length !== 4) l('geen vier opties');
    if (new Set(q.options.map(norm)).size < q.options.length) f('dubbele optie');
    if (norm(q.prompt).includes(norm(q.options[q.answer]))) l('het antwoord staat in de vraag');
    const n = q.options.map(o => o.length), goed = n[q.answer], rest = Math.max(...n.filter((_, i) => i !== q.answer));
    if (goed > rest * 1.6 && goed > 15) l('het goede antwoord valt op door zijn lengte');
    if (Math.max(...n) > 48) l('optie is lang');
  }
  if (q.game === 'zingdoor') {
    if (!q.curtain) f('curtain: true ontbreekt');
    if (Math.abs(media.end - media.start - q.lead) > .3) f('lead is niet gelijk aan de lengte van het fragment');
  }
  if (q.game === 'clip' && !media.muted) f('clip zonder muted: het geluid verklapt het antwoord');
  if (['year', 'order'].includes(q.type) && q.jaar) f('jaar verklapt het antwoord');
  if (['cover', 'memory'].includes(q.type) && q.jaar) l('jaar geeft een hint, gebruik jaarNa');
  if (q.type === 'order') {
    const j = q.items.map(i => i.year);
    if (j.some((y, i) => i && !(y > j[i - 1]))) f('items staan niet van oud naar nieuw');
    if (media.tracks?.length !== q.items.length) f('aantal tracks past niet bij items');
    if (q.shuffle.every((x, i) => x === i)) f('shuffle husselt niet');
  }
  for (const c of q.cards ?? []) if (!iconen.has(c.icon)) f('icoon bestaat niet: ' + c.icon);
}

// ---- verdeling
const tel = Q.filter(q => q.options).reduce((a, q) => (a[q.answer]++, a), [0, 0, 0, 0]);
if (Math.max(...tel) - Math.min(...tel) > 2 && Q.length >= 12) let_op('goede antwoorden scheef verdeeld over de posities: ' + tel.join(', '));

// ---- dubbel, binnen en buiten dit pakket
const media = q => [...new Set([q.media, q.reveal].filter(Boolean).flatMap(x => [x.yt, x.song, x.track, x.art, ...(x.tracks ?? [])]).filter(Boolean))];
const eerder = new Map();
for (const p of [...ids.filter(x => x !== id), id]) for (const q of (p === id ? m : await laad(p)).questions) for (const x of [q.id, ...media(q)]) {
  if (p === id && eerder.has(x)) fout(`${q.id}: ${x} zit al in ${eerder.get(x)}`);
  eerder.set(x, p + ' (' + q.id + ')');
}

// ---- bestaan de fragmenten en clips echt?
if (!args.includes('--offline')) {
  const tracks = [...new Set(Q.flatMap(q => media(q).filter(x => typeof x === 'number')))], info = new Map();
  let appleOk = true;
  for (let i = 0; i < tracks.length; i += 100) try {
    const r = await fetch('https://itunes.apple.com/lookup?country=NL&id=' + tracks.slice(i, i + 100).join(','), { signal: AbortSignal.timeout(20000) });
    for (const t of (await r.json()).results) info.set(t.trackId, t);
  } catch (e) { appleOk = false; let_op('Apple niet bereikbaar, tracks niet nagekeken: ' + e.message); }
  if (appleOk) {
    console.log('\nTracks bij Apple (klopt dit met wat je bedoelde?)');
    const kaal = s => norm(String(s).replace(/\(.*?\)|\[.*?\]/g, ''));
    for (const q of Q) for (const x of media(q).filter(x => typeof x === 'number')) {
      const t = info.get(x);
      if (!t?.previewUrl) { fout(`${q.id}: track ${x} bestaat niet of heeft geen fragment`); continue; }
      const naam = t.artistName + ', ' + t.trackName;
      console.log(`  ${q.id}  ${x}  ${naam}  [${t.collectionName}]`);
      if (/karaoke|tribute|made famous|re-?recorded|\blive\b/i.test(naam + ' ' + t.collectionName)) let_op(`${q.id}: ${naam} [${t.collectionName}] lijkt niet de originele opname`);
    }
    // Elk nummer staat in de Top 2000. Vergelijken zonder toevoegingen als (Albumversie) of - Remastered; bij duo's is één naam genoeg.
    try {
      const plat = s => norm(s.replace(/\bm['’]n\b/gi, 'mijn').replace(/['’]n /gi, 'een ').replace(/whiskey/gi, 'whisky')).replace(/ /g, ''), titels = s => [s, s.replace(/\((\d{4}) version\)/i, '$1').replace(/\(.*?\)|\[.*?\]/g, ''), s.replace(/ - .*/, '')].map(plat).filter(Boolean);
      const namen = s => [s, ...s.split(/\s*(?:&|,|\/|\bfeat\b\.?|\bft\b\.?|\band\b|\ben\b|\bx\b|\bmet\b)\s*/i)].map(x => plat(x.replace(/^(the|dj) | experience$/gi, '').replace(/\./g, ''))).filter(Boolean);
      const lijst = (await top2000()).map(x => ({ t: titels(x.titel), a: namen(x.artiest) }));
      for (const q of Q) for (const x of media(q).filter(x => typeof x === 'number')) {
        const t = info.get(x); if (!t) continue;
        const tt = titels(t.trackName), aa = namen(t.artistName);
        if (!lijst.some(l => l.t.some(y => tt.includes(y)) && l.a.some(y => aa.includes(y)))) fout(`${q.id}: ${t.artistName}, ${t.trackName} staat niet in de Top 2000`);
      }
    } catch (e) { let_op('Top 2000 niet bereikbaar, nummers niet vergeleken: ' + e.message); }
    for (const q of Q.filter(q => q.type === 'order')) q.shuffle.forEach((n, i) => {
      const t = info.get(q.media.tracks[i]), a = kaal(t?.trackName ?? ''), b = kaal(q.items[n].label);
      if (t && !a.includes(b) && !b.includes(a)) fout(`${q.id}: track ${i + 1} is “${t.trackName}”, maar in beeld staat daar “${q.items[n].label}”`);
    });
  }
  console.log('\nClips bij YouTube');
  const clips = [...new Set(Q.flatMap(q => media(q).filter(x => typeof x === 'string')))];
  // Volledige antwoorden bewaren we een week in data/ (staat niet in git): opnieuw controleren vraagt dan alleen nieuwe clips op.
  const bewaard = path.join(ROOT, 'data/clip-controle.json'), WEEK = 7 * 864e5, onbekend = [];
  let cache = {}, blok = false; try { cache = JSON.parse(await readFile(bewaard, 'utf8')); } catch {}
  const info2 = async yt => {
    if (Date.now() - (cache[yt]?.op ?? 0) < WEEK) return cache[yt];
    const c = await clipInfo(yt); blok ||= c.geblokkeerd;
    if (c.lengte && c.insluitbaar !== null) cache[yt] = { titel: c.titel, kanaal: c.kanaal, lengte: c.lengte, insluitbaar: c.insluitbaar, op: Date.now() };
    return c;
  };
  const kijk = async yt => {
    const q = Q.find(q => media(q).includes(yt));
    try {
      const c = await info2(yt), eind = Math.max(...[q.media, q.reveal].filter(x => x?.yt === yt).map(x => x.end), 0);
      console.log(`  ${q.id}  ${yt}  ${c.titel}  [${c.kanaal}]`);
      if (c.insluitbaar === false) fout(`${q.id}: clip ${yt} mag niet worden ingesloten`);
      if (c.lengte && eind > c.lengte) fout(`${q.id}: fragment loopt tot ${eind} s, de clip duurt ${c.lengte} s`);
      if (c.lengte === null || c.insluitbaar === null) onbekend.push(q.id);
    } catch (e) { (/HTTP 4(00|01|03|04)/.test(e.message) ? fout : let_op)(`${q.id}: clip ${yt} niet bruikbaar of niet bereikbaar (${e.message})`); }
  };
  await Promise.all(Array.from({ length: 4 }, async () => { while (clips.length) await kijk(clips.shift()); })); // niet meer tegelijk: dan blokkeert YouTube
  await mkdir(path.dirname(bewaard), { recursive: true }); await writeFile(bewaard, JSON.stringify(cache, null, 1));
  if (onbekend.length) let_op(`${blok ? 'YouTube blokkeert tijdelijk (429), probeer het later opnieuw. ' : ''}Lengte of insluiten niet nagekeken bij: ${onbekend.join(', ')}`);
}

const n = k => Object.entries(Q.reduce((a, q) => (a[q[k]] = (a[q[k]] ?? 0) + 1, a), {})).map(([a, b]) => a + ' ' + b).join(', ');
console.log(`\n${m.name}: ${Q.length} vragen. ${n('game')}\nGoede antwoorden per positie: ${tel.join(', ')}\n${fouten} fouten, ${letop} keer let op.`);
console.log('Zelf nog beluisteren of bekijken: ' + (Q.filter(q => ['clip', 'zingdoor'].includes(q.game)).map(q => q.id).join(', ') || 'geen'));
process.exit(fouten ? 1 : 0);
