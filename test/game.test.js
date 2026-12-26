import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { loadPacks, loadAll, packId, check, soort } from '../server/packs.js';
import { score, matches } from '../server/scoring.js';
import { Game, era, hussel } from '../server/game.js';
import { letOp } from '../dev/quiz.js';

const packs = await loadPacks(path.join(import.meta.dirname, '../content/packs')), content = packs.find(p => p.id === 'kerst-2026');
const Q = id => content.questions.find(q => q.id === id);

test('typefouten en lidwoorden zijn geen probleem, een ander antwoord wel', () => {
  assert.ok(matches('the vengaboyz', ['Vengaboys']));
  assert.ok(matches('Boom boom boom boom', ['Boom, Boom, Boom, Boom!!']));
  assert.ok(matches('anoek', ['Anouk']));
  assert.ok(!matches('Ilse', ['Anouk']));
  assert.ok(!matches('', ['Anouk']));
});

test('korte namen mogen één typefout hebben, jaartallen niet', () => {
  assert.ok(matches('aba', ['ABBA']));
  assert.ok(!matches('queen', ['ABBA']));
  assert.ok(!matches('aha', ['ABBA']));
  assert.ok(!matches('1998', ['1999']));
  assert.ok(!matches('u3', ['U2']));
});

test('artiest en titel omgewisseld of in één veld is ook goed', () => {
  const q = { type: 'typed', accept: { artist: ['ABBA'], title: ['Dancing Queen'] } };
  const punten = (artist, title, vraag = q) => score(vraag, { a: { value: { artist, title }, at: 1 } }).a.points;
  assert.equal(punten('abba', 'dancing queen'), 4);
  assert.equal(punten('dancing queen', 'abba'), 4);
  assert.equal(punten('abba, dancing queen', ''), 4);
  assert.equal(punten('', 'Dancing Queen - ABBA'), 4);
  assert.equal(punten('queen', 'dancing queen'), 2);
  assert.equal(punten('queen dancing queen', ''), 0);
  assert.equal(punten('dancing queen', ''), 2);
  const zelfde = { type: 'typed', accept: { artist: ['Black Sabbath'], title: ['Black Sabbath'] } };
  assert.equal(punten('Black Sabbath', '', zelfde), 2); // één antwoord telt niet dubbel
  const kort = { type: 'typed', accept: { artist: ['U2'], title: ['With or Without You'] } };
  assert.equal(punten('', 'with or without you', kort), 2); // de artiest krijg je niet cadeau
});

test('snelste goede antwoord krijgt een extra punt', () => {
  const r = score(Q('q-stofzuiger'), { a: { value: 1, at: 900 }, b: { value: 1, at: 300 }, c: { value: 0, at: 100 } });
  assert.deepEqual([r.a.points, r.b.points, r.c.points], [3, 4, 0]);
});

test('jaartal, volgorde, memory en hoes', () => {
  const y = score(Q('q-1991'), { a: { value: 1991 }, b: { value: 1992 }, c: { value: 1988 }, d: { value: 1970 } });
  assert.deepEqual(Object.values(y).map(x => x.points), [5, 3, 2, 0]);
  const o = score(Q('q-volgorde'), { a: { value: [0, 1, 2, 3] }, b: { value: [1, 0, 2, 3] } });
  assert.deepEqual([o.a.points, o.b.points], [5, 2]);
  const m = score(Q('q-anouk'), { a: { value: { artist: 'anouk' }, at: 100 }, b: { value: { artist: 'Anouk' }, at: 71900 } });
  assert.deepEqual([m.a.points, m.b.points], [4, 4]); // typen: snel zijn levert niets op
  const h = score(Q('q-hoes'), { a: { value: 2, at: 100 }, b: { value: 2, at: 37900 } });
  assert.deepEqual([h.a.points, h.b.points], [5, 1]);
});

test('inzet: fout of geen antwoord kost punten', () => {
  const r = score(Q('q-origineel'), { a: { value: 3, at: 1 }, b: { value: 0, at: 1 } }, { a: 5, b: 3, c: 1 });
  assert.deepEqual([r.a.points, r.b.points, r.c.points], [5, -3, -1]);
});

test('telefoons krijgen nooit antwoord of media te zien voor de onthulling', () => {
  const g = new Game([content]); const p = g.join('Test', 'b0');
  content.questions.forEach((q, i) => {
    g.toQuestion(i);
    while (g.phase === 'bumper' || g.phase === 'stake') g.next();
    g.next(); if (g.phase === 'lead') g.next();
    assert.equal(g.phase, 'open');
    const v = JSON.stringify(g.view('player', p.id));
    for (const leak of ['answerText', '"answer":', '"story"', '"accept"', '"media"', '"year":', '"given"']) assert.ok(!v.includes(leak), q.id + ' lekt ' + leak);
    g.lock();
  });
  g.reset();
});

test('buzzer: fout geeft de beurt vrij, goed onthult', () => {
  const g = new Game([content]); const a = g.join('A', 'b0'), b = g.join('B', 'b1');
  g.toQuestion(3); g.next(); g.next();
  assert.ok(g.answer(a.id)); assert.equal(g.phase, 'buzzed'); assert.equal(g.answer(b.id), false);
  g.judge(false); assert.equal(g.phase, 'open'); assert.equal(g.answer(a.id), false);
  assert.ok(g.answer(b.id)); g.judge(true);
  assert.equal(g.phase, 'reveal'); assert.deepEqual([a.score, b.score], [-1, 4]);
  g.reset();
});

