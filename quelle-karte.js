// Farbschlacht: Weltkarte der Hauptkampagne. Fortschritt, Geschichte, freigeschaltete Hüte und Schneckenhäuser.
(function () {
'use strict';
const LEVELS = Quelle.LEVELS, CH = LEVELS.CHAPTERS, KEY = 'farbschlacht-quelle', C = ['#ff3b5c', '#ffc414', '#17b04b', '#1c8dff'];
// Inseln: je Kapitel eine Landmasse, als weiche Form um ihre Orte
const LAND = ['M2 86C0 70 1 44 5 40c5-5 11 0 11 10 9 2 15 11 12 20-3 9-9 9-12 16-3 6-12 7-14 0Z', 'M12 32C10 21 18 15 27 20c6 2 8-8 16-10 9-2 14 6 10 13-3 7-10 6-10 14 0 10-9 15-15 10-5-4-13-6-16-15Z', 'M50 42c-3-8 3-15 10-15 2-9 9-15 16-12 8 3 6 13 1 18 2 5 2 11-1 18-3 8-14 8-15 0-4-2-9-3-11-9Z', 'M30 82c-3-9 4-14 11-13 1-8 6-14 13-12 7 1 8 9 5 15 7 1 9 9 5 15-4 7-14 5-19 1-6 2-13 1-15-6Z', 'M68 82c-2-7 4-13 11-11 2-8 7-13 13-12 6 1 7 9 4 15-2 6-7 5-10 10-4 6-16 6-18-2Z', 'M79 38c-3-7 0-10 4-16 3-5 7-5 10 0 4 6 7 9 4 16-2 6-16 6-18 0Z'];

function create(o) {
  const $ = o.$; let S = { done: {}, hat: 'ohne', home: 'glatt', all: false }, at = 0, closet = false; try { S = { ...S, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }, has = L => S.done[L.id] ? S.done[L.id].s : [0, 0, 0], beat = L => !!has(L)[0];
  const pearls = () => LEVELS.reduce((a, L) => a + (S.done[L.id] ? S.done[L.id].g || 0 : 0), 0), sum = () => LEVELS.reduce((a, L) => a + has(L).reduce((x, y) => x + y, 0), 0), first = () => { const i = LEVELS.findIndex(L => !beat(L)); return i < 0 ? LEVELS.length : i; };
  const open = i => S.all || i <= first() || beat(LEVELS[i]), final = () => beat(LEVELS[LEVELS.length - 1]), free = n => n < 0 ? final() : pearls() >= n;
  const wear = () => { Tracht.hat = S.hat; Tracht.home = S.home; };
  const town = (L, i) => { const b = beat(L), k = (n, w = '#fff') => b ? C[(i + n) % 4] : w, ln = 'stroke="#1d2a4d" stroke-width="2" stroke-linejoin="round"'; return L.id === 'grauer' ? `<svg viewBox="0 0 48 44"><path d="M3 40c0-6 8-8 14-8h20c5 0 6-4 6-9l3-8 1 0v14c0 8-4 11-12 11Z" fill="${b ? '#ff9d5c' : '#a9b2c2'}" ${ln}/><circle cx="21" cy="22" r="14" fill="${b ? C[3] : '#dfe5ef'}" ${ln}/><path d="M21 22m-8 0a8 8 0 1 1 8 8 5 5 0 1 1 0-10" fill="none" stroke="${b ? '#ffc414' : '#8d9bb8'}" stroke-width="3"/><circle cx="42" cy="13" r="4" fill="#fff" ${ln}/></svg>` : `<svg viewBox="0 0 48 44"><rect x="3" y="22" width="15" height="19" fill="${k(0)}" ${ln}/><rect x="30" y="18" width="15" height="23" fill="${k(1)}" ${ln}/><path d="M14 20a10 10 0 0 1 20 0Z" fill="${k(2, '#dfe5ef')}" ${ln}/><rect x="14" y="20" width="20" height="21" fill="${b ? '#fff' : '#f4f7fc'}" ${ln}/><path d="M24 25c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9Z" fill="${b ? '#39b6ff' : '#c3cddf'}"/><path d="M24 10V4" ${ln}/></svg>`; };
  function draw() {
    const now = first(); $('sagaSum').textContent = `${sum()} von ${LEVELS.length * 3} Sternen, ${pearls()} Perlen`; $('sagaDress').textContent = closet ? 'Weltkarte' : 'Kleiderschrank'; $('saga').classList.toggle('closet', closet); if (closet) return drawCloset();
    const P = LEVELS.map(L => L.at), way = P.slice(1).map((p, i) => { const a = P[i], m = [(a[0] + p[0]) / 2 + (p[1] - a[1]) * 0.12, (a[1] + p[1]) / 2 - (p[0] - a[0]) * 0.12]; return `<path d="M${a} Q${m} ${p}" fill="none" stroke="${beat(LEVELS[i]) ? '#ffc414' : '#ffffffb0'}" stroke-width="${beat(LEVELS[i]) ? 1.1 : 0.7}" stroke-dasharray="${beat(LEVELS[i]) ? '0' : '1.4 1.6'}" stroke-linecap="round"/>`; }).join('');
    $('sagaMap').innerHTML = `<svg class="sea" viewBox="0 0 100 92" preserveAspectRatio="none" aria-hidden="true">${LAND.map((d, c) => { const n = LEVELS.filter(L => L.ch === c), b = n.filter(beat).length / n.length; return `<path d="${d}" fill="none" stroke="#ffffff55" stroke-width="3.4"/><path d="${d}" fill="${b === 1 ? '#ffe9b0' : b ? '#fff5da' : '#eef3fa'}" stroke="${b === 1 ? '#1c9a55' : '#9fb4cf'}" stroke-width=".8"/>`; }).join('')}${way}</svg>` + LEVELS.map((L, i) => `<button data-i="${i}" style="left:${L.at[0]}%;top:${L.at[1] / 0.92}%" class="${i === now ? 'next' : ''}${beat(L) ? ' has' : ''}" aria-pressed="${i === at}" aria-label="${L.title}${open(i) ? '' : ', noch verschlossen'}" ${open(i) ? '' : 'disabled'}>${town(L, i)}<b>${i + 1}</b></button>`).join('');
    const L = LEVELS[at], c = CH[L.ch], s = has(L), W = ['Ort gerettet', `Alle ${L.pearls.length} Perlen gefunden`, Kampagne.goalText(L)];
    $('sagaBrief').innerHTML = `<div><small>Kapitel ${L.ch + 1}: ${c.title}</small><h2>${L.title}</h2><p class="tale">${c.text}</p><p>${L.text}</p><ul>${W.map((w, i) => `<li class="${s[i] ? 'has' : ''}">${s[i] ? '★' : '☆'} ${w}</li>`).join('')}</ul></div><div class="act"><button class="big" id="sagaGo">Los geht’s</button>${S.all || final() ? '' : '<button id="sagaAll">Alle Orte öffnen</button>'}</div>`;
  }
  function drawCloset() {
    const row = (T, k, cur) => T.map(([id, name, n]) => `<button data-${k}="${id}" aria-pressed="${cur === id}" ${free(n) ? '' : 'disabled'}>${name}<small>${free(n) ? '' : n < 0 ? 'nach dem Finale' : `ab ${n} Perlen`}</small></button>`).join('');
    $('sagaMap').innerHTML = `<div class="closet"><h3>Hut</h3><div class="pick">${row(Tracht.HATS, 'hat', S.hat)}</div><h3>Schneckenhaus</h3><div class="pick">${row(Tracht.HOMES, 'home', S.home)}</div></div>`; $('sagaBrief').innerHTML = `<div><h2>Kleiderschrank</h2><p>Du hast ${pearls()} von ${LEVELS.reduce((a, L) => a + L.pearls.length, 0)} Perlen. Je mehr du findest, desto mehr Auswahl gibt es. Deine Schnecke trägt alles auch in anderen Partien.</p></div>`;
  }
  $('sagaBtn').onclick = () => api.open(); $('sagaX').onclick = () => { $('saga').hidden = true; }; $('sagaDress').onclick = () => { closet = !closet; draw(); };
  $('sagaMap').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (closet) { if (b.dataset.hat) S.hat = b.dataset.hat; else S.home = b.dataset.home; save(); wear(); const q = b.dataset.hat ? `[data-hat=${S.hat}]` : `[data-home=${S.home}]`; draw(); $('sagaMap').querySelector(q).focus(); return; } at = +b.dataset.i; draw(); $('sagaMap').querySelector(`[data-i="${at}"]`).focus(); };
  $('sagaBrief').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'sagaGo') return o.play(LEVELS[at]); S.all = true; save(); draw(); };
  const api = {
    open(L) { closet = false; const i = L ? LEVELS.indexOf(L) : Math.min(first(), LEVELS.length - 1); at = open(i) ? i : Math.min(first(), LEVELS.length - 1); $('campEnd').hidden = true; $('saga').hidden = false; draw(); },
    next(L) { return LEVELS[LEVELS.indexOf(L) + 1] || null; },
    beat,
    won(L, r) { const T = [...Tracht.HATS, ...Tracht.HOMES], was = T.filter(t => free(t[2])), old = S.done[L.id] || { s: [0, 0, 0], g: 0 }; S.done[L.id] = { s: r.stars.map((x, i) => x || old.s[i] ? 1 : 0), g: Math.max(old.g || 0, r.gems), v: Math.min(old.v ?? 1e9, r[L.star[0]]) }; save(); return T.filter(t => free(t[2]) && !was.includes(t)).map(t => t[1]); },
    note(off, room) { $('sagaBtn').disabled = off; const i = first(); $('sagaNote').textContent = room ? 'Allein spielbar, sobald du den Raum verlässt.' : final() ? `${sum()} von ${LEVELS.length * 3} Sternen, ${pearls()} Perlen` : sum() ? `Weiter mit: ${LEVELS[i].title}` : 'Die große Kampagne: Alle Brunnen sind leer. Rette 15 Orte in sechs Kapiteln.'; }
  };
  wear(); return api;
}
window.Saga = { create };
})();
