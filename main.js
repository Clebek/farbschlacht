// Farbschlacht: Eingabe, Anzeige, Ton und Spielschleife
{
const $ = i => document.getElementById(i), { Game, RULES, ROLES, TEAMS, MIX, ALL } = Sim, el = (c, h = '') => { const d = document.createElement('div'); d.className = c; d.innerHTML = h; return d; };
let view, game, film = null, match = null, link = null, state = 'menu', acc = 0, last = 0, mute = false, map = false;
const keys = new Set(); let touch = Touch.first, pad = null; // touch: gespielt wird mit den Fingern, die Knöpfe sind sichtbar
let camp = null; // laufendes Level der Kampagne: { L, role }

// ---------- Einstellungen ----------
const SL = [
  ['teamSize', 'Schnecken pro Team', 2, 4, 1], ['tank', 'Farbspeicher', 20, 200, 5], ['speed', 'Tempo', 3, 8, 0.5], ['enemySpeed', 'Tempo der Gegner', 0.5, 1.3, 0.05],
  ['time', 'Dauer der Events', 0.5, 2, 0.1], ['need', 'Farbbedarf der Ziele', 0.5, 10, 0.25], ['o1', 'Dünne Spur übermalen', 1, 10, 1], ['o2', 'Mittlere Spur übermalen', 1, 12, 1], ['o3', 'Dicke Spur übermalen', 1, 25, 1]];
const DEF = { name: ['Mira', 'Theo', 'Nikos', 'Lola', 'Pelle', 'Juno'][Math.random() * 6 | 0], team: 3, role: 'all', teamSize: 3, tank: 40, speed: 5, enemySpeed: 0.95, time: 1, need: 1, gfx: 'auto', song: 'mix', vol: 50, o1: 3, o2: 6, o3: 9 };
let set = { ...DEF, map: 'insel' }; try { const old = JSON.parse(localStorage.getItem('farbschlacht2') || '{}'); set = { ...set, ...(old.name ? { name: old.name } : {}), ...JSON.parse(localStorage.getItem('farbschlacht3') || '{}') }; } catch (e) {}
if (!Karten.own(set.map)) set.map = 'insel';
if (touch && !set.phone) { set.phone = 1; set.gfx = 'sparsam'; } // Handys fangen mit der schlichten Stadt an, umstellen geht jederzeit
const save = () => { try { localStorage.setItem('farbschlacht3', JSON.stringify(set)); } catch (e) {} };
function drawMenu() {
  $('teams').innerHTML = TEAMS.map((t, i) => `<button data-t="${i}" style="--t:var(--${t.key})" aria-pressed="${set.team === i}">${t.name}</button>`).join('');
  $('roles').innerHTML = Object.entries(ROLES).map(([k, r]) => `<button data-r="${k}" aria-pressed="${set.role === k}">${r.name}<small>${r.info}</small></button>`).join('');
  drawMaps();
  $('sliders').innerHTML = SL.map(([k, n, a, b, s]) => `<label>${n}<input id="s-${k}" type="range" min="${a}" max="${b}" step="${s}" value="${set[k]}"><output>${set[k]}</output></label>`).join('');
  $('overTxt').textContent = [set.o1, set.o2, set.o3].join(', ').replace(/, (\d+)$/, ' oder $1');
}
function drawMaps() { campNote(); $('maps').innerHTML = Karten.LIST.map(k => `<button data-k="${k.id}" aria-pressed="${set.map === k.id}">${k.name}<small>${k.info}</small></button>`).join(''); $('mapNote').hidden = !link; }
function showMap() { save(); drawMaps(); if (state === 'menu' && view && game.W.map.id !== set.map) { game = demoGame(); view.load(game); } } // die gewählte Karte dreht sich hinter dem Menü
$('maps').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.k === set.map) return; if (link && match) match.pickMap(b.dataset.k); else set.map = b.dataset.k; showMap(); };
$('teams').onclick = e => { const b = e.target.closest('button'); if (b) { set.team = +b.dataset.t; save(); drawMenu(); } };
$('roles').onclick = e => { const b = e.target.closest('button'); if (b) { set.role = b.dataset.r; save(); drawMenu(); } };
$('sliders').oninput = e => { set[e.target.id.slice(2)] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; $('overTxt').textContent = `${set.o1}, ${set.o2} oder ${set.o3}`; save(); };
$('reset').onclick = () => { set = { ...DEF, name: set.name, team: set.team, role: set.role, gfx: set.gfx, phone: set.phone, song: set.song, vol: set.vol, map: set.map }; save(); drawMenu(); };

// ---------- Ton ----------
let ac; const snd = (f, d = 0.12, v = 0.12, type = 'sine', to = f, delay = 0) => {
  if (!ac || mute) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + 0.02);
};
const tune = (n, v = 0.1, ty = 'triangle') => n.forEach((m, i) => snd(262 * 2 ** (m / 12), 0.28, v, ty, 262 * 2 ** (m / 12), i * 0.11));

// ---------- Musik ----------
const jukeBox = $('music'), songName = k => Musik.SONGS.find(s => s[0] === k)[1]; let resumeAfter = false;
const juke = new Musik.Jukebox(set.song, set.vol, drawMusic);
function audio() { try { ac = ac || new (window.AudioContext || webkitAudioContext)(); if (!document.hidden) ac.resume(); juke.start(ac); } catch (e) { console.warn('Ton:', e); } }
function drawMusic() {
  $('songs').innerHTML = Musik.SONGS.map(([k, n, t]) => `<button data-s="${k}" aria-pressed="${juke.pick === k}">${n}<small>${t}</small></button>`).join(''); $('vol').value = juke.vol; $('vol').nextElementSibling.textContent = juke.vol + ' %';
  $('songNow').textContent = mute ? 'Der Ton ist aus. N schaltet ihn wieder an.' : juke.failed ? 'Das Stück konnte nicht geladen werden.' : juke.pick === 'mix' && juke.now ? 'Gerade läuft: ' + songName(juke.now) : ''; document.querySelectorAll('.songBtn').forEach(b => { b.textContent = mute ? 'Ton ist aus' : 'Musik: ' + songName(juke.pick); });
}
function music(on) { // aus dem laufenden Spiel heraus hält die Auswahl die Partie an wie die Pause
  if (on === !jukeBox.hidden) return; if (on) { resumeAfter = state === 'play'; if (resumeAfter) pause(true); drawMusic(); jukeBox.hidden = false; $('songs').querySelector('[aria-pressed=true]').focus(); } else { jukeBox.hidden = true; if (resumeAfter) pause(false); resumeAfter = false; }
}
$('songs').onclick = e => { const b = e.target.closest('button'); if (!b) return; set.song = b.dataset.s; save(); juke.choose(set.song); drawMusic(); $('songs').querySelector('[aria-pressed=true]').focus(); };
$('vol').oninput = e => { set.vol = juke.vol = +e.target.value; e.target.nextElementSibling.textContent = set.vol + ' %'; juke.level(); save(); };
$('musicOk').onclick = () => music(false); document.querySelectorAll('.songBtn').forEach(b => { b.onclick = () => music(true); });
for (const t of ['pointerdown', 'keydown']) addEventListener(t, audio, { capture: true });