test('herstart midden in een vraag komt uit op het scorebord', () => {
  const g = new Game([content]); g.join('A', 'b0'); g.toQuestion(4); g.next(); g.next();
  const h = new Game([content]); h.load(JSON.parse(JSON.stringify(g.save())));
  assert.equal(h.phase, 'scores'); assert.equal(h.qi, 3); h.next(); assert.equal(h.qi, 4);
  g.reset(); h.reset();
});

test('quizmaster kan goedkeuren en afkeuren, ook na de onthulling, zonder dubbel te tellen', () => {
  const g = new Game([content]); const a = g.join('A', 'b0'), b = g.join('B', 'b1');
  g.toQuestion(2); g.next(); g.next();
  g.answer(a.id, { artist: 'die van dat bed', title: '' }); g.answer(b.id, { artist: 'Vengaboys', title: 'Boom boom boom boom' });
  g.next(); assert.equal(g.phase, 'reveal'); assert.deepEqual([a.score, b.score], [0, 4]);
  g.verdict(a.id, true); g.verdict(a.id, true); assert.equal(a.score, 4);
  g.verdict(b.id, false); assert.equal(b.score, 0);
  g.verdict(b.id, null); assert.equal(b.score, 4);
  g.adjust(b.id, -1); g.verdict(a.id, null); assert.deepEqual([a.score, b.score], [0, 3]);
  g.reset();
});

test('goedkeuren bij inzet levert de inzet op', () => {
  const r = score(Q('q-origineel'), { a: { value: 0, at: 1 } }, { a: 5 }, { a: true });
  assert.equal(r.a.points, 5);
});

test('pauze zet de klok stil en weigert antwoorden', () => {
  let t = 1000; const g = new Game([content], { now: () => t }); const a = g.join('A', 'b0');
  g.toQuestion(4); g.next(); g.next(); assert.equal(g.phase, 'open');
  t += 5000; g.show('pauze'); t += 600000;
  assert.equal(g.view('tv').leftMs, 48000); assert.equal(g.answer(a.id, 1991), false);
  g.next(); assert.equal(g.screen, null); assert.equal(g.phase, 'open'); assert.equal(g.view('tv').leftMs, 48000);
  assert.ok(g.answer(a.id, 1991)); g.reset();
});

test('de vormgeving verklapt het decennium niet voordat het mag', () => {
  const g = new Game([content]); const p = g.join('Test', 'b0');
  const zie = (id, na) => {
    g.toQuestion(content.questions.findIndex(q => q.id === id)); if (g.phase === 'bumper') { assert.equal(g.view('player', p.id).era, 'nu'); g.next(); } if (g.phase === 'stake') g.next();
    const voor = g.view('player', p.id); assert.ok(!('jaar' in voor.q)); g.mediaStarted(); g.open(); g.lock(); g.reveal(); assert.equal(g.view('player', p.id).era, na); g.stopTimers(); return voor.era;
  };
  assert.equal(zie('q-stofzuiger', '80'), '80');
  assert.equal(zie('q-1991', '90'), 'nu');
  assert.equal(zie('q-hoes', '80'), 'nu');
  assert.equal(zie('q-origineel', '70'), '00');
});

test('elk jaar krijgt het juiste decennium', () => {
  assert.deepEqual([1948, 1957, 1960, 1969, 1970, 1986, 1999, 2004, 2009, 2010, 2019, 2020, 2026, undefined].map(era), ['50', '50', '60', '60', '70', '80', '90', '00', '00', '10', '10', '20', '20', 'nu']);
});

test('vragenpakket kiezen kan alleen in de wachtkamer en overleeft een herstart', () => {
  const twee = { ...content, id: 'twee', name: 'Twee', questions: content.questions.slice(0, 2) };
  const g = new Game([content, twee]); const a = g.join('A', 'b0');
  assert.equal(g.view('host').packs.length, 2); assert.ok(!('packs' in g.view('player', a.id)));
  g.choose('bestaat-niet'); assert.equal(g.view('host').pack, 'kerst-2026');
  g.choose('twee'); assert.equal(g.view('player', a.id).total, 2);
  g.toQuestion(1); g.choose('kerst-2026'); assert.equal(g.content.id, 'twee');
  g.go('scores'); const h = new Game([content, twee]); h.load(JSON.parse(JSON.stringify(g.save())));
  assert.deepEqual([h.content.id, h.qi, h.phase], ['twee', 1, 'scores']); h.next(); assert.equal(h.phase, 'podium');
  const weg = new Game([content]); weg.load(JSON.parse(JSON.stringify(g.save())));
  assert.deepEqual([weg.content.id, weg.phase, weg.active.length], ['kerst-2026', 'lobby', 1]);
  g.reset();
});

test('na het podium opnieuw beginnen: spelers blijven, punten op nul', () => {
  const g = new Game([content]); const a = g.join('A', 'b0'); g.toQuestion(0); a.score = 12; g.go('podium');
  g.reset(); assert.deepEqual([g.phase, g.active.length, a.score, g.view('player', a.id).era], ['lobby', 1, 0, 'nu']);
});

