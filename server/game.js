import { randomBytes, randomInt } from 'node:crypto';
import { score, clean, matchBoth, cardsOpen, cardStep } from './scoring.js';

/** Jaartal naar vormgeving. Alles zonder jaar krijgt het eigen gezicht van de show. */
export const era = y => !y || y >= 2030 ? 'nu' : y < 1960 ? '50' : y < 1970 ? '60' : String(Math.floor(y / 10) % 10) + '0';

const LIVE = ['cue', 'lead', 'open', 'buzzed', 'locked', 'reveal', 'weetje', 'scores'];
const AFTELLEN = 8000, TYPEN = 30000, WEG = 30000; // zonder quizmaster: aftellen in de wachtkamer, tijd om te typen na het drukken, en wachten op wie bij het podium wegvalt

/** Zet de keuzes in een willekeurige volgorde: anders is een patroon in het pakket te raden, en staat het antwoord een volgende keer op dezelfde plek. */
export function hussel(q, kies = randomInt) {
  if (!q.options) return q;
  const l = q.options.map((_, i) => i);
  for (let i = l.length - 1; i > 0; i--) { const j = kies(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
  return { ...q, options: l.map(i => q.options[i]), answer: l.indexOf(q.answer) };
}

/**
 * Spelverloop:
 * lobby > opener > [bumper] > [stake] > cue (media laadt) > lead (fragment) > open > locked > reveal > [weetje] > [scores, alleen aan het eind van een ronde] > ... > podium
 * Zonder quizmaster (auto) zet plan() zelf elke volgende stap, en begint de quiz zodra iedereen op Klaar heeft getikt.
 */
export class Game {
  constructor(packs, { onChange = () => {}, onEvent = () => {}, now = Date.now, husselen = false } = {}) {
    Object.assign(this, { packs, content: packs[0], onChange, onEvent, now, husselen });
    this.players = new Map(); this.auto = false; this.ready = new Set(); this.pausedBy = null;
    this.reset();
  }

  reset() {
    this.stopTimers();
    this.phase = 'lobby'; this.qi = -1; this.gespeeld = null; this.screen = null; this.vorige = null; this.ready.clear();
    this.clearQuestion();
    this.prune();
    for (const p of this.players.values()) { p.score = 0; p.prevRank = null; }
  }
  /** Wie al meer dan twee uur weg is, hoort bij een vorige quiz (of een test) en houdt geen naam en kop meer bezet. */
  prune() { for (const p of this.active) if (!p.online && this.now() - (p.seen ?? this.now()) > 2 * 3600e3) this.players.delete(p.id); }
  /** Ander vragenpakket; alleen in de wachtkamer, dus nooit midden in een quiz. */
  choose(id) {
    const p = this.packs.find(x => x.id === id);
    if (p && this.phase === 'lobby' && p !== this.content) { this.content = p; this.again(); }
  }

  // ---- zonder quizmaster
  /** Met of zonder quizmaster. Loopt er al een quiz, dan kan die nog zonder quizmaster verder, met behoud van punten; terug kan in de wachtkamer en op het podium. */
  setAuto(on) {
    if (this.auto === !!on || (!on && !['lobby', 'podium'].includes(this.phase))) return;
    this.auto = !!on;
    if (!on || this.phase === 'lobby') return this.again();
    this.plan(); this.presence();
  }
  /** Er is iets veranderd aan de quiz zelf: iedereen moet opnieuw ja zeggen. */
  again() { this.ready.clear(); this.stopTimers(); this.changed(); }
  setReady(id, on) {
    if (!this.auto || !['lobby', 'podium'].includes(this.phase) || !this.players.has(id)) return;
    if (on) this.ready.add(id); else this.ready.delete(id);
    this.check(); this.changed();
  }
  get online() { return this.active.filter(p => p.online); }
  /** Wie als eerste binnenkwam, kiest zonder quizmaster het vragenpakket. Is die weg, dan de volgende. */
  get kiezer() { return this.online[0]?.id ?? null; }
  /** Is iedereen die er is klaar? In de wachtkamer tellen we dan af, na het podium gaan we terug naar de wachtkamer. */
  check(weg = false) {
    if (!this.auto || !['lobby', 'podium'].includes(this.phase)) return;
    const ok = this.online.length > 0 && this.online.every(p => this.ready.has(p.id));
    if (!ok) this.stopTimers();
    else if (this.phase === 'podium' && !weg) this.reset();
    else if (this.phase === 'podium') { if (!this.due) this.after(WEG, () => { this.reset(); this.changed(); }); } // iemand viel weg: niet meteen de uitslag wissen
    else if (!this.due) this.after(AFTELLEN, () => this.go('opener'));
  }
  /** Iemand kwam binnen of viel weg. Is er niemand meer, dan wacht de quiz. */
  presence() {
    this.check(true);
    if (this.auto && !this.online.length && !this.screen && !['lobby', 'podium'].includes(this.phase)) return this.show('pauze');
    this.changed();
  }
  /** De knoppen van een speler: pauze, of even de stand op tv. Iedereen mag daarna weer verder spelen. */
  pause(id, on, screen = 'pauze') {
    const p = this.players.get(id); if (!p || !this.auto) return;
    const niet = screen === 'stand' ? ['lobby', 'opener', 'scores', 'podium'] : ['lobby', 'podium'];
    if (on && !this.screen && !niet.includes(this.phase)) this.show(screen, p.name); else if (!on && ['pauze', 'stand'].includes(this.screen)) this.show(null);
  }
  /** Een speler stopt de quiz vanuit de pauze: iedereen terug naar de wachtkamer, punten op nul. */
  stop(id) {
    if (!this.players.has(id) || !this.auto || this.screen !== 'pauze' || this.phase === 'lobby') return;
    this.reset(); this.changed();
  }
  /** Hoe lang elke stap duurt als er niemand op 'verder' drukt. De andere stappen hebben al hun eigen klok. */
  plan() {
    if (!this.auto) return;
    if (this.phase === 'buzzed') return this.after(TYPEN, () => this.judge(this.players.get(this.buzzed)?.online ? false : null));
    const n = this.active.length, lees = t => t.length * 75; // rustig leestempo, in ms
    const ms = {
      opener: () => 10000 + n * 1000 * Math.max(.75, Math.min(1.7, 16 / Math.max(1, n))), // de tv stelt iedereen voor
      bumper: () => 5000 + lees(this.bumper().uitleg), stake: () => 30000, locked: () => 2000,
      reveal: () => ['choice', 'cover', 'buzzer'].includes(this.q.type) ? 8000 : 11000,
      weetje: () => 5000 + lees(this.q.story), scores: () => 8000,
    }[this.phase]?.();
    if (ms) this.after(ms, () => this.next());
  }
  clearQuestion() {
    Object.assign(this, { answers: {}, stakes: {}, verdicts: {}, results: null, openedAt: 0, closesAt: 0, heardFrom: 0, buzzed: null, buzzOut: [], left: 0, mediaRun: 0, settled: null });
  }
  stopTimers() { clearTimeout(this.timer); clearTimeout(this.cards); this.due = null; }
  /** Timer die een pauze overleeft. */
  after(ms, fn) { clearTimeout(this.timer); this.due = { at: (this.screen ? this.frozenAt : this.now()) + ms, fn }; if (!this.screen) this.timer = setTimeout(() => { this.due = null; fn(); }, ms); }

  // ---- scherm van de quizmaster: zolang er één openstaat, staat het hele spel stil
  show(screen, by = null) {
    if (![null, 'pauze', 'stand', 'code', 'stil'].includes(screen) || screen === this.screen) return;
    const was = this.screen; this.screen = screen; this.pausedBy = by;
    if (!was) { this.frozenAt = this.now(); clearTimeout(this.timer); clearTimeout(this.cards); }
    if (!screen) {
      this.since = this.now(); // een dubbele tik op 'speel verder' mag niet meteen de volgende stap zetten
      const gone = this.now() - this.frozenAt;
      if (this.phase === 'open') { this.openedAt += gone; this.closesAt += gone; this.heardFrom += gone; }
      if (this.due) this.after(Math.max(0, this.due.at - this.frozenAt), this.due.fn);
      if (this.phase === 'open' && this.q.type === 'memory') this.cardTimer();
    }
    this.changed();
  }

  /** De vraag zoals hij nu gespeeld wordt, dus met gehusselde keuzes. Na een herstart is er nog geen gespeelde vraag. */
  get q() { return this.gespeeld?.qi === this.qi ? this.gespeeld.q : this.content.questions[this.qi]; }
  get active() { return [...this.players.values()]; }

  // ---- spelers
  join(name, avatar) {
    const p = { id: randomBytes(6).toString('hex'), token: randomBytes(18).toString('base64url'), name, avatar, score: 0, online: true, prevRank: null };
    this.players.set(p.id, p);
    this.onEvent({ e: 'join', id: p.id }); this.check();
    this.changed();
    return p;
  }
  /** Zelfde naam en zelfde kop als iemand die weg is: dat is diezelfde speler, in een andere browser. */
  comeback(name, avatar) { return this.active.find(p => !p.online && p.avatar === avatar && p.name.toLowerCase() === name.toLowerCase()); }
  byToken(t) { return t && this.active.find(p => p.token === t); }
  kick(id) {
    this.players.delete(id); delete this.answers[id]; delete this.stakes[id]; this.ready.delete(id); this.check(true);
    if (this.buzzed === id) this.judge(null); else this.changed();
  }
  adjust(id, d) { const p = this.players.get(id); if (p && Number.isInteger(d) && d && Math.abs(d) <= 10) { p.score += d; this.onEvent({ e: 'adjust', id, d }); this.changed(); } }

  /** De vraag die al is uitgerekend en van het scherm is: die mag de quizmaster nog verbeteren tot de volgende is onthuld. */
  get klaarVraag() { const v = this.phase === 'podium' ? this.settled && { ...this.stukken(), qi: this.qi } : ['reveal', 'weetje', 'scores'].includes(this.phase) ? null : this.vorige; return v && v.q.type !== 'buzzer' ? v : null; }
  stukken() { const { q, answers, stakes, verdicts, results, settled } = this; return { q, answers, stakes, verdicts, results, settled }; }

  /** Quizmaster keurt een antwoord goed (true), af (false) of laat de computer weer beslissen (null). Mag ook ná de onthulling, en nog bij de vorige vraag. */
  verdict(id, ok, qi = this.qi) {
    const v = this.klaarVraag;
    if (v && v.qi === qi && this.players.has(id)) {
      if (ok === null) delete v.verdicts[id]; else v.verdicts[id] = !!ok;
      this.settle(v); if (this.phase === 'podium') Object.assign(this, { results: v.results, settled: v.settled });
      return this.changed();
    }
    if (qi !== this.qi) return;
    if (!this.q || this.q.type === 'buzzer' || !this.players.has(id) || !['open', 'locked', 'reveal', 'weetje', 'scores'].includes(this.phase)) return;
    if (ok === null) delete this.verdicts[id]; else this.verdicts[id] = !!ok;
    if (['reveal', 'weetje', 'scores'].includes(this.phase)) this.settle();
    this.changed();
  }
  /** Rekent de vraag (opnieuw) uit en verwerkt alleen het verschil met wat al is bijgeschreven. */
  settle(v = this) {
    const old = v.settled ?? {};
    if (v.q.type === 'buzzer') v.results ??= {};
    else v.results = score(v.q, v.answers, v.stakes, v.verdicts);
    for (const p of this.active) p.score += (v.results[p.id]?.points ?? 0) - (old[p.id] ?? 0);
    v.settled = Object.fromEntries(Object.entries(v.results).map(([id, r]) => [id, r.points]));
  }

  ranking() {
    let rank = 0, last = null;
    return this.active.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
      .map((p, i) => { if (p.score !== last) { rank = i + 1; last = p.score; } return { id: p.id, rank, score: p.score }; });
  }

  // ---- verloop
  changed() { this.onChange(); }
  go(phase) { this.stopTimers(); this.phase = phase; this.since = this.now(); if (['opener', 'podium'].includes(phase)) this.ready.clear(); this.plan(); this.changed(); }
  /** Een tik vlak na een wissel was voor de vorige knop bedoeld (dubbele tik, of de antwoorden gingen net vanzelf open). */
  tap(phase, qi) { if (this.auto && phase === 'lobby' && !this.screen) return; /* begint pas als iedereen klaar is */ if (phase === this.phase && qi === this.qi && (this.screen || this.now() - (this.since ?? 0) >= 700)) this.next(); }

  next() {
    if (this.screen) return this.show(null);
    switch (this.phase) {
      case 'lobby': return this.go('opener');
      case 'opener': return this.toQuestion(0);
      case 'bumper': return this.q.stake ? this.go('stake') : this.cue();
      case 'stake': return this.cue();
      case 'cue': return this.mediaStarted();
      case 'lead': return this.open();
      case 'open': return this.lock();
      case 'buzzed': return; // eerst goed of fout
      case 'locked': return this.reveal();
      case 'reveal': return this.auto && this.q.story ? this.go('weetje') : this.verder();
      case 'weetje': return this.verder();
      case 'scores': return this.volgende ? this.toQuestion(this.qi + 1) : this.go('podium');
    }
  }

  get volgende() { return this.content.questions[this.qi + 1]; }
  /** De stand komt aan het eind van een ronde. Na de laatste vraag gaan we meteen naar het podium: anders is de winnaar al verklapt. */
  verder() {
    const n = this.volgende;
    if (n && n.round !== this.q.round) this.go('scores'); else if (n) this.toQuestion(this.qi + 1); else this.go('podium');
  }

  toQuestion(i) {
    if (!this.content.questions[i]) return;
    const prev = this.q;
    if (!prev || this.phase === 'scores') for (const r of this.ranking()) this.players.get(r.id).prevRank = r.rank; // plek bij de vorige stand: daar begint de volgende
    this.vorige = this.settled && i !== this.qi ? { ...this.stukken(), qi: this.qi } : null;
    if (this.gespeeld?.qi !== i) this.gespeeld = this.husselen ? { qi: i, q: hussel(this.content.questions[i]) } : null; // dezelfde vraag opnieuw: de tv heeft deze volgorde al in beeld
    this.qi = i; this.screen = null; this.clearQuestion();
    if (!prev || prev.round !== this.q.round || prev.game !== this.q.game) return this.go('bumper'); // elk nieuw spel krijgt eerst uitleg
    if (this.q.stake) this.go('stake'); else this.cue();
  }

  /** Een nieuwe ronde heet naar de ronde, een volgend spel in dezelfde ronde naar het spel zelf; de uitleg is altijd die van het spel. */
  bumper() {
    const { rounds, games, questions } = this.content, q = this.q, uitleg = (this.auto && games[q.game].ruleZelf) || games[q.game].rule, nr = 'Ronde ' + ([...new Set(questions.map(x => x.round))].indexOf(q.round) + 1);
    const nieuw = questions.findIndex(x => x.round === q.round) === this.qi, spel = games[q.game];
    return nieuw ? { kop: nr, titel: rounds[q.round].title, uitleg } : { kop: nr + ': ' + rounds[q.round].title, titel: spel.title, uitleg };
  }

  cue() {
    if (this.q.stake) for (const p of this.active) if (p.online) this.stakes[p.id] ??= 1; // niet gekozen = laagste inzet; wie weg is speelt niet mee
    this.go('cue');
    this.after(16000, () => this.mediaStarted()); // tv meldt zich niet: toch door
  }
  mediaStarted() {
    if (this.phase !== 'cue' || this.screen) return;
    if (!this.q.lead) return this.open();
    this.go('lead');
    this.after(this.q.lead * 1000, () => this.open());
  }
  open() {
    if (this.phase !== 'lead' && this.phase !== 'cue') return;
    this.openedAt = this.heardFrom = this.now(); this.closesAt = this.openedAt + this.q.seconds * 1000;
    this.go('open');
    this.arm(this.q.seconds * 1000);
  }
  arm(ms) {
    this.after(ms + 350, () => this.lock()); // klein beetje genade voor trage wifi
    if (this.q.type === 'memory') this.cardTimer();
  }
  cardTimer() {
    const step = cardStep(this.q), el = this.now() - this.openedAt;
    this.cards = setTimeout(() => { if (this.phase === 'open') { this.changed(); this.cardTimer(); } }, step - (el % step) + 20);
  }
  lock() { if (this.phase === 'open') this.go('locked'); }

  setStake(id, v) {
    if (this.phase !== 'stake' || ![1, 3, 5].includes(v) || !this.players.has(id)) return;
    this.stakes[id] = v; this.onEvent({ e: 'answered', id });
    if (this.auto && this.online.every(p => p.id in this.stakes)) this.after(2500, () => this.next()); // nog even om te wisselen
    this.changed();
  }

  answer(id, value) {
    if (this.auto && this.phase === 'buzzed' && !this.screen && this.buzzed === id) { // zonder quizmaster typt wie drukte het antwoord
      const v = clean({ type: 'typed' }, value); if (!v) return false;
      const goed = matchBoth(v, this.q.accept);
      this.judge(goed.artist && goed.title, [v.artist, v.title].map(s => s.trim()).filter(Boolean).join(', '));
      return true;
    }
    if (this.phase !== 'open' || this.screen || !this.players.has(id) || this.answers[id]) return false;
    if (this.q.type === 'buzzer') return this.buzz(id);
    const v = clean(this.q, value);
    if (v === undefined) return false;
    this.answers[id] = { value: v, at: Math.max(0, this.now() - this.openedAt) };
    this.onEvent({ e: 'answered', id });
    if (this.active.filter(p => p.online).every(p => this.answers[p.id])) this.close();
    if (this.phase === 'open') this.changed();
    return true;
  }
  /** Iedereen klaar? Dan dicht zodra alle platen geklonken hebben. Dan kijken we opnieuw: wie intussen terugkwam, krijgt gewoon de volle tijd. */
  close() {
    if (this.phase !== 'open') return;
    const rest = this.closesAt - this.now() + 350, klaar = this.active.filter(p => p.online).every(p => this.answers[p.id]);
    const nog = klaar ? Math.min(rest, this.heardFrom + this.heard() - this.now()) : rest;
    if (nog <= 0) this.lock(); else this.after(nog, () => this.close());
  }
  /** Zo lang duurt het om alle platen achter elkaar te horen, in ms. */
  heard() { const m = this.q.media; return m?.tracks ? m.tracks.length * m.each * 1000 : 0; }
  /** De tv begint weer bij de eerste plaat: opnieuw afgespeeld of tv herladen. */
  restarted() { this.heardFrom = this.screen ? this.frozenAt : this.now(); }

  buzz(id) {
    if (this.buzzOut.includes(id)) return false;
    this.buzzed = id; this.left = Math.max(5000, this.closesAt - this.now());
    this.onEvent({ e: 'buzz', id });
    this.go('buzzed');    return true;
  }
  /** true = goed, false = fout, null = beurt vervalt (speler weg) */
  judge(ok, zei = '') {
    if (this.phase !== 'buzzed') return;
    const id = this.buzzed; this.buzzed = null;
    if (ok) {
      this.results = { ...this.results, [id]: { points: this.q.points, ok: true, note: 'Gedrukt en goed!' } };
      return this.reveal();
    }
    if (ok === false) {
      this.results = { ...this.results, [id]: { points: -1, ok: false, note: 'Gedrukt, maar fout' } };
      this.buzzOut.push(id);
      this.onEvent({ e: 'wrong', id, zei });
    }
    if (this.active.every(p => this.buzzOut.includes(p.id))) return this.go('locked');
    this.closesAt = this.now() + this.left;
    this.go('open'); this.arm(this.left);
  }

  reveal() {
    this.settle();
    this.go('reveal');
  }
  replay() { this.mediaRun++; this.restarted(); this.changed(); }

  // ---- wat iedereen mag zien
  view(role, me) {
    const q = this.q, { phase } = this;
    const shown = ['reveal', 'weetje', 'scores', 'podium'].includes(phase);
    const base = {
      phase, qi: this.qi, total: this.content.questions.length, title: this.content.title, subtitle: this.content.subtitle,
      players: this.active.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, online: p.online, prevRank: p.prevRank,
        done: ['lobby', 'podium'].includes(phase) ? this.ready.has(p.id) : phase === 'stake' ? p.id in this.stakes : p.id in this.answers, out: this.buzzOut.includes(p.id) })),
      ranking: this.ranking(), buzzed: this.buzzed, mediaRun: this.mediaRun, screen: this.screen, auto: this.auto, pausedBy: this.pausedBy,
      era: 'nu',
      leftMs: phase === 'open' ? Math.max(0, this.closesAt - (this.screen ? this.frozenAt : this.now())) : phase === 'buzzed' ? this.left : null,
    };
    if (this.auto) {
      if (['lobby', 'podium'].includes(phase)) base.klaar = { n: this.online.filter(p => this.ready.has(p.id)).length, van: this.online.length };
      if (this.due && ['lobby', 'buzzed'].includes(phase)) base.dueMs = Math.max(0, this.due.at - (this.screen ? this.frozenAt : this.now()));
      if (phase === 'lobby') { base.pack = this.content.id; base.kiezer = this.kiezer; base.packs = this.packs.map(p => ({ id: p.id, name: p.name, soort: p.soort, count: p.questions.length })); }
      if (phase === 'buzzed') base.typMs = TYPEN;
    }
    if (q && phase !== 'lobby' && phase !== 'opener') {
      base.round = { key: q.round, ...this.content.rounds[q.round] };
      if (phase === 'bumper') base.bumper = this.bumper();
      if (LIVE.includes(phase)) base.era = era(shown ? q.jaarNa ?? q.jaar ?? (q.type === 'year' ? q.answer : null) : q.jaar);
      base.q = { id: q.id, type: q.type, seconds: q.seconds, lead: q.lead, stake: q.stake };
      if (LIVE.includes(phase)) {
        Object.assign(base.q, { prompt: q.prompt, options: q.options, min: q.min, max: q.max });
        if (q.type === 'order') base.q.items = q.shuffle.map(i => ({ i, label: q.items[i].label, sub: q.items[i].sub }));
        if (q.type === 'memory') {
          const n = shown || phase === 'locked' ? q.cards.length : phase === 'open' ? cardsOpen(q, this.now() - this.openedAt) : 0;
          base.q.cards = q.cards.map((c, i) => i < n ? c : null);
        }
      }
      if (phase === 'weetje') base.q.story = q.story;
      if (shown) {
        base.results = this.results;
        base.q.jaar = q.jaarNa ?? q.jaar; base.q.answerText = q.answerText; base.q.answer = q.answer;
        if (q.items) base.q.solution = q.items.map((it, i) => ({ i, label: it.label, sub: it.sub, year: it.year, era: era(it.year) }));
        base.given = Object.fromEntries(Object.entries(this.answers).map(([id, a]) => [id, a.value]));
      }
    }
    if (role === 'player') {
      base.me = me; base.myAnswer = this.answers[me]?.value ?? null; base.myStake = this.stakes[me] ?? null;
      base.myResult = shown ? this.results?.[me] ?? null : null;
      delete base.given; delete base.results;
    }
    if (role === 'tv' && q) { base.media = q.media; base.reveal = q.reveal; base.curtain = q.curtain; }
    if (role === 'tv' || role === 'host') base.pack = this.content.id;
    if (role === 'host') {
      base.packs = this.packs.map(p => ({ id: p.id, name: p.name, soort: p.soort, count: p.questions.length }));
      base.stakes = this.stakes;
      const kv = this.klaarVraag, zei = (x, a) => x.options ? x.options[a] : Array.isArray(a) ? a.map(i => x.items[i].label).join(' > ') : typeof a === 'object' ? [a.artist, a.title].filter(Boolean).join(' / ') : String(a);
      if (kv) base.vorige = { qi: kv.qi, prompt: kv.q.prompt, verdicts: kv.verdicts, zei: Object.fromEntries(Object.entries(kv.answers).map(([id, a]) => [id, zei(kv.q, a.value)])) };
      const geheim = this.auto && !shown; // zonder quizmaster speelt wie de afstandsbediening heeft zelf mee: die ziet geen antwoorden vooraf
      base.live = geheim ? {} : this.answers; base.verdicts = this.verdicts;
      if (q && !geheim) base.verdictNow = q.type === 'buzzer' ? this.results ?? {} : score(q, this.answers, this.stakes, this.verdicts);
      const vol = x => { const o = x.options?.[x.answer]; return o && !x.answerText.includes(o) ? '“' + o + '” (' + x.answerText + ')' : x.answerText; }; // de goede keuze staat er altijd bij
      const card = x => x && { round: this.content.rounds[x.round].title, prompt: x.prompt, answer: vol(x), story: x.story, type: x.type };
      base.card = geheim ? null : card(q); base.upcoming = this.auto ? null : card(this.content.questions[this.qi + 1]);
      base.hierna = phase === 'reveal' && this.auto && q.story ? 'weetje' : !this.volgende ? 'podium' : q && this.volgende.round !== q.round ? 'stand' : 'vraag'; // wat er na de onthulling of het weetje komt
      base.index = this.content.questions.map(x => this.auto ? '' : x.prompt);
    }
    return base;
  }

  // ---- overleeft een herstart
  save() { return { at: this.now(), pack: this.content.id, auto: this.auto, phase: this.phase, qi: this.qi, players: this.active }; }
  load(d) {
    for (const p of d.players ?? []) this.players.set(p.id, { ...p, online: false, seen: p.online ? d.at : p.seen ?? d.at });
    this.auto = !!d.auto;
    const pack = d.pack ? this.packs.find(p => p.id === d.pack) : this.packs[0];
    if (!pack) return this.reset(); // dat pakket bestaat niet meer: spelers blijven, de quiz begint opnieuw
    this.content = pack; this.qi = d.qi ?? -1;
    if (['lobby', 'opener', 'podium', 'scores'].includes(d.phase)) this.phase = d.phase;
    else if (['reveal', 'weetje'].includes(d.phase)) this.phase = 'scores';
    else { this.qi -= 1; this.phase = this.qi >= 0 ? 'scores' : 'lobby'; } // midden in een vraag: die spelen we opnieuw
    if (this.phase === 'lobby') this.prune(); // loopt er een quiz, dan blijft iedereen met zijn punten, ook na een lang diner
    else if (this.auto && this.phase !== 'podium') { this.screen = 'pauze'; this.frozenAt = this.now(); this.plan(); } // wacht tot een speler verder tikt
  }
}