// ---------- Start, Pause, Ende ----------
const demoGame = () => new Game({ seed: 7, run: Date.now() % 1e6, team: -1, rules: rules() });
const rules = () => ({ teamSize: set.teamSize, tank: set.tank, speed: set.speed, enemySpeed: set.enemySpeed, time: set.time, need: set.need, over: [0, set.o1, set.o2, set.o3], map: set.map });
const lock = () => { if (touch) return wide(); try { const p = $('c').requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
// Handy: ganzer Bildschirm und Querformat. iPhones erlauben das Webseiten nicht, dort bleibt es bei der Bitte, das Handy zu drehen
async function wide() { try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation.lock('landscape'); } catch (e) {} }
const shared = () => !!link && link.peers().size > 0;
function newMatch() { match = new Net.Match(link || Net.solo(), set); match.on.seat = (s, name) => { if (!view || view.game !== match.game) return; if (!name) view.redo(s); if (s === game.human) { view.snap = true; $('hud').style.setProperty('--t', COL[s.team]); } if (state !== 'menu') buildHud(); }; }
function start() {
  audio(); const r = link && match.running(); if (r) enter(r); else { if (!match) newMatch(); game = match.start(rules()); film = new Film(game); view.load(game); begin(); } lock();
}
function enter(r) { game = match.join(r); film = new Film(game, true); skip.add(r.h.g); view.load(game); view.mode = 'orbit'; state = 'load'; loadT = 0; $('menu').hidden = $('end').hidden = $('hud').hidden = $('pause').hidden = true; $('load').hidden = false; $('loadTxt').textContent = 'Die bemalte Stadt wird übertragen.'; }
function begin() {
  resumeAfter = false; jukeBox.hidden = true;
  reel = null; boomT = -99; $('reel').hidden = $('winner').hidden = true;
  skip.add(match.g); view.mode = 'play'; view.snap = true; view.up.set(0, 1, 0); view.fwd.set(...game.human.h); if (Math.abs(view.fwd.y) > 0.9) view.fwd.set(1, 0, 0); view.pitch = 0.5; map = false; state = 'play'; tut = 0; tutT = 0; hintT = 0; hadLock = false;
  $('menu').hidden = $('end').hidden = $('pause').hidden = $('load').hidden = true; $('hud').hidden = false; $('hud').style.setProperty('--t', COL[game.human.team]); $('toasts').innerHTML = ''; $('net').hidden = !link; $('hud').classList.toggle('solo', !!camp); $('hud').classList.toggle('crew', !!game.crew && game.crew.length > 1); $('hud').classList.remove('warn'); $('alarm').hidden = true; $('event').classList.remove('slim'); hintTxt = null; pad.clear(true); buildHud(); canvasFocus();
}
const canvasFocus = () => { if (document.activeElement) document.activeElement.blur(); };
function pause(on) { if (on && state === 'play') { state = 'pause'; $('pauseH').textContent = shared() ? 'Menü' : 'Pause'; $('pauseTxt').hidden = !shared(); $('redo').hidden = !camp; $('quit').textContent = camp ? 'Zur Levelauswahl' : shared() ? 'Partie verlassen' : 'Partie beenden'; $('pause').hidden = false; keys.clear(); pad.clear(); mouse = false; if (document.pointerLockElement) document.exitPointerLock(); } else if (!on && state === 'pause') { state = 'play'; $('pause').hidden = true; canvasFocus(); lock(); } }
function menu() { if (match && match.game) match.leave(); if (!link) match = null; camp = null; $('camp').hidden = $('campEnd').hidden = $('saga').hidden = $('dry').hidden = true; state = 'menu'; if (document.pointerLockElement) document.exitPointerLock(); $('menu').hidden = false; $('hud').hidden = $('end').hidden = $('pause').hidden = $('load').hidden = $('reel').hidden = $('winner').hidden = true; reel = null; film = null; game = demoGame(); view.load(game); drawMenu(); campNote(); lobbyT = 0; }
$('start').onclick = start; $('again').onclick = menu; $('resume').onclick = () => pause(false); $('cancel').onclick = menu; $('quit').onclick = () => { const c = camp; menu(); if (c) c.saga ? saga.open(c.L) : openCamp(pickL); };

// ---------- Einführungskampagne ----------
// Fortschritt: je Level drei Sterne (geschafft, alle Perlen, Farbe oder Zeit) und der beste Wert
const LEVELS = Kampagne.LEVELS, OPEN = '<kbd>', SHUT = '</kbd>'; let done = {}, pickL = 0, campRole = 'all'; try { done = JSON.parse(localStorage.getItem('farbschlacht-kampagne') || '{}') || {}; } catch (e) {}
const LESSONS = LEVELS.filter(L => L.lesson).length, ALLSTARS = LEVELS.reduce((a, L) => a + (L.lesson ? 1 : 3), 0); // Lektionen haben nur einen Stern
const stars = id => (done[id] && done[id].s) || (LEVELS.find(L => L.id === id).lesson ? [0] : [0, 0, 0]), sum = () => LEVELS.reduce((a, L) => a + stars(L.id).reduce((x, y) => x + y, 0), 0), starRow = a => `<span class="st" aria-label="${a.reduce((x, y) => x + y, 0)} von ${a.length} Sternen">${a.map(x => x ? '<u>★</u>' : '☆').join('')}</span>`;
const nextLevel = () => { const i = LEVELS.findIndex(L => !stars(L.id)[0]); return i < 0 ? 0 : i; }, wishes = L => L.lesson ? ['Lektion geschafft'] : ['Level geschafft', `Alle ${L.pearls.length} Perlen gefunden`, Kampagne.goalText(L)];
function campNote() { saga.note(!view || !!link, !!link); $('campBtn').disabled = !view || !!link; $('campNote').textContent = link ? 'Allein spielbar, sobald du den Raum verlässt.' : sum() ? `${sum()} von ${ALLSTARS} Sternen. Weiter mit: ${LEVELS[nextLevel()].title}` : 'Neu hier? Sechs kurze Lektionen erklären dir alles Schritt für Schritt.'; }
const told = L => L.text.replaceAll('{r}', 'Team ' + TEAMS[(set.team + 1) % TEAMS.length].name);
function openCamp(i = nextLevel()) { pickL = i; $('campEnd').hidden = true; $('camp').hidden = false; drawCamp(); }
function drawCamp() {
  const n = nextLevel(), L = LEVELS[pickL], s = stars(L.id); $('campSum').textContent = `${sum()} von ${ALLSTARS} Sternen`;
  $('levels').innerHTML = LEVELS.map((L, i) => `${i === 0 ? '<h3>Einführung</h3>' : i === LESSONS ? '<h3>Kletterlevel</h3>' : ''}<button data-i="${i}" class="${i === n ? 'next' : ''}" aria-pressed="${i === pickL}"><i>${i < LESSONS ? i + 1 : i + 1 - LESSONS}</i><b>${L.title}</b><small>${L.learn}</small>${starRow(stars(L.id))}</button>`).join('');
  $('brief').innerHTML = `<div><h2>${L.title}</h2><p>${told(L)}</p><p>${L.role ? 'Du spielst die ' + ROLES[L.role].name + '.' : 'Wähle deine Schnecke:'}</p><ul>${wishes(L).map((w, i) => `<li class="${s[i] ? 'has' : ''}">${s[i] ? '★' : '☆'} ${w}</li>`).join('')}</ul></div><button class="big" id="go">Los geht’s</button>${L.role ? '' : `<div class="pick">${Object.entries(ROLES).map(([k, r]) => `<button data-r="${k}" aria-pressed="${campRole === k}">${r.name}</button>`).join('')}</div>`}`;
}
$('campBtn').onclick = () => openCamp(); $('campX').onclick = () => { $('camp').hidden = true; };
$('levels').onclick = e => { const b = e.target.closest('button'); if (!b) return; pickL = +b.dataset.i; drawCamp(); $('levels').querySelector(`[data-i="${pickL}"]`).focus(); };
$('brief').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'go') return level(pickL); campRole = b.dataset.r; drawCamp(); };
function level(i) { // ersetzt die Partie durch eine kleine, die nur aus dieser Schnecke besteht
  audio(); const L = LEVELS[pickL = i]; camp = { L, role: L.role || campRole }; $('camp').hidden = $('campEnd').hidden = true; film = null; game = new Kampagne.Solo(L, set.team, camp.role); solo();
}
function solo() {
  match = { game, g: 0, role: 'host', acc: 0, on: {}, step(dt) { if (state !== 'play' && state !== 'end') return; this.acc = Math.min(this.acc + dt, 0.1); while (this.acc >= 1 / 60) { this.acc -= 1 / 60; game.mark(); game.step(1 / 60); } }, help() {}, port() { const h = game.human; if (h.port > 0) h.port = 0; else game.startPort(h); }, hide() {}, leave() {} };
  view.load(game); begin(); if (game.dryStart && !(camp.saga ? saga.beat(camp.L) : stars(camp.L.id)[0])) dryCard(); else lock();
}
function dryCard() { // Vor jedem noch nicht geschafften Level ohne Brunnen: Das Spiel wartet, bis die Karte weggetippt ist
  const G = game, pot = G.saga ? 'Eimer' : 'Farbtöpfe', one = G.saga ? 'Eimer' : 'Farbtopf', L = G.pots.length;
  state = 'dry'; $('dryInk').textContent = Math.floor(G.human.tank); $('dryTxt').textContent = 'Farbe hast du dabei, mehr nicht. Jedes neue Stück Weg kostet.';
  $('dryList').innerHTML = [L ? `Unterwegs stehen <b>kleine ${pot}</b> mit etwas Farbe. Such sie!` : `Hier stehen auch keine ${pot}. Deine Farbe reicht nur für einen guten Weg.`, `Nimm den <b>sparsamsten Weg</b> ${L ? `von ${one} zu ${one} und dann ` : ''}zum Ziel.`, `${say4(kbd('[R]'))} bringt dich ${L ? `zum letzten ${one}` : 'an den Anfang'} zurück. <b>Spur und Perlen seitdem sind dann wieder weg.</b>`].map(t => `<li>${t}</li>`).join('');
  $('dry').hidden = false; $('dryGo').focus();
}
function dryGo() { if (state !== 'dry') return; state = 'play'; $('dry').hidden = true; canvasFocus(); lock(); }
$('dryGo').onclick = dryGo;
function levelDone() {
  state = 'end'; view.mode = 'end'; view.over = 0; if (document.pointerLockElement) document.exitPointerLock(); $('hud').hidden = true;
  if (camp.saga) return sagaDone(); if (camp.L.lesson) return lessonDone(); $('ceStars').hidden = $('ceNext').hidden = false; $('ceAgain').textContent = 'Noch einmal';
  const L = camp.L, r = game.result(), old = stars(L.id), k = L.star[0], v = r[k], last = pickL === LEVELS.length - 1, best = done[L.id] ? Math.min(done[L.id].v, v) : v; done[L.id] = { s: r.stars.map((x, i) => x || old[i] ? 1 : 0), v: best }; try { localStorage.setItem('farbschlacht-kampagne', JSON.stringify(done)); } catch (e) {}
  const show = x => k === 'ink' ? `${x} Farbe` : Kampagne.clock(x); $('ceH').textContent = last ? 'Der Leuchtturm strahlt!' : L.title + ' geschafft!';
  $('ceStars').innerHTML = [['Geschafft'], [`${r.gems} von ${L.pearls.length} Perlen`], [`${show(v)}, Ziel ${show(L.star[1])}`]].map(([t], i) => `<div class="${r.stars[i] ? 'has' : ''}"><i>★</i>${t}</div>`).join('');
  $('ceNote').textContent = last ? 'Du kennst jetzt alles, was du für die große Partie brauchst.' : best < v ? `Dein bester Wert: ${show(best)}.` : ''; $('ceNext').textContent = last ? 'Zum Hauptmenü' : 'Nächstes Level'; $('campEnd').hidden = false; $('ceNext').focus(); tune([0, 4, 7, 12, 16], 0.09);
}
function lessonDone() {
  const L = camp.L, won = game.won, last = pickL === LESSONS - 1; if (won) { done[L.id] = { s: [1], v: 0 }; try { localStorage.setItem('farbschlacht-kampagne', JSON.stringify(done)); } catch (e) {} }
  $('ceH').textContent = !won ? `${game.mateName} war schneller.` : last ? 'Du kannst alles!' : L.title + ' geschafft!'; $('ceStars').hidden = !won; $('ceStars').innerHTML = '<div class="has"><i>★</i>Geschafft</div>';
  $('ceNote').textContent = !won ? `Tipp: Kreuz die Spur von ${game.mateName}, sobald die andere Schnecke an ihrer Kuppel ist. Dann sitzt sie fest, und du hast Zeit.` : last ? 'Damit bist du bereit für die große Partie. Wenn du noch üben willst, warten neun Kletterlevel auf dich.' : '';
  $('ceNext').hidden = !won; $('ceNext').textContent = last ? 'Zum Hauptmenü' : 'Nächste Lektion'; $('ceAgain').textContent = won ? 'Noch einmal' : 'Neuer Versuch'; $('campEnd').hidden = false; (won ? $('ceNext') : $('ceAgain')).focus(); tune(won ? [0, 4, 7, 12, 16] : [7, 4, 0], 0.09);
}
$('ceNext').onclick = () => { if (camp.saga) { const c = camp; menu(); saga.open(saga.next(c.L) || c.L); } else if (pickL === LEVELS.length - 1 || pickL === LESSONS - 1) menu(); else level(pickL + 1); }; $('ceAgain').onclick = $('redo').onclick = () => camp.saga ? sagaLevel(camp.L) : level(pickL); $('ceList').onclick = () => { const c = camp; menu(); c.saga ? saga.open(c.L) : openCamp(pickL); };
// Hauptkampagne „Die versiegte Quelle“: Weltkarte, Fortschritt und Verkleidung stehen in quelle-karte.js
const saga = Saga.create({ $, play: L => sagaLevel(L), stars: starRow, roles: ROLES, team: () => COL[set.team] });
function sagaLevel(L) { audio(); camp = { L, role: L.role, saga: true }; $('saga').hidden = $('campEnd').hidden = true; film = null; game = new Quelle.Quelle(L, set.team, L.role); solo(); }
function sagaDone() {
  const L = camp.L, r = game.result(), k = L.star[0], show = x => k === 'ink' ? `${x} Farbe` : Kampagne.clock(x), next = saga.next(L), got = saga.won(L, r); $('ceStars').hidden = $('ceNext').hidden = false; $('ceAgain').textContent = 'Noch einmal'; $('ceH').textContent = next ? L.title + ' geschafft!' : 'Die Quelle sprudelt wieder!';
  $('ceStars').innerHTML = [['Geschafft'], [`${r.gems} von ${L.pearls.length} Perlen`], [`${show(r[k])}, Ziel ${show(L.star[1])}`]].map(([t], i) => `<div class="${r.stars[i] ? 'has' : ''}"><i>★</i>${t}</div>`).join('');
  $('ceNote').textContent = L.after + (got.length ? ` Neu im Kleiderschrank: ${got.join(', ')}.` : ''); $('ceNext').textContent = next ? 'Weiter' : 'Zur Weltkarte'; $('campEnd').hidden = false; $('ceNext').focus(); tune([0, 4, 7, 12, 16, 19], 0.09);
}
function crewHud(G) { const t = G.crew.map((s, i) => `<div class="mt${s === G.human ? ' on' : ''}${s.free ? '' : ' off'}"><b>${i + 1} ${ROLES[s.role].name}</b> <span>${s.free ? '' : 'gefangen'}</span><div><i style="width:${Math.round(s.tank / s.cap * 50) * 2}%"></i></div></div>`).join(''); if ($('mates').dataset.t !== t) { $('mates').dataset.t = t; $('mates').innerHTML = t; } }
const wp = s => game.pos ? game.pos(s) : s.p, wn = f => new THREE.Vector3(...(game.normal ? game.normal(f) : Sim.DIRS[game.W.dir[f]])); // Ort und Richtung in der Welt, auch auf fahrenden Bauteilen
const kbd = t => t.replace(/\[(.+?)\]/g, OPEN + '$1' + SHUT), say4 = t => touch ? Touch.words(t) : t;
function lessonHud(G, h) { // Stand der Lektion: Perlen, Füllung der Ziele oder beide Teams
  const L = G.L, W = G.W; if (L.collect) return `<span>Perlen ${G.gems} von ${G.pearls.length}</span>`;
  const row = (g, t) => `<span style="color:${COL[t]}">${TEAMS[t].name} ${Math.floor(g.amt[t])} von ${g.need}</span>`;
  if (G.rival) return W.goals.map(g => g.pair ? g.pair.map(t => row(g, t)).join('') : row(g, g.team)).join('');
  return W.goals.length > 1 ? `<span>Ziele ${W.goals.filter(g => g.done).length} von ${W.goals.filter(g => g.type !== 'bomb').length}</span>` : row(W.goals[0], h.team);
}
function campHud(G, h, f) {
  if (G.saga && G.crew.length > 1) crewHud(G);
  const L = camp.L, k = L.lesson ? '' : L.star[0], v = k === 'ink' ? G.ink : G.time, wet = G.phase.kind === 'rain', base = G.W.base[h.face] === h.team, v0 = L.lesson ? 0 : L.star[1]; $('event').classList.toggle('slim', G.time > 12 || !$('alarm').hidden);
  $('event').style.setProperty('--k', wet ? KIND.rain[1] : KIND.calm[1]); $('evKind').textContent = wet ? 'Regen' : G.saga ? 'Kapitel ' + (L.ch + 1) : L.lesson ? 'Lektion ' + (pickL + 1) : 'Level ' + (pickL + 1 - LESSONS); $('evTitle').textContent = L.title; $('evText').textContent = G.text; $('evTime').textContent = L.rain ? Math.max(0, Math.ceil(G.left)) : ''; $('evTime').classList.remove('hot'); $('evBar').hidden = true;
  const t = L.lesson ? lessonHud(G, h) : `<span>Perlen ${G.gems} von ${G.pearls.length}</span><span class="${v > v0 ? 'off' : ''}">${k === 'ink' ? `Farbe ${Math.round(v)}, Stern bis ${v0}` : `Zeit ${Kampagne.clock(v)}, Stern bis ${Kampagne.clock(v0)}`}</span>`; if ($('evGoals').innerHTML !== t) $('evGoals').innerHTML = t;
  $('tankLine').textContent = L.base ? (base ? (f < 1 ? 'Tankt auf …' : 'Voll') : h.lk ? 'Weg zur Basis frei' : 'Von der Basis abgeschnitten') : G.heat ? 'Neue Farbe hält nicht' : !G.pots.length ? 'Kein Brunnen, kein Eimer' : G.saga ? 'Kein Brunnen, nur Eimer' : 'Kein Brunnen, nur Farbtöpfe'; $('tankLine').classList.toggle('cut', !!L.base && !base && !h.lk);
}