test('een tik die net na een wissel binnenkomt sluit de antwoorden niet', () => {
  let t = 1000; const g = new Game([content], { now: () => t }); g.join('A', 'b0');
  g.toQuestion(1); g.next(); if (g.phase === 'cue') g.next(); assert.equal(g.phase, 'lead');
  t += 9400; g.open(); t += 100; g.tap('lead', 1); g.tap('open', 1); assert.equal(g.phase, 'open');
  t += 700; g.tap('open', 1); assert.equal(g.phase, 'locked'); g.reset();
});

test('dubbele tik na een pauze sluit de antwoorden niet', () => {
  let t = 1000; const g = new Game([content], { now: () => t }); g.join('A', 'b0');
  g.toQuestion(4); g.next(); g.next(); t += 5000; g.show('pauze'); t += 60000;
  g.tap('open', 4); assert.equal(g.screen, null); t += 150; g.tap('open', 4); assert.equal(g.phase, 'open');
  t += 700; g.tap('open', 4); assert.equal(g.phase, 'locked'); g.reset();
});

test('een pakket met een vergeten veld valt op bij het starten', () => {
  check(content);
  const kapot = (id, wijzig) => { const q = structuredClone(Q(id)); wijzig(q); return () => check({ rounds: content.rounds, games: content.games, questions: [q] }); };
  assert.throws(kapot('q-volgorde', q => delete q.shuffle), /shuffle/);
  assert.throws(kapot('q-venga', q => delete q.accept.title), /accept.title/);
  assert.throws(kapot('q-hoes', q => { q.answer = 9; }), /answer/);
  assert.throws(kapot('q-1991', q => delete q.media.each), /each/);
  assert.throws(kapot('q-hoes', q => delete q.game), /game/);
});

test('elk nieuw spel krijgt eerst uitleg, hetzelfde spel nog eens niet', () => {
  const g = new Game([content]); const p = g.join('A', 'b0'); let vorig;
  content.questions.forEach((q, i) => {
    g.toQuestion(i); assert.equal(g.phase === 'bumper', q.game !== vorig, q.id); vorig = q.game;
    if (g.phase === 'bumper') { const b = g.view('player', p.id).bumper; assert.equal(b.uitleg, content.games[q.game].rule); assert.ok(b.titel && b.kop); }
  });
  g.reset();
});

test('wie zijn sessie kwijt is komt terug met dezelfde naam en kop, een ander niet', () => {
  const g = new Game([content]); const p = g.join('Anna', 'a.png');
  assert.equal(g.comeback('anna', 'a.png'), undefined); // nog verbonden
  p.online = false;
  assert.equal(g.comeback('anna', 'a.png'), p);
  assert.equal(g.comeback('Anna', 'b.png'), undefined);
});

test('spelers van een vorige quiz verdwijnen, wie net even weg is blijft', () => {
  let t = 10 * 3600e3; const g = new Game([content], { now: () => t });
  const a = g.join('Oud', 'a.png'), b = g.join('Net weg', 'b.png'); g.join('Online', 'c.png');
  Object.assign(a, { online: false, seen: t }); t += 3 * 3600e3; Object.assign(b, { online: false, seen: t - 60e3 });
  g.reset(); assert.deepEqual(g.active.map(p => p.name), ['Net weg', 'Online']);
  const d = JSON.parse(JSON.stringify(g.save()));
  const kort = new Game([content], { now: () => t + 60e3 }); kort.load(d); assert.equal(kort.players.size, 2);
  const lang = new Game([content], { now: () => t + 3 * 3600e3 }); lang.load(d); assert.equal(lang.players.size, 0);
});

test('herstart na een lange pauze: tijdens een quiz en op het podium blijven spelers en punten staan', () => {
  let t = 1e9; const now = () => t, g = new Game([content], { now });
  const a = g.join('Anna', 'b1'), b = g.join('Even weg', 'b2'); a.score = 12; Object.assign(b, { score: 7, online: false, seen: t });
  for (const [phase, qi] of [['scores', 4], ['open', 4], ['podium', 9]]) {
    Object.assign(g, { phase, qi }); const d = JSON.parse(JSON.stringify(g.save()));
    const h = new Game([content], { now: () => t + 5 * 3600e3 }); h.load(d);
    assert.deepEqual(h.active.map(p => p.score), [12, 7], phase);
    h.reset(); assert.equal(h.players.size, 0); // opnieuw beginnen ruimt wie weg is wel op
  }
});

test('op volgorde: pas dicht als alle platen geklonken hebben, ook als iedereen al antwoordde', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let nu = 1e6; const tik = ms => { nu += ms; t.mock.timers.tick(ms); };
  const g = new Game([content], { now: () => nu }), p = g.join('A', 'b0');
  g.toQuestion(5); while (g.phase !== 'open') g.next();
  tik(5000); g.answer(p.id, [0, 1, 2, 3]); assert.equal(g.phase, 'open');
  tik(30000); assert.equal(g.phase, 'open'); tik(1100); assert.equal(g.phase, 'locked');
  g.stopTimers();
});

test('de quizmaster ziet bij zing door ook de tekst', () => {
  const g = new Game([content]); g.toQuestion(1);
  assert.match(g.view('host').card.answer, /Grab a brush.*Chop Suey/); g.stopTimers();
});

/** De vraag op volgorde, net open, met twee spelers en een klok die we zelf verzetten. */
const volgorde = t => {
  let nu = 1e6; const tik = ms => { for (let x = 0; x < ms; x += 100) { nu += 100; t.mock.timers.tick(100); } };
  return { tik, start() { const g = new Game([content], { now: () => nu }), a = g.join('A', 'b0'), b = g.join('B', 'b1'); g.toQuestion(5); while (g.phase !== 'open') g.next(); return { g, a, b }; } };
};
const GOED = [0, 1, 2, 3];

test('wie halverwege terugkomt houdt de volle tijd', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { tik, start } = volgorde(t);
  { const { g, a, b } = start(); b.online = false; tik(10000); g.answer(a.id, GOED); tik(10000); b.online = true;
    tik(20000); assert.equal(g.phase, 'open'); g.answer(b.id, GOED); assert.equal(g.phase, 'locked'); }
  { const { g, a, b } = start(); b.online = false; g.answer(a.id, GOED); tik(20000); b.online = true; tik(47900); assert.equal(g.phase, 'open'); tik(600); assert.equal(g.phase, 'locked'); }
});

test('opnieuw afspelen: de platen tellen weer vanaf het begin, ook tijdens een pauze', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const { tik, start } = volgorde(t);
  { const { g, a, b } = start(); tik(15000); g.replay(); tik(5000); g.answer(a.id, GOED); g.answer(b.id, GOED);
    tik(30000); assert.equal(g.phase, 'open'); tik(1500); assert.equal(g.phase, 'locked'); }
  { const { g, a, b } = start(); g.answer(a.id, GOED); g.answer(b.id, GOED); tik(10000); g.show('pauze'); tik(5000); g.replay(); tik(5000); g.show(null);
    tik(35000); assert.equal(g.phase, 'open'); tik(1500); assert.equal(g.phase, 'locked'); }
  { const { g, a, b } = start(); tik(60000); g.replay(); g.answer(a.id, GOED); g.answer(b.id, GOED); tik(8500); assert.equal(g.phase, 'locked', 'nooit langer dan de klok'); }
});

test('geen nummer of clip komt in twee vragen terug, ook niet in een ander pakket', () => {
  const eerder = new Map();
  for (const p of packs) for (const q of p.questions) {
    const m = [q.media, q.reveal].filter(Boolean), van = new Set(m.flatMap(x => [x.yt, x.song, x.track, x.art, ...(x.tracks ?? [])]).filter(Boolean));
    for (const x of van) { assert.ok(!eerder.has(x), q.id + ' en ' + eerder.get(x) + ' gebruiken allebei ' + x); eerder.set(x, q.id); }
  }
});

test('elk pakket zegt voor welke genres en decennia het is', () => {
  for (const p of packs) assert.equal(p.soort, { '11-negentig': 'alle genres, jaren 90', '12-twintig': 'alle genres, jaren 20', '13-moerstaal': 'Nederlandstalig, alle decennia' }[p.id] ?? 'alle genres, alle decennia', p.id);
  assert.equal(soort({ genres: ['metal'], decennia: ['80', '90'] }), 'metal, jaren 80, 90');
  assert.throws(() => soort({ genres: 'alle' }), /decennia/); assert.throws(() => soort({ genres: [], decennia: 'alle' }), /genres/);
});

test('quizzen uit community en custom komen er vanzelf bij, ook met dezelfde bestandsnaam', async t => {
  const { mkdtemp, mkdir, rm, writeFile } = await import('node:fs/promises'), { tmpdir } = await import('node:os');
  const dir = await mkdtemp(path.join(tmpdir(), 'plaat-')); t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(loadAll(dir), /Geen speelbaar/);
  await writeFile(path.join(dir, 'package.json'), '{"type":"module"}');
  await writeFile(path.join(dir, 'spellen.js'), "export const rounds = { r: { title: 'R' } }, games = { g: { title: 'G', rule: 'Kies.' } };");
  const quiz = naam => `export { rounds, games } from '../spellen.js'; export const name = '${naam}', genres = 'alle', decennia = 'alle';
    export const questions = [{ id: 'a', round: 'r', game: 'g', type: 'choice', prompt: 'P', answerText: 'A', seconds: 9, options: ['A', 'B'], answer: 0 }];`;
  for (const m of ['packs', 'custom']) { await mkdir(path.join(dir, m)); await writeFile(path.join(dir, m, 'x.js'), quiz(m)); } // community ontbreekt
  await writeFile(path.join(dir, 'custom/kapot.js'), 'export const questions = ['); await writeFile(path.join(dir, 'custom/README.md'), 'uitleg');
  const fout = t.mock.method(console, 'error', () => {});
  assert.deepEqual((await loadAll(dir)).map(p => [p.id, p.name, p.soort]), [['x', 'packs', 'alle genres, alle decennia'], ['custom:x', 'custom', 'eigen quiz, alle genres, alle decennia']]);
  assert.match(fout.mock.calls[0].arguments[0], /custom.kapot\.js/);
  await mkdir(path.join(dir, 'community')); await writeFile(path.join(dir, 'community/x.js'), quiz('community'));
  assert.deepEqual((await loadAll(dir)).map(p => p.id), ['x', 'community:x', 'custom:x']);
});