// ---------- Raum ----------
let skip = new Set(), lobbyT = 0, loadT = 0, roomT = 0, joining = 0, whoTxt = '';
const NETERR = { nobody: 'Diesen Raum gibt es nicht. Stimmt der Code?', full: 'Der Raum ist voll.', blocked: 'Die Verbindung zum Raum klappt nicht.', server: 'Der Spielserver ist gerade nicht erreichbar. Versuch es gleich noch einmal.', 'browser-incompatible': 'Dieser Browser kann keine direkten Verbindungen. Probier Chrome, Edge oder Firefox.' };
const say = t => { $('netMsg').textContent = t; };
async function room(code, create) {
  $('camp').hidden = true;
  if (link) leaveRoom(); const my = ++joining, l = Raum.makeLink(); say('Verbinde …'); $('netOff').hidden = true;
  try { await l.enter(code, create); if (my !== joining) return l.close(); link = l; newMatch(); match.mapN = create ? 1 : 0; drawMaps(); skip = new Set(); roomT = 0; try { history.replaceState(null, '', '#' + code); } catch (e) {} $('codeTxt').textContent = code; $('netOn').hidden = false; say(''); whoTxt = ''; lobbyT = 0; match.push(); }
  catch (e) { if (e && e.type === 'blocked' && my === joining) { say('Die Verbindung klappt nicht. Ich prüfe, woran es liegt …'); const w = await l.probe(); e = { type: 'blocked', text: w.relay ? 'Der Raum antwortet nicht. Hat jemand die Seite dort noch offen? Sonst öffnet einen neuen Raum. (Prüfung: Ausweichweg erreichbar)' : `Dein Netz lässt die Verbindung nicht zu. Schalte ein VPN aus oder probier ein anderes Netz. (Prüfung: Ausweichweg nicht erreichbar, eigene Adresse ${w.stun ? '' : 'nicht '}erkannt)` }; } l.close(); if (my !== joining) return; $('netOff').hidden = false; say(e && e.text || NETERR[e && e.type] || 'Der Vermittlungsdienst ist gerade nicht erreichbar. Versuch es gleich noch einmal.'); console.warn('Raum:', e && e.type); }
}
function leaveRoom() { joining++; if (match && match.game) match.leave(); if (link) { const l = link; setTimeout(() => l.close(), 300); } link = null; match = null; $('netOn').hidden = true; $('netOff').hidden = false; say(''); try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} startLabel(); drawMaps(); }
$('openRoom').onclick = () => room(Raum.newCode(), true); $('exitRoom').onclick = leaveRoom;
$('codeForm').onsubmit = e => { e.preventDefault(); const c = Raum.cleanCode($('code').value); if (c.length < 5) return say('Der Code hat fünf Zeichen.'); room(c, false); };
$('copy').onclick = async () => { const u = location.origin + location.pathname + '#' + link.code; try { await navigator.clipboard.writeText(u); say('Link kopiert. Schick ihn an deine Mitspieler.'); } catch (e) { say('Kopieren ging nicht. Der Link: ' + u); } };
$('name').value = set.name; $('name').oninput = e => { set.name = Net.cleanName(e.target.value); save(); };
function startLabel() { campNote(); const r = link && match && match.running(); $('start').textContent = !link ? 'Allein spielen' : r ? 'Einsteigen' : 'Partie starten'; return r; }
function lobby(dt) { // Liste der Anwesenden; beginnt jemand eine Partie, geht es für alle los
  if (!link) return; roomT += dt; if ((lobbyT -= dt) > 0) return; lobbyT = 0.2; if (match.agreeMap()) showMap(); const r = startLabel(); if (roomT < 2 && r) skip.add(r.h.g); if (r && !skip.has(r.h.g) && match.visible) return enter(r);
  const l = match.players(), k = JSON.stringify(l); if (k === whoTxt) return; whoTxt = k; $('who').replaceChildren(...l.map(p => { const li = document.createElement('li'); li.style.setProperty('--t', COL[p.team]); li.className = p.away ? 'off' : ''; li.textContent = `${p.name}${p.me ? ' (du)' : ''}, ${ROLES[p.role].name}${p.away ? ', abwesend' : p.playing ? ', spielt' : ''}`; return li; }));
}
function finish() {
  state = 'end'; view.mode = 'end'; view.over = 0; if (document.pointerLockElement) document.exitPointerLock(); $('hud').hidden = true; $('endRows').classList.remove('go');
  const s = game.score, o = game.ranking(), L = game.W.goals[0], full = game.need(L), me = game.human.team; $('endTitle').textContent = o[0] === me ? 'Gewonnen! Die Stadt leuchtet.' : `Team ${TEAMS[o[0]].name} gewinnt.`;
  $('endRows').innerHTML = o.map(t => { // heller Teil: mitgebracht aus den Punkten, kräftiger Teil: im Finale eingefüllt, Strich dazwischen: der Start
    const all = Math.min(100, L.amt[t] / full * 100), from = Math.min(all, game.start(t) / full * 100);
    return `<div class="er" style="--t:${COL[t]};--from:${from}%;--all:${all}%"><b>${TEAMS[t].name}</b><div class="${from >= 30 ? '' : all < 70 ? 'few' : 'few far'}"><i></i><i></i><em>${s[t]} Punkte</em></div><span>${Math.floor(all + 0.01)} %</span></div>`;
  }).join('') + '<p class="key"><span>Start mit den Punkten</span><span>Im Finale eingefüllt</span></p>';
  $('endNote').textContent = `Koop-Events geschafft: ${game.stats.coop} von 2. Rettungen: ${game.stats.rescue}. Vom Regen abgewaschen: ${Math.round(game.stats.washed)} Felder.`;
  tune(o[0] === me ? [0, 4, 7, 12, 16] : [7, 4, 0]); $('winner').textContent = $('endTitle').textContent; $('winner').style.setProperty('--t', COL[o[0]]); $('winner').hidden = false; reel = { wait: 3.2 };
}
// Zeitraffer: erst der Sieg, dann die ganze Partie von oben, dann der Endstand
let reel = null; const REEL = 15;
function roll() { $('winner').hidden = $('end').hidden = true; film.tick(true); const p = film.player(); reel = { p, k: 0 }; view.startFilm(p); $('reel').hidden = false; $('reelBar').innerHTML = TEAMS.map((t, i) => `<i style="background:${COL[i]}"></i>`).join(''); }
function results() { reel = null; $('reel').hidden = $('winner').hidden = true; view.stopFilm(); view.mode = 'end'; view.over = 0.6; $('end').hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => $('endRows').classList.add('go'))); }
function reelStep(dt) {
  if (!reel) return; if (reel.wait) { if ((reel.wait -= dt) <= 0) roll(); return; }
  reel.k += dt; const p = reel.p, f = Math.min(1, reel.k / REEL), s = view.showFilm(Math.ceil(f * p.length)); if (s) { const m = Math.floor(s.t / 60), sec = String(Math.floor(s.t % 60)).padStart(2, '0'), ph = Sim.PHASES[s.pi]; $('reelTxt').textContent = `${m}:${sec}  ${ph ? ph.title : 'Geschafft!'}`; const all = Math.max(1, s.c.reduce((a, b) => a + b, 0)); [...$('reelBar').children].forEach((e, i) => { e.style.width = s.c[i] / all * 100 + '%'; }); }
  if (reel.k > REEL + 2) results();
}
$('skip').onclick = () => results(); $('replay').onclick = roll;

// ---------- Eingabe ----------
let mouse = false, drag = false;
const act = {
  help() { const h = game.human; if (game.swap) return game.swap(); if (camp) return; if (game.W.base[h.face] === h.team) toast('An der Basis brauchst du keine Hilfe.', '#24304f'); else if (h.tank >= 6 && h.lk) toast('Du kommst noch allein zurück.', '#24304f'); else match.help(); },
  port() { const h = game.human; if (h.port > 0 || game.W.base[h.face] !== h.team) match.port(); },
  map() { const h = game.human; map = !map; view.mode = map ? 'map' : 'play'; view.snap = !map; if (map) view.orbit = Math.atan2(h.p[2] - Sim.MID, h.p[0] - Sim.MID); },
  pause() { pause(true); }
};
const zoom = d => { view.dist = Math.max(4, Math.min(12, d)); };
pad = new Touch.Pad($('touch'), { look(dx, dy) { if (state === 'play' && !map) view.look(dx * 0.0075, dy * 0.0055); }, zoom(k) { if (state === 'play') zoom(view.dist * k); }, press(k) { if (state === 'play') act[k](); } });
// Laptops mit Touchscreen: Die Anzeige folgt dem, was gerade benutzt wird
function useTouch(on) { if (on !== touch) { touch = on; hintTxt = null; pad.clear(); } document.body.classList.toggle('touch', touch); if (view) view.setTouch(touch); }
addEventListener('pointerdown', e => { if (e.pointerType === 'touch') useTouch(true); else if (e.pointerType === 'mouse') useTouch(false); }, { capture: true });
const GAMEKEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'KeyQ', 'KeyR', 'KeyM', 'Tab'];
addEventListener('keydown', e => {
  if (!jukeBox.hidden && !e.repeat && (e.code === 'Escape' || e.code === 'KeyJ')) return music(false);
  if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
  if (e.code === 'KeyJ' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) return music(true);
  if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { mute = juke.mute = !mute; juke.level(); drawMusic(); toast(mute ? 'Ton aus' : 'Ton an', '#24304f'); }
  if (e.code === 'KeyF' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) measure();
  if (e.code === 'Escape' && !$('saga').hidden) { $('saga').hidden = true; return; }
  if (e.code === 'Escape' && !$('camp').hidden) { $('camp').hidden = true; return; }
  if (state === 'dry' && e.code === 'Escape') return dryGo();
  if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { if (state === 'play') return pause(true); if (state === 'pause') return pause(false); }
  if (state !== 'play' || e.ctrlKey || e.metaKey || e.altKey) return; if (GAMEKEYS.includes(e.code)) e.preventDefault(); keys.add(e.code); if (e.repeat) return;
  if (e.code === 'KeyQ') act.help(); if (game.swap && /^Digit[1-4]$/.test(e.code)) game.swap(+e.code[5] - 1); if (e.code === 'KeyR') act.port(); if (e.code === 'KeyM' || e.code === 'Tab') act.map();
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); mouse = false; if (!shared() && !touch) pause(true); });
const cv = $('c'); cv.addEventListener('mousedown', e => { if (state !== 'play' || touch) return; if (!document.pointerLockElement) { lock(); drag = true; } else if (e.button === 0) mouse = true; });
addEventListener('mouseup', () => { mouse = drag = false; });
addEventListener('mousemove', e => { if (state === 'play' && !map && (document.pointerLockElement || drag)) view.look(Math.max(-90, Math.min(90, e.movementX)) * 0.0026, Math.max(-90, Math.min(90, e.movementY)) * 0.0022); });
addEventListener('wheel', e => { if (state === 'play') zoom(view.dist + Math.sign(e.deltaY) * 0.7); }, { passive: true });
let hadLock = false; document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) hadLock = true; else if (hadLock) { hadLock = false; if (state === 'play') pause(true); } });
addEventListener('resize', () => view && view.size()); document.addEventListener('visibilitychange', () => { if (match) match.hide(document.hidden); if (ac) document.hidden ? ac.suspend() : ac.resume(); if (document.hidden) pause(true); });
addEventListener('pagehide', () => { if (link) { if (match && match.game) match.leave(); link.close(); } });
const K = (...c) => c.some(k => keys.has(k));
function input() {
  const h = game.human; if (state !== 'play') { h.wish = null; h.act = h.thick = false; return; } h.wish = map ? null : pad.x || pad.y ? view.wish(pad.y, pad.x) : view.wish((K('KeyW', 'ArrowUp') ? 1 : 0) - (K('KeyS', 'ArrowDown') ? 1 : 0), (K('KeyD', 'ArrowRight') ? 1 : 0) - (K('KeyA', 'ArrowLeft') ? 1 : 0));
  h.thick = K('ShiftLeft', 'ShiftRight') || pad.thick; h.act = K('Space', 'KeyE') || mouse || pad.held.has('act');
}