test('een fout track-id houdt de fragmenten van andere quizzen niet tegen', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises'), { tmpdir } = await import('node:os'), { resolveTracks } = await import('../server/media.js');
  for (const id of ['abc', '123', 1.5, -5, 1e20, null]) { const q = structuredClone(Q('q-stofzuiger')); q.reveal.track = id; assert.throws(() => check({ ...content, questions: [q] }), /track-id/, String(id)); }
  const dir = await mkdtemp(path.join(tmpdir(), 'plaat-')); t.after(() => rm(dir, { recursive: true, force: true })); t.mock.method(console, 'warn', () => {});
  const vraag = ids => ids.map(track => ({ media: { track } })), ids = Array.from({ length: 150 }, (_, i) => i + 1); let keer = 0;
  t.mock.method(globalThis, 'fetch', async url => { // zoals Apple: één ongeldig id en de hele portie geeft 400
    keer++; const l = new URL(url).searchParams.get('id').split(',').map(Number); if (l.includes(13)) return new Response('{}', { status: 400 });
    return Response.json({ results: l.filter(i => i !== 14).map(i => ({ trackId: i, previewUrl: 'x', artworkUrl100: 'x', artistName: 'A', trackName: 'T' })) });
  });
  const onbekend = new Set(), c = await resolveTracks(vraag(ids), path.join(dir, 'a.json'), onbekend);
  assert.deepEqual(ids.filter(i => !c[i]), [13, 14]); assert.equal(onbekend.size, 0); assert.ok(keer < 20, keer + ' keer');
  for (const antwoord of [async () => { throw new Error('geen internet'); }, async () => new Response('', { status: 403 })]) {
    keer = 0; globalThis.fetch.mock.mockImplementation(async () => { keer++; return antwoord(); }); const o = new Set();
    await resolveTracks(vraag(ids), path.join(dir, 'b.json'), o); assert.deepEqual([o.size, keer], [150, 2], 'niet nagekeken, en niet blijven proberen');
  }
});

test('het id van een quiz komt uit de map en de bestandsnaam', () => {
  assert.deepEqual(['content/custom/x.js', 'C:\\quiz\\content\\community\\x.js', '/a/content/packs/7-ruimte.js', '7-ruimte', 'custom:x', ''].map(packId), ['custom:x', 'community:x', '7-ruimte', '7-ruimte', 'custom:x', '']);
});

test('de controle vindt vergissingen in een quiz', () => {
  const v = packs.flatMap(p => p.questions), vind = game => structuredClone(v.find(q => q.game === game));
  assert.deepEqual(v.flatMap(q => letOp(q).filter(t => !t.startsWith('geen story')).map(t => q.id + ': ' + t)), [], 'de vaste quizzen zijn in orde');
  const c = vind('clip'); c.media.muted = false; c.options[1] = c.options[0]; assert.equal(letOp(c).length, 2);
  const o = vind('volgorde'); o.items.reverse(); o.shuffle = [0, 1, 2, 3]; o.jaar = 1980; assert.equal(letOp(o).length, 3);
  const z = vind('zingdoor'); z.lead += 2; delete z.reveal.track; assert.equal(letOp(z).length, 2);
});

test('elke kaart heeft een eigen tekening', async () => {
  const { readFile } = await import('node:fs/promises'), bron = await readFile(path.join(import.meta.dirname, '../public/tv/icons.js'), 'utf8');
  for (const p of packs) for (const q of p.questions) for (const c of q.cards ?? []) assert.match(bron, new RegExp('^  ' + c.icon + ':', 'm'), q.id + ': ' + c.icon);
});

// ---- zonder quizmaster
/** Een quiz zonder quizmaster met een klok die we zelf verzetten. */
const zelf = (t, namen = ['A', 'B']) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let nu = 1e6; const events = [];
  const g = new Game(packs, { now: () => nu, onEvent: e => events.push(e) }), tik = ms => { for (let x = 0; x < ms; x += 50) { nu += 50; t.mock.timers.tick(50); } };
  g.choose('kerst-2026'); g.setAuto(true); const spelers = namen.map((n, i) => g.join(n, 'b' + i));
  const tot = (fase, max = 200000) => { for (let x = 0; x < max && g.phase !== fase; x += 50) tik(50); assert.equal(g.phase, fase); };
  return { g, tik, tot, events, spelers, begin() { for (const p of spelers) g.setReady(p.id, true); tot('opener'); } };
};

test('zonder quizmaster begint de quiz pas als iedereen klaar is', t => {
  const { g, tik, spelers: [a, b] } = zelf(t);
  g.setReady(a.id, true); tik(60000); assert.equal(g.phase, 'lobby');
  g.tap('lobby', -1); assert.equal(g.phase, 'lobby'); // ook niet met de spatiebalk
  g.setReady(b.id, true); tik(3000); assert.ok(g.view('player', a.id).dueMs <= 5000);
  g.setReady(b.id, false); tik(60000); assert.equal(g.phase, 'lobby');
  g.setReady(b.id, true); tik(3000); const c = g.join('C', 'b5'); tik(60000); assert.equal(g.phase, 'lobby'); // net binnen telt ook mee
  c.online = false; g.presence(); tik(3000); assert.equal(g.phase, 'lobby');
  g.choose('1-vinyl'); tik(60000); assert.equal(g.phase, 'lobby'); // andere quiz: opnieuw ja zeggen
  g.setReady(a.id, true); g.setReady(b.id, true); tik(8100); assert.equal(g.phase, 'opener'); g.stopTimers();
});