// ---------- Anzeige ----------
let marks = new Map(), hudT = 0, tut = 0, tutT = 0, hintT = 0, hintTxt = '', seenThick = false;
const KIND = { calm: ['Aufbau', '#0b78b8'], coop: ['Gemeinsam', '#1c9a55'], comp: ['Wettkampf', '#e0284a'], rain: ['Regen', '#52688c'], heat: ['Hitze', '#d96a00'] };
function buildHud() {
  if (!game.human) return; marks.forEach(m => m.remove()); marks.clear(); $('scores').innerHTML = TEAMS.map((t, i) => `<div class="sc ${i === game.human.team ? 'me' : ''}" style="--t:${COL[i]}"><small>${t.name}</small><span>0</span></div>`).join('');
  $('mates').innerHTML = game.snails.filter(s => s.team === game.human.team && s !== game.human).map(s => `<div class="mt" data-i="${game.snails.indexOf(s)}"><b>${s.name}</b> <span></span><div><i></i></div></div>`).join('');
  $('tankName').textContent = ROLES[game.human.role].name;
}
function toast(t, c, ms = 4200) { const d = el('to'); d.textContent = t; d.style.setProperty('--t', c); $('toasts').prepend(d); while ($('toasts').children.length > 4) $('toasts').lastChild.remove(); setTimeout(() => d.remove(), ms); }
function mark(id, x, y, z, html, cls, col, always) {
  let m = marks.get(id); if (!m) { m = el('mk', '<div></div>'); $('marks').append(m); marks.set(id, m); m.h = ''; } m.live = true;
  const [sx, sy, back] = view.screen(x, y, z), out = back || Math.abs(sx) > 0.9 || sy > 0.55 || sy < -0.56; if (out && !always) { m.style.display = 'none'; return; } m.style.display = '';
  let px = (sx + 1) / 2, py = (1 - sy) / 2; if (out) { const k = Math.min(1, 0.86 / Math.max(Math.abs(sx), 0.001)), l = Math.min(1, (sy > 0 ? 0.5 : 0.54) / Math.max(Math.abs(sy), 0.001)), q = Math.min(k, l); px = (sx * q + 1) / 2; py = (1 - sy * q) / 2; }
  m.style.transform = `translate(${(px * innerWidth).toFixed(1)}px,${(py * innerHeight).toFixed(1)}px)`; m.className = 'mk ' + cls + (out ? ' far' : ''); m.style.setProperty('--k', col); if (m.h !== html) { m.firstChild.innerHTML = html; m.h = html; }
}
function goalMarks() {
  const G = game, h = G.human, p = G.phase; marks.forEach(m => m.live = false); if (!p || h.gull) return;
  if (G.saga) { for (const [id, at, t, cls, c, far] of G.labels()) mark(id, ...at, t, cls, typeof c === 'number' ? COL[c] : c, far || (map && cls !== 'pot')); if (map) { const m = wp(h); mark('me', m[0], m[1] + 1.2, m[2], 'Du', 'base', COL[h.team], true); } return; }
  const close = G.heat && !camp ? G.W.goals.filter(g => g.pad.some(f => G.conn[h.team][f] && G.area[f * Sim.NT + h.team] > 0.2) && G.accepts(g, h.team) > 0).sort((a, b) => Math.hypot(a.x - h.p[0], a.z - h.p[2]) - Math.hypot(b.x - h.p[0], b.z - h.p[2])).slice(0, 3) : [];
  const near = camp && G.W.goals.filter(g => g.type === 'bomb' && g.face >= 0).sort((a, b) => Math.hypot(a.x - h.p[0], a.y - h.p[1], a.z - h.p[2]) - Math.hypot(b.x - h.p[0], b.y - h.p[1], b.z - h.p[2]))[0]; // in der Kampagne nur die nächste Bombe zeigen
  for (const g of G.W.goals) {
    if (near && g.type === 'bomb' && g !== near) continue;
    const room = G.accepts(g, h.team), d = Math.hypot(g.x - h.p[0], g.z - h.p[2]); if (room <= 0) continue; const mine = g.team === h.team, main = !g.perm || G.heat || mine, y = g.y + (g.type === 'bomb' && g.dir === 3 ? -2.2 : view.goals[g.id].h), need = G.need(g);
    let t; if (G.heat && !camp) { if (!close.includes(g)) continue; t = g.type === 'amph' ? 'Amphore' : g.name; } else if (mine) t = `${g.name}: noch ${Math.ceil(room)}`; else if (main) t = `${g.type === 'amph' ? g.name.split(' ')[1] : g.name}${room < 900 ? ': noch ' + Math.ceil(room) : ''}`; else { if (d > (g.type === 'bomb' ? 30 : 17) && !map) continue; t = g.type === 'bomb' ? `Farbbombe: noch ${Math.ceil(room)}` : `${g.name} ${Math.floor(g.amt[h.team])}/${need}`; }
    mark('g' + g.id, g.x, y, g.z, t, '', mine && !G.heat ? COL[h.team] : main ? (g.pair && (p.id === 'mix' || camp) ? MIXC['' + g.pair[0] + g.pair[1]] : KIND[p.kind][1]) : g.owner >= 0 ? COL[g.owner] : '#9fb0cc', main);
  }
  const b = G.W.bases[h.team]; if ((!b.start && h.tank < h.cap * 0.4) || (map && !b.start)) mark('base', b.x, b.y + 4, b.z, 'Basis', 'base', COL[h.team], true);
  if (camp) G.pots.forEach((p, i) => { if (!p.used) { const c = G.W.c, f = p.face * 3, n = Sim.DIRS[G.W.dir[p.face]]; if (map || Math.hypot(c[f] - h.p[0], c[f + 1] - h.p[1], c[f + 2] - h.p[2]) < 13) mark('t' + i, c[f] + n[0] * 1.3, c[f + 1] + (n[1] < 0 ? -1.6 : 1.3), c[f + 2] + n[2] * 1.3, `Farbtopf: ${p.v}`, 'pot', '#24304f'); } });
  if (camp && camp.L.collect) { // die nächste Perle ist immer angezeigt, die übrigen in Sichtweite
    const c = G.W.c, L = G.pearls.filter(p => !p.used).map(p => [p, Math.hypot(c[p.face * 3] - h.p[0], c[p.face * 3 + 1] - h.p[1], c[p.face * 3 + 2] - h.p[2])]).sort((a, b) => a[1] - b[1]);
    L.forEach(([p], i) => { const f = p.face * 3, n = Sim.DIRS[G.W.dir[p.face]]; mark('o' + p.face, c[f] + n[0] * 1.3, c[f + 1] + (n[1] < 0 ? -1.6 : 1.5), c[f + 2] + n[2] * 1.3, 'Perle', 'pot', '#e08a00', !i); });
  }
  if (camp && G.rival) { const s = G.rival; mark('r', s.p[0], s.p[1] + 1.2, s.p[2], G.mateName + (s.mode === 'stuck' || s.mode === 'port' ? ' sitzt fest' : ''), 'pl', COL[s.team], true); }
  for (const s of G.snails) if (s.team === h.team && s !== h && s.distress) mark('s' + s.id, s.p[0], s.p[1] + 1.3, s.p[2], s.name + ' sitzt fest!', 'sos', COL[s.team], true);
  for (const s of G.snails) if (s.peer && s !== h && !(s.distress && s.team === h.team)) { const d = Math.hypot(s.p[0] - h.p[0], s.p[1] - h.p[1], s.p[2] - h.p[2]); if (d < 18 || map) mark('p' + s.id, s.p[0], s.p[1] + 1.2, s.p[2], s.name, 'pl', COL[s.team]); }
  const eyes = G.snails.filter(s => s.team === h.team && s.role === 'scout'); // Was eine Späherin sieht, sieht das ganze Team
  for (const s of G.snails) if (s.team !== h.team && !s.peer && eyes.some(e => Math.hypot(s.p[0] - e.p[0], s.p[1] - e.p[1], s.p[2] - e.p[2]) < (e === h ? 20 : 13))) mark('e' + s.id, s.p[0], s.p[1] + 1.2, s.p[2], ROLES[s.role].name, 'pl', COL[s.team]);
  if (map) mark('me', h.p[0], h.p[1] + 1.2, h.p[2], 'Du', 'base', COL[h.team], true);
}
function hint() {
  if (camp) return kbd(touch ? game.hint() : game.hint().replaceAll('[Wechseln]', '[Q]'));
  const G = game, h = G.human, W = G.W, base = W.base[h.face] === h.team, con = h.lk, gi = W.padOf[h.face], g = gi >= 0 ? W.goals[gi] : null;
  if (h.gull) return `Die Flut hat dich erwischt! Eine Möwe bringt dich in ${Math.ceil(h.port)} s zur Basis. Deine Farbe ist weg.`;
  if (W.low[h.face] && G.level > 0.8 && G.level <= Sim.FLOOD && G.phase.tide) return 'Das Wasser steigt! Kriech an der Wand nach oben.';
  if (h.port > 0) return `Rückteleport: noch ${Math.ceil(h.port)} s. Bewegen bricht ab.`;
  const m = G.snails.find(s => s.team === h.team && s !== h && s.distress && G.near(s, h, 2.4)); if (m && h.tank > 1) return `<kbd>Leertaste</kbd> halten: ${m.name} Farbe geben`;
  if (G.heat && !h.lk && !base) return 'Du stehst abseits eurer Wege. Warte die Hitze ab oder nimm <kbd>R</kbd>.';
  if (h.distress) return G.snails.some(s => s.mate === h && s.mode === 'rescue') ? 'Hilfe ist unterwegs. Halte durch!' : 'Hilferuf läuft … Notfalls <kbd>R</kbd> für den Rückteleport';
  if (g && G.accepts(g, h.team) > 0) return h.tank > 0.5 ? (g.type === 'bomb' ? '<kbd>Leertaste</kbd> halten: Wer den letzten Rest einfüllt, färbt den ganzen Umkreis!' : `<kbd>Leertaste</kbd> halten: ${g.name} füllen`) : 'Speicher leer. Auf deiner Spur kommst du gratis zurück.';
  if (h.tank < 1 && !con && !base) return 'Abgeschnitten! <kbd>Q</kbd> ruft dein Team, <kbd>R</kbd> teleportiert dich langsam zurück';
  if (h.blocked > 0) return h.bwhy === 'dry' ? 'Zu trocken! In der Mittagshitze geht es nur auf eurer eigenen Spur weiter.' : h.bwhy === 'foreign' ? 'Gesperrt! Zum Übermalen fehlt dir Farbe.' : 'Zu wenig Farbe für neue Wege. Hol Nachschub an der Basis.';
  if (h.slow > 0) return `Du übermalst eine ${['', 'dünne', 'mittlere', 'dicke'][h.wallLev || 1]} fremde Spur. Das kostet ${G.R.over[h.wallLev || 1]}-mal so viel Farbe.`;
  if (tut === 0) return '<kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> zum Kriechen, Maus zum Umsehen';
  if (tut === 1) return G.W.map.tip;
  if (tut === 2) return 'Bring Farbe zu einer Kuppel mit eurer Fahne. Sie stehen drüben bei den anderen.';
  if (tut === 3) return 'Tipp: Fremde Farbe sperrt. Mit <kbd>Umschalt</kbd> wird deine Spur dicker und schwerer zu übermalen.';
  return '';
}
function hud(dt) {
  goalMarks(); marks.forEach((m, k) => { if (!m.live) { m.remove(); marks.delete(k); } });
  const G = game, h = G.human, p = G.phase, W = G.W; if (!p) return;
  const f = h.tank / h.cap; $('tankFill').style.height = f * 100 + '%'; $('tankNum').textContent = Math.floor(h.tank);
  if (tut === 0 && h.moving) { tutT += dt; if (tutT > 2.5) tut = 1; } else if (tut === 1 && W.dir[h.face] !== 2) { tutT += dt; if (tutT > 3.2) tut = 2; } else if (tut === 2 && h.giving === 1) { tut = 3; tutT = 0; } else if (tut === 3 && (tutT += dt) > 14) tut = 4;
  if ((hudT -= dt) > 0) return; hudT = 0.12;
  document.querySelector('.jar').classList.toggle('low', f < 0.12); const con = h.lk, base = W.base[h.face] === h.team;
  $('tankLine').textContent = base ? (f < 1 ? 'Tankt auf …' : 'Voll') : con ? 'Weg zur Basis frei' : 'Von der Basis abgeschnitten'; $('tankLine').classList.toggle('cut', !con && !base);
  const x = say4(hint()); if (x !== hintTxt) { hintTxt = x; $('hint').innerHTML = x; }
  if (touch) { const g = W.goals[W.padOf[h.face]]; $('give').classList.toggle('lit', h.tank > 0.5 && (!!(g && G.accepts(g, h.team) > 0) || G.snails.some(s => s.team === h.team && s !== h && s.distress && G.near(s, h, 2.4)))); $('hud').classList.toggle('map', map); $('event').classList.toggle('told', !camp && G.dur - G.left > 9); }
  alarm(G, h); if (camp) return campHud(G, h, f);
  const [kn, kc] = KIND[p.kind]; $('event').style.setProperty('--k', kc); $('evKind').textContent = kn; $('evTitle').textContent = p.title; $('evText').textContent = p.text; const fin = p.id === 'final'; $('evTime').textContent = fin ? '' : Math.max(0, Math.ceil(G.left)); $('evTime').classList.toggle('hot', !fin && G.left < 10 && p.kind !== 'rain'); $('evBar').hidden = fin; $('evBar').firstChild.style.width = Math.max(0, G.left / G.dur) * 100 + '%';
  const ty = { mix: 'amph', flip: 'amph', light: 'light', final: 'light', boats: 'boat' }[p.id];
  $('evGoals').innerHTML = !ty ? '' : W.goals.filter(g => g.type === ty).map((g, i) => {
    const n = G.need(g), bar = (a, c, m) => `<i style="width:${Math.min(100, a / m * 100)}%;background:${c}"></i>`, sum = Math.max(1, g.amt.reduce((a, b) => a + b, 0));
    const lab = g.type === 'amph' ? MIX['' + g.pair[0] + g.pair[1]] : g.type === 'boat' ? 'Boot ' + (i + 1) : g.name;
    const body = p.id === 'mix' ? g.pair.map(t => `<div>${bar(g.amt[t], COL[t], n)}</div>`).join('') : p.id === 'light' || p.id === 'final' ? ALL.map(t => `<div>${bar(g.amt[t], COL[t], n)}</div>`).join('') : p.id === 'boats' ? `<div>${g.owner >= 0 && g.done ? bar(1, COL[g.owner], 1) : ALL.map(t => bar(g.amt[t], COL[t], n * 4)).join('')}</div>` : `<div>${ALL.map(t => bar(g.amt[t], COL[t], sum)).join('')}</div>`;
    return `<div class="eg ${g.done ? 'done' : ''}">${lab}${g.done ? ' fertig' : ''}${body}</div>`;
  }).join('');
  if (link) { const hk = match.role === 'client' && performance.now() - match.lastPk > 1000, ms = Math.round((match.rtt || 0) / 10) * 10, t = !link.peers().size ? 'Allein im Raum ' + link.code : hk ? 'Verbindung hakt …' : match.role === 'host' ? `Raum ${link.code}, du leitest` : `Raum ${link.code}, ${ms} ms`; if ($('net').textContent !== t) $('net').textContent = t; $('net').className = hk ? 'bad' : ''; }
  [...$('scores').children].forEach((d, i) => { const v = d.lastChild, n = p.id === 'final' ? Math.floor(W.goals[0].amt[i] / G.need(W.goals[0]) * 100) + '%' : String(G.score[i]); if (v.textContent !== n) v.textContent = n; });
  const MODE = { go: 'liefert', home: 'tankt nach', rescue: 'rettet', stuck: 'sitzt fest', port: 'teleportiert', cut: 'kappt Wege', idle: 'wartet' };
  document.querySelectorAll('.mt').forEach(d => { const s = G.snails[+d.dataset.i]; d.children[1].textContent = s.human ? (s.distress ? 'sitzt fest' : 'spielt mit') : s.mate === h && s.mode === 'rescue' ? 'kommt zu dir' : MODE[s.mode] || ''; d.querySelector('i').style.width = s.tank / s.cap * 100 + '%'; d.classList.toggle('sos', s.distress); });
}
// Vorwarnung mit Countdown: Was kommt, und sitze ich dann fest?
let lastTick = 0;
const ALARM = { heat: ['Mittagshitze', 'Neue Farbe hält dann nicht. Bleibt auf eurer Spur!'], rain: ['Regenguss', 'Dünne Wege werden weggewaschen, dicke halten.'], tide: ['Flut'], storm: ['Unwetter', 'Trifft auch starke Wege. Nur ein voller Leuchtturm hilft.'] };
function alarm(G, h) {
  const n = G.alarm, on = !!n && G.left <= G.warn && !(n.id === 'storm' && G.W.goals[0].done), box = $('alarm'); if (box.hidden === on) box.hidden = !on; $('hud').classList.toggle('warn', on); $('event').classList.toggle('slim', on); if (!on) return;
  const sec = Math.max(0, Math.ceil(G.left)), [name, txt] = ALARM[n.id] || ALARM[n.kind], tide = n.kind === 'tide', safe = tide ? !G.W.low[h.face] : h.lk || G.W.base[h.face] === h.team;
  box.className = n.kind; $('hud').style.setProperty('--w', n.kind === 'heat' ? '#ff8a00' : tide ? '#0a6fae' : '#3d5a8c'); $('alHead').textContent = `${name} in ${sec} s`; $('alText').textContent = tide ? G.W.map.tide : txt; $('alYou').textContent = tide ? (safe ? 'Du bist hoch genug.' : 'Du bist zu tief!') : safe ? 'Du hast Anschluss.' : 'Du bist abgeschnitten!'; $('alYou').classList.toggle('bad', !safe);
  if (sec <= 5 && sec !== lastTick) snd(880, 0.1, 0.1, 'square'); lastTick = sec;
}
const CAUGHT = { guard: 'Erwischt! Pass den Moment ab.', jet: 'Weggespült! Warte, bis der Strahl versiegt.', sea: 'Untergegangen! Jemand muss auf dem Schalter bleiben.', flood: 'Das Meer war schneller!' };
function sagaEvent(e, h) {
  if (e.type === 'caught') { view.splash(wp(e.s), new THREE.Vector3(0, 1, 0), e.why === 'guard' ? h.team : '#bfeaff', 18, 1.5); toast(CAUGHT[e.why] || 'Noch einmal!', '#24304f'); snd(500, 0.7, 0.14, 'sine', 90); }
  if (e.type === 'gear' && e.open) { snd(110, 1.2, 0.12, 'sawtooth', 220); toast('Eine Brücke taucht auf!', '#a35f00'); } if (e.type === 'plate') snd(e.on ? 420 : 300, 0.12, 0.1, 'square', e.on ? 620 : 200);
  if (e.type === 'drop') { view.splash(wp(h), wn(e.face), '#39b6ff', 14, 1.2); toast(`Tropfen ${e.n} von ${game.drops.length}`, '#0b78b8'); tune([7 + e.n * 2, 14 + e.n * 2], 0.08); }
  if (e.type === 'trapped') { toast('Eine Wächterin sitzt fest!', COL[e.s.team]); tune([12, 7, 4, 0], 0.09, 'square'); } if (e.type === 'unlock') { toast('Der Brunnen ist offen!', '#0b78b8'); tune([0, 7, 12], 0.09); }
  if (e.type === 'freed') { const p = wp(e.s); view.splash(p, new THREE.Vector3(0, 1, 0), e.s.team, 20, 1.6); toast(`${ROLES[e.s.role].name} befreit!`, COL[e.s.team]); tune([0, 4, 7, 12], 0.09); }
  if (e.type === 'swap') { view.snap = true; view.up.copy(wn(e.s.face)); view.fwd.copy(view.heading(e.s)); $('tankName').textContent = ROLES[e.s.role].name; snd(520, 0.12, 0.1, 'sine', 780); }
  if (e.type === 'burst' && e.g.type === 'cheer') { view.splash([e.g.x, e.g.y, e.g.z], new THREE.Vector3(0, 1, 0), e.team, 14, 2); snd(262 * 2 ** ([0, 4, 7, 12][e.team] / 12), 0.35, 0.08, 'triangle'); }
}
let lastBlop = 0, boomT = -99;
function events() {
  const G = game, h = G.human;
  for (const e of G.events) {
    if (e.type === 'paint') { const v = wn(e.s.face); if (e.over ? Math.random() < 0.35 : e.s === h && !e.mine && Math.random() < 0.12) view.splash(wp(e.s), v, e.s.team, e.over ? 2 : 1, e.over ? 1 : 0.6); if (e.s === h && G.t - lastBlop > 0.13) { lastBlop = G.t; const f = 260 + 340 * (1 - e.s.tank / e.s.cap); if (e.mine && !e.over && !e.thick) {} else e.over ? snd(180, 0.16, 0.16, 'square', 90) : snd(f * (e.thick ? 0.7 : 1), 0.09, 0.09, 'sine', f * 1.6); } }
    if (e.type === 'score') {
      const d = $('scores').children[e.team]; if (d && h) { d.classList.add('pop'); setTimeout(() => d.classList.remove('pop'), 260); }
      if (h && e.at) { const [x, y, b] = view.screen(e.at.x, e.at.y + 3, e.at.z); if (!b && Math.abs(x) < 1 && Math.abs(y) < 1) { const p = el('pt'); p.textContent = (e.v > 0 ? '+' : '') + e.v; p.style.cssText = `left:${(x + 1) * 50}%;top:${(1 - y) * 50}%;--t:${COL[e.team]}`; $('hud').append(p); setTimeout(() => p.remove(), 1500); } }
      if (h && e.team === h.team && !G.over && e.why !== 'Lieferung') { toast(`${e.v > 0 ? '+' : ''}${e.v} ${e.why}`, COL[e.team]); if (e.v > 0) tune([7, 12], 0.07); }
    }
    if (e.type === 'done') { const g = e.g, v = view.goals[g.id], [gx, gy, gz] = g.body >= 0 ? G.out(G.W.bodies[g.body], [g.x, g.y, g.z]) : [g.x, g.y, g.z]; v.bounce = 1; const c = g.type === 'amph' ? MIXC['' + g.pair[0] + g.pair[1]] : g.owner >= 0 ? g.owner : 0; for (let i = 0; i < 4; i++) view.splash([gx, gy + 1 + i * 0.7, gz], new THREE.Vector3(0, 1, 0), g.type === 'light' ? i % 4 : c, 14, 1.7); if (h && !g.perm) toast(g.reach ? 'Der Brunnen sprudelt!' : `${g.name}: ${g.owner >= 0 && g.type === 'boat' ? 'geht an Team ' + TEAMS[g.owner].name : 'gefüllt!'}`, typeof c === 'number' ? COL[c] : c); }
    if (!h) continue;
    if (e.type === 'phase') { const k = e.phase.kind; tune(k === 'coop' ? [0, 4, 7, 11] : k === 'comp' ? [0, 1, 0, 6] : k === 'rain' ? [7, 3, 0] : k === 'heat' ? [12, 11, 7, 11] : [0, 7], 0.08, k === 'comp' ? 'square' : 'triangle'); if (e.phase.id === 'storm' || e.phase.id === 'flip') view.shake = 1; $('event').animate([{ scale: 1.12 }, { scale: 1 }], 350); }
    if (e.type === 'soon') tune([12, 7, 12, 7], 0.09, 'square');
    if (e.type === 'soon' && !G.alarm) toast(`Gleich: ${e.phase.title}`, '#24304f', 6000);
    if (e.type === 'result') toast(e.text, e.ok ? '#1c9a55' : '#24304f', 7000);
    if (e.type === 'distress' && e.s.team === h.team) { if (e.s === h) { snd(700, 0.25, 0.12, 'square', 1100); snd(700, 0.25, 0.12, 'square', 1100, 0.3); } else if (!(G.t - e.s.told < 15)) { e.s.told = G.t; toast(`${e.s.name} sitzt fest und ruft um Hilfe!`, COL[h.team]); snd(600, 0.2, 0.07, 'square', 900); } }
    if (e.type === 'swept') { view.splash(e.s.p, new THREE.Vector3(0, 1, 0), '#bfeaff', 18, 1.5); if (camp) { toast('Das Wasser war schneller. Zurück zum letzten Farbtopf!', '#0a6fae', 6000); snd(500, 0.7, 0.14, 'sine', 90); } else if (e.s === h) { toast('Weggespült! Deine Farbe ist verloren.', '#0a6fae', 6000); snd(500, 0.7, 0.14, 'sine', 90); [0, 1, 2].forEach(i => snd(1250, 0.22, 0.07, 'sawtooth', 820, 2.4 + i * 0.3)); } else if (e.s.team === h.team) toast(`${e.s.name} wurde weggespült.`, COL[h.team]); }
    if (e.type === 'bomb') { const d = Math.hypot(e.g.x - h.p[0], e.g.z - h.p[2]); snd(1100, 0.5, d < 25 ? 0.07 : 0.03, 'sine', 240); if (!(G.t - boomT < 40)) { boomT = G.t; toast('Eine Farbbombe ist aufgetaucht!', '#24304f'); } }
    if (e.type === 'burst' && e.g.type === 'bomb') { const d = Math.hypot(e.g.x - h.p[0], e.g.y - h.p[1], e.g.z - h.p[2]), v = Math.max(0.03, 0.22 * (1 - d / 40)); for (let i = 0; i < 4; i++) view.splash([e.g.x, e.g.y + 0.6 + i * 0.4, e.g.z], new THREE.Vector3(0, 1, 0), e.team, 22, 2.6); snd(130, 0.7, v, 'square', 30); snd(320, 0.35, v, 'sawtooth', 60); if (d < 16) view.shake = 1.2; if (camp) toast('Bumm! Der Weg ist frei.', COL[e.team]); else if (d < 25 || e.team === h.team) toast(`Team ${TEAMS[e.team].name} hat eine Farbbombe gezündet!`, COL[e.team]); }
    if (e.type === 'pot') { const n = wn(e.face); view.splash(wp(h), n, h.team, 16, 1.2); toast(`${G.saga ? 'Eimer' : 'Farbtopf'}: ${e.v} Farbe`, COL[h.team]); snd(300, 0.3, 0.12, 'sine', 900); }
    if (e.type === 'pearl') { view.splash(wp(h), wn(e.face), '#fff6d8', 12, 1.2); toast(`Perle ${G.gems} von ${G.pearls.length}`, '#ffb800'); tune([12, 16, 19], 0.08); }
    if (e.type === 'rescued' && e.m === h) toast(`${e.s.name} hat dich gerettet!`, COL[h.team]); if (e.type === 'full' && e.s === h) snd(500, 0.15, 0.08, 'sine', 900); if ((e.type === 'empty' || e.type === 'wall') && e.s === h) snd(150, 0.12, 0.1, 'square', 100);
    if (G.saga) sagaEvent(e, h);
    if (e.type === 'port' && camp && G.dryStart) toast(`Zurück ${G.pots.some(p => p.used) ? `am letzten ${G.saga ? 'Eimer' : 'Farbtopf'}` : 'am Anfang'}. Spur und Perlen seitdem sind weg.`, '#24304f');
    if (e.type === 'ported') view.splash(wp(e.s), new THREE.Vector3(0, 1, 0), e.s.team, 16, 1.4), e.s === h && (view.snap = true);
  }
  G.events.length = 0;
}