test('zonder quizmaster loopt de hele quiz vanzelf door, met een weetje na elk antwoord', t => {
  const { g, tik, spelers: [a, b], begin } = zelf(t); begin();
  const weetjes = [], gezien = new Set();
  for (let x = 0; x < 3e6 && g.phase !== 'podium'; x += 500) {
    tik(500); gezien.add(g.phase); const v = g.view('player', a.id);
    if (g.phase === 'weetje') { assert.equal(v.q.story, g.q.story); if (weetjes.at(-1) !== g.q.id) weetjes.push(g.q.id); }
    else assert.ok(!JSON.stringify(v).includes('"story"'), g.phase);
  }
  assert.equal(g.phase, 'podium'); assert.deepEqual(weetjes, content.questions.filter(q => q.story).map(q => q.id));
  for (const f of ['bumper', 'stake', 'open', 'locked', 'reveal', 'scores']) assert.ok(gezien.has(f), f);
  g.setReady(a.id, true); tik(20000); assert.equal(g.phase, 'podium');
  g.setReady(b.id, true); assert.deepEqual([g.phase, g.auto, a.score], ['lobby', true, 0]); tik(20000); assert.equal(g.phase, 'lobby'); g.stopTimers();
});

test('met quizmaster gaat niets vanzelf en is er geen weetje of pauzeknop', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = new Game([content]), p = g.join('A', 'b0');
  g.setReady(p.id, true); t.mock.timers.tick(60000); assert.equal(g.phase, 'lobby');
  g.toQuestion(0); t.mock.timers.tick(600000); assert.equal(g.phase, 'bumper'); g.pause(p.id, true); assert.equal(g.screen, null);
  g.go('reveal'); assert.equal(g.view('host').hierna, 'vraag'); g.next(); assert.deepEqual([g.phase, g.qi], ['bumper', 1]); g.stopTimers();
});

test('de stand komt alleen aan het eind van een ronde, en na de laatste vraag volgt het podium', () => {
  const g = new Game([content]), a = g.join('A', 'b0'), b = g.join('B', 'b1'), stand = [], qs = content.questions;
  for (let i = 0; i < qs.length; i++) {
    g.toQuestion(i); if (i === 1) { a.score = 5; assert.equal(a.prevRank, 1); } g.go('reveal'); const h = g.view('host').hierna; g.next();
    assert.equal(h, { scores: 'stand', podium: 'podium' }[g.phase] ?? 'vraag', qs[i].id); if (g.phase === 'scores') stand.push(i);
  }
  assert.deepEqual(stand, qs.flatMap((q, i) => qs[i + 1] && qs[i + 1].round !== q.round ? [i] : [])); assert.equal(g.phase, 'podium');
  g.reset(); g.toQuestion(0); b.score = 3; g.toQuestion(1); assert.equal(b.prevRank, 1); g.go('scores'); g.toQuestion(2); assert.deepEqual([a.prevRank, b.prevRank], [2, 1]); g.reset(); // plek telt vanaf de vorige stand
});

test('een speler kan de stand op tv zetten, en iedereen kan weer verder spelen', t => {
  const { g, tik, tot, spelers: [a, b], begin } = zelf(t); g.pause(a.id, true, 'stand'); assert.equal(g.screen, null);
  begin(); g.pause(a.id, true, 'stand'); assert.equal(g.screen, null); tot('open'); const over = g.view('tv').leftMs;
  g.pause(a.id, true, 'stand'); g.pause(b.id, true); assert.deepEqual([g.screen, g.view('tv').pausedBy], ['stand', 'A']);
  tik(600000); g.stop(b.id); assert.deepEqual([g.phase, g.view('tv').leftMs, g.answer(a.id, 1)], ['open', over, false]);
  g.pause(b.id, false); assert.deepEqual([g.screen, g.phase, g.view('tv').leftMs], [null, 'open', over]); g.stopTimers();
  const h = new Game([content]), c = h.join('C', 'b0'); h.toQuestion(0); h.pause(c.id, true, 'stand'); assert.equal(h.screen, null); h.reset(); // met quizmaster niet
});

test('de quizmaster kan de vorige vraag nog verbeteren, ook op het podium', () => {
  const g = new Game([content]), a = g.join('A', 'b0'); g.toQuestion(2); g.next(); g.next(); g.answer(a.id, { artist: 'die van dat bed', title: '' });
  g.go('locked'); g.next(); assert.ok(!g.view('host').vorige); g.toQuestion(4); assert.equal(g.view('host').vorige.zei[a.id], 'die van dat bed');
  g.verdict(a.id, true, 2); g.verdict(a.id, true, 2); assert.equal(a.score, 4); g.verdict(a.id, null, 2); assert.equal(a.score, 0); g.verdict(a.id, true, 1); assert.equal(a.score, 0);
  assert.ok(!('vorige' in g.view('player', a.id)) && !('vorige' in g.view('tv')));
  const i = content.questions.length - 1; g.toQuestion(i); g.cue(); g.mediaStarted(); g.open(); g.answer(a.id, (content.questions[i].answer + 1) % 4); g.go('locked'); g.next(); const fout = a.score;
  g.next(); assert.equal(g.phase, 'podium'); g.verdict(a.id, true); assert.ok(a.score > fout); const goed = a.score; g.verdict(a.id, true); assert.equal(a.score, goed); g.verdict(a.id, null); assert.equal(a.score, fout); g.reset(); assert.equal(g.vorige, null);
});

test('wie als eerste binnen was kiest het pakket, en is die weg dan de volgende', () => {
  const g = new Game(packs), a = g.join('A', 'b0'), b = g.join('B', 'b1'); g.setAuto(true);
  assert.deepEqual([g.kiezer, g.view('player', b.id).kiezer], [a.id, a.id]); a.online = false; assert.equal(g.kiezer, b.id); a.online = true; assert.equal(g.kiezer, a.id); g.stopTimers();
});

test('het weetje bij op volgorde gaat over de plaat die je dan hoort', () => {
  for (const p of packs) for (const q of p.questions) if (q.type === 'order' && q.story) {
    const i = q.shuffle[q.media.tracks.indexOf(q.reveal.track)]; assert.ok(q.items[i], q.id);
    assert.ok([q.items[i].label, q.items[i].sub].some(x => q.story.includes(x)), q.id + ': ' + q.items[i].label);
  }
});

test('iedereen kan pauzeren en verder spelen, en de rest van de stap blijft staan', t => {
  const { g, tik, tot, spelers: [a, b], begin } = zelf(t); begin(); tot('reveal');
  tik(5000); g.pause(a.id, true); g.pause(b.id, true); assert.deepEqual([g.screen, g.view('tv').pausedBy], ['pauze', 'A']); // twee keer pauze is geen verder
  tik(600000); assert.equal(g.phase, 'reveal');
  g.pause(b.id, false); assert.equal(g.screen, null); tik(2500); assert.equal(g.phase, 'reveal'); tik(1000); assert.equal(g.phase, 'weetje'); g.stopTimers();
});

test('een pauze in de wachtkamer kan een speler ook beëindigen', t => {
  const { g, spelers: [a] } = zelf(t); g.show('pauze'); g.pause(a.id, false); assert.equal(g.screen, null);
  g.pause(a.id, true); assert.equal(g.screen, null); // zelf pauzeren kan daar niet
});

test('halverwege of op het podium alsnog zonder quizmaster verder, met behoud van punten', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const g = new Game([content]), a = g.join('A', 'b0');
  g.toQuestion(0); g.go('scores'); a.score = 7; g.setAuto(true); t.mock.timers.tick(8100); assert.deepEqual([g.auto, g.qi, a.score], [true, 1, 7]);
  g.setAuto(false); assert.equal(g.auto, true);
  const h = new Game([content]), b = h.join('B', 'b0'); h.go('podium'); b.score = 5; h.setAuto(true); assert.deepEqual([h.phase, b.score, h.view('player', b.id).klaar.van], ['podium', 5, 1]);
  const k = new Game([content]); k.join('C', 'b0').online = false; k.go('scores'); k.setAuto(true); assert.equal(k.screen, 'pauze'); // nog niemand terug na een herstart
  g.stopTimers(); h.stopTimers(); k.stopTimers();
});

test('wie bij het podium even wegvalt, wist de uitslag niet', t => {
  const { g, tik, spelers: [a, b] } = zelf(t); g.go('podium'); a.score = 9; g.setReady(a.id, true);
  b.online = false; g.presence(); tik(20000); assert.deepEqual([g.phase, a.score], ['podium', 9]);
  b.online = true; g.presence(); tik(60000); assert.equal(g.phase, 'podium');
  b.online = false; g.presence(); tik(31000); assert.equal(g.phase, 'lobby'); g.stopTimers();
});

test('terug naar met quizmaster kan in de wachtkamer en op het podium', t => {
  const { g, tik, spelers: [a, b] } = zelf(t); g.setAuto(false); assert.equal(g.auto, false); g.setAuto(true);
  g.go('podium'); a.score = 9; g.setReady(a.id, true); b.online = false; g.presence(); g.setAuto(false);
  tik(60000); assert.deepEqual([g.auto, g.phase, a.score], [false, 'podium', 9]); g.reset(); assert.equal(g.auto, false);
});

test('een speler kan de quiz stoppen, alleen vanuit de pauze en zonder quizmaster', t => {
  const { g, tik, tot, spelers: [a, b], begin } = zelf(t); begin(); tot('reveal'); a.score = 5;
  g.stop(a.id); assert.equal(g.phase, 'reveal');
  g.pause(b.id, true); g.stop('onbekend'); assert.equal(g.phase, 'reveal'); g.stop(a.id);
  assert.deepEqual([g.phase, g.screen, a.score, g.active.length], ['lobby', null, 0, 2]); tik(60000); assert.equal(g.phase, 'lobby');
  const h = new Game([content]), c = h.join('C', 'b0'); h.go('scores'); h.show('pauze'); h.stop(c.id); assert.equal(h.phase, 'scores'); h.stopTimers();
});

test('geen spelregels als weetje', () => {
  for (const p of packs) for (const q of p.questions) assert.doesNotMatch(q.story ?? '', /bonuspunt|goede plek is/, q.id);
});