// ---------- Schleife ----------
function frame(dt, raw = dt) {
  if (state === 'pause' && !shared()) { if (match && link) { match.sendT -= dt; if (match.sendT <= 0) { match.sendT = 0.1; match.push(); } } view.render(); return; }
  if (state === 'menu') { if (!game.over) { acc = Math.min(acc + dt, 0.1); while (acc >= 1 / 60 && !game.over) { acc -= 1 / 60; game.mark(); game.step(1 / 60); } } if (match) match.step(raw); lobby(dt); if (state !== 'menu') return; }
  else {
    if (game.human && state !== 'load' && !game.over) input(); match.step(raw); if (match.moved) return enter(match.moved);
    if (state === 'load') { loadT += dt; if (match.synced()) begin(); else if (loadT > 15 || game.over) { menu(); say('Einsteigen hat nicht geklappt. Vielleicht ist kein Platz mehr frei.'); return; } }
    else if (!game.human) { menu(); say('Dein Platz ist nicht mehr frei.'); return; }
  }
  if (state === 'load') game.events.length = 0; else events(); if (game.over && (state === 'play' || state === 'pause')) { $('pause').hidden = true; camp ? levelDone() : finish(); } if (game.over && state === 'menu') { game = demoGame(); view.load(game); }
  if (film && film.g === game && !(reel && reel.p)) film.tick(); reelStep(dt); view.mix = game.over || state === 'load' ? 1 : state === 'menu' ? acc * 60 : match.role === 'host' ? match.acc * 60 : 1; view.update(dt); view.cam.updateMatrixWorld(); if (state === 'play' || state === 'pause' || state === 'dry') hud(dt); view.render();
}
function loop(t) { const raw = t - last || 16, dt = Math.min(0.05, raw / 1000); last = t; if (!window.__stop) { if (raw < 400) view.tuneSpeed(raw); const a = performance.now(); frame(dt, Math.min(0.1, raw / 1000)); if (raw < 400) meter(raw, performance.now() - a); } requestAnimationFrame(loop); }
// ---------- Messanzeige (Taste F) ----------
const box = $('meter'), log = { ms: [], js: [], at: 0 };
function measure() { box.hidden = !box.hidden; log.ms = []; log.js = []; log.at = 300; box.textContent = 'Misst …'; }
$('gauge').onclick = () => { measure(); pause(false); };
function meter(raw, js) {
  if (box.hidden) return; log.ms.push(raw); log.js.push(js); if (log.ms.length > 300) { log.ms.shift(); log.js.shift(); } if ((log.at -= raw) > 0) return; log.at = 500;
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, n = (v, d = 1) => v.toFixed(d).replace('.', ','), top = a => a.slice().sort((x, y) => y - x)[Math.floor(a.length / 100)], i = view.r.info.render, c = view.r.domElement;
  box.textContent = [`${n(1000 / mean(log.ms), 0)} Bilder pro Sekunde`, `Bildabstand ${n(mean(log.ms))} ms, langsamste ${n(top(log.ms))} ms`, `Rechnen ${n(mean(log.js))} ms, langsamste ${n(top(log.js))} ms`, `Grafikkarte ${view.gpu ? n(view.gpu) + ' ms' : 'nicht messbar'}`, `${c.width} x ${c.height}, Grafik ${set.gfx}${set.gfx === 'auto' ? ' ' + view.q : ''}`, `${i.calls} Aufrufe, ${Math.round(i.triangles / 1000)} Tsd. Dreiecke`, view.card].join('\n');
}
const GFX = { auto: 'Automatisch', hoch: 'Hoch', mittel: 'Mittel', niedrig: 'Niedrig', sparsam: 'Sparsam' };
function drawGfx() { document.querySelectorAll('.gfx').forEach(d => { d.innerHTML = Object.entries(GFX).map(([k, n]) => `<button data-g="${k}" aria-pressed="${set.gfx === k}">${n}</button>`).join(''); d.nextElementSibling.hidden = !view || view.plain === (set.gfx === 'sparsam'); }); }
document.querySelectorAll('.gfx').forEach(d => { d.onclick = e => { const b = e.target.closest('button'); if (!b) return; set.gfx = b.dataset.g; save(); drawGfx(); view.setQuality(set.gfx); }; });
drawMenu(); drawGfx(); drawMusic();
try {
  if (!window.THREE) throw new Error('Die 3D-Bibliothek konnte nicht geladen werden. Bitte lade die Seite neu.');
  view = new View($('c'), set.gfx === 'sparsam'); useTouch(touch); drawGfx(); view.setQuality(set.gfx); $('soft').hidden = !view.soft; if (view.soft) $('soft').textContent = 'Dein Browser zeichnet das Spiel gerade ohne Grafikkarte, deshalb ruckelt es. Schalte in den Browser-Einstellungen unter „System“ die Grafik- oder Hardwarebeschleunigung ein und starte den Browser neu.'; menu(); $('start').disabled = false; startLabel(); requestAnimationFrame(loop); const c = Raum.cleanCode(location.hash); if (c.length === 5) room(c, true);
} catch (e) { console.error(e); $('start').textContent = 'Geht gerade nicht'; $('err').textContent = window.THREE ? 'Dein Browser konnte die 3D-Grafik nicht starten. Aktiviere die Hardwarebeschleunigung oder probiere Chrome, Edge oder Firefox am PC.' : e.message; }
window.__fs = { juke, get game() { return game; }, get view() { return view; }, get match() { return match; }, get link() { return link; }, get state() { return state; }, frame, start, keys, pad, level, openCamp, saga, sagaLevel };
}