test('zonder quizmaster typt wie drukt het antwoord', t => {
  const { g, tik, tot, events, spelers: [a, b], begin } = zelf(t), i = content.questions.findIndex(q => q.type === 'buzzer');
  begin(); const start = () => { g.toQuestion(i); tot('open'); a.score = b.score = 0; };
  start(); assert.match(g.view('tv').q.id, /countdown/);
  g.answer(a.id, 1); assert.equal(g.phase, 'buzzed'); g.answer(b.id, { artist: 'Europe', title: 'The Final Countdown' }); assert.equal(g.phase, 'buzzed'); // niet jouw beurt
  g.answer(a.id, { artist: 'Europe', title: 'Carrie' }); assert.deepEqual([g.phase, events.at(-1).zei], ['open', 'Europe, Carrie']);
  assert.equal(g.answer(a.id, 1), false);
  g.answer(b.id, 1); g.answer(b.id, { artist: 'europe', title: 'final countdwn' }); assert.equal(g.phase, 'reveal'); assert.deepEqual([a.score, b.score], [-1, 4]);
  start(); g.answer(a.id, 1); tik(31000); assert.deepEqual([g.phase, g.results[a.id].points], ['open', -1]); // te laat is ook fout
  start(); g.answer(a.id, 1); a.online = false; g.presence(); tik(31000); assert.deepEqual([g.phase, g.results], ['open', null]); g.stopTimers();
});

test('zonder quizmaster ziet de afstandsbediening geen antwoorden vooraf', t => {
  const { g, tot, spelers: [a], begin } = zelf(t), dicht = () => { const v = JSON.stringify(g.view('host')); assert.ok(!/answerText|"story"|"answer":/.test(v), g.phase); assert.ok(!v.includes(content.questions[1].prompt)); };
  dicht(); begin(); dicht(); tot('open'); g.answer(a.id, 1); dicht(); tot('reveal'); assert.ok(g.view('host').card.answer); g.stopTimers();
});

test('zonder quizmaster wacht de quiz als iedereen weg is, en na een herstart', t => {
  const { g, tik, tot, spelers: [a, b], begin } = zelf(t); begin(); tot('reveal');
  for (const p of [a, b]) { p.online = false; g.presence(); } tik(600000); assert.deepEqual([g.phase, g.screen], ['reveal', 'pauze']);
  const h = new Game(packs); h.load(JSON.parse(JSON.stringify(g.save()))); assert.deepEqual([h.auto, h.phase, h.screen], [true, 'scores', 'pauze']);
  t.mock.timers.tick(60000); assert.equal(h.phase, 'scores'); h.pause(a.id, false); t.mock.timers.tick(8100); assert.notEqual(h.phase, 'scores'); g.stopTimers(); h.stopTimers();
});

test('keuzes worden per keer gehusseld, en het goede antwoord schuift mee', () => {
  const q = packs.find(p => p.id === '1-vinyl').questions.find(x => x.options), goed = q.options[q.answer], plekken = new Set();
  for (let i = 0; i < 300; i++) { const h = hussel(q); assert.equal(h.options[h.answer], goed); assert.deepEqual([...h.options].sort(), [...q.options].sort()); plekken.add(h.answer); }
  assert.equal(plekken.size, 4); assert.equal(q.options[q.answer], goed, 'het pakket zelf blijft zoals het is');
  for (const p of packs) for (const x of p.questions.filter(x => !x.options)) assert.equal(hussel(x), x);

  const g = new Game([packs.find(p => p.id === '1-vinyl')], { husselen: true }), a = g.join('A', 'b0'), b = g.join('B', 'b1');
  const i = g.content.questions.findIndex(x => x.type === 'choice' && !x.stake), echt = g.content.questions[i];
  g.toQuestion(i); g.cue(); g.mediaStarted(); g.open();
  const tv = g.view('tv').q.options, plek = tv.indexOf(echt.options[echt.answer]);
  assert.deepEqual(g.view('player', a.id).q.options, tv, 'tv en telefoon tonen dezelfde volgorde');
  g.answer(a.id, plek); g.answer(b.id, (plek + 1) % 4); g.go('locked'); g.next();
  assert.deepEqual([g.view('tv').q.answer, g.results[a.id].ok, g.results[b.id].ok], [plek, true, false]);
  g.toQuestion(i + 1); assert.equal(g.klaarVraag.q.options[plek], echt.options[echt.answer], 'verbeteren achteraf gebruikt de gespeelde volgorde');
  g.reset(); assert.equal(g.q, undefined); g.stopTimers();
});

test('opnieuw naar dezelfde vraag houdt de volgorde: de tv heeft die al in beeld', () => {
  const pak = packs.find(p => p.id === '1-vinyl'), i = pak.questions.findIndex(x => x.type === 'choice' && !x.stake), g = new Game([pak], { husselen: true });
  const volgorde = () => { g.toQuestion(i); return g.q.options.join('|'); }, eerst = volgorde();
  for (let n = 0; n < 50; n++) assert.equal(volgorde(), eerst);
  const nieuw = new Set(); for (let n = 0; n < 50; n++) { g.reset(); nieuw.add(volgorde()); }
  assert.ok(nieuw.size > 1, 'een nieuwe quiz husselt wel opnieuw'); g.stopTimers();
});
