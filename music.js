// Farbschlacht: Hintergrundmusik. Die Stücke sind eigens für das Spiel berechnet (musik/komponieren.js)
{
const SONGS = [
  ['mix', 'Abwechselnd', 'Alle Stücke nacheinander'], ['polka', 'Schneckenpolka', 'Tuba, Klarinette und Kazoo'], ['sirtaki', 'Sirtaki im Schneckentempo', 'Fängt gemütlich an, wird immer schneller'], ['funk', 'Schleimspur-Funk', 'Slap-Bass und ein ernstes Kazoo'],
  ['calypso', 'Muschel-Calypso', 'Steeldrum am Strand'], ['turbo', 'Turbo-Schnecke', 'Verfolgungsjagd im alten Videospiel'], ['siesta', 'Siesta am Hafen', 'Ukulele und Pfeifen, ganz ruhig'], ['aus', 'Keine Musik', 'Nur die Töne des Spiels']];
const IDS = SONGS.map(s => s[0]).filter(k => k !== 'mix' && k !== 'aus'), FADE = 1.5;

class Jukebox {
  /** onChange: wird gerufen, wenn ein anderes Stück läuft oder das Laden scheitert */
  constructor(pick, vol, onChange) { this.pick = SONGS.some(s => s[0] === pick) ? pick : 'mix'; this.vol = vol; this.mute = this.failed = false; this.now = null; this.onChange = onChange; this.queue = []; this.turn = 0; }
  /** Browser erlauben Ton erst nach dem ersten Klick, bis dahin gibt es keinen AudioContext */
  start(ac) { if (this.ac) return; this.ac = ac; this.out = ac.createGain(); this.out.gain.value = 0; this.out.connect(ac.destination); this.level(); this.go(); }
  level() { if (this.ac) this.out.gain.setTargetAtTime(this.mute ? 0 : (this.vol / 100) ** 2, this.ac.currentTime, 0.06); }
  choose(pick) { if (pick === this.pick) return; this.pick = pick; this.queue = []; this.go(); }
  next() { // beim ersten Mal der Reihe nach ab der Polka, danach gemischt
    if (!this.queue.length) { this.queue = IDS.slice(); if (this.mixed) { for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; } if (this.queue[0] === this.now) this.queue.push(this.queue.shift()); } this.mixed = true; } return this.queue.shift();
  }
  stop() { const s = this.src; this.src = null; if (!s) return; const t = this.ac.currentTime; s.onended = null; s.fade.gain.cancelScheduledValues(t); s.fade.gain.setTargetAtTime(0, t, 0.08); s.stop(t + 0.5); }
  async go() {
    if (!this.ac) return; const my = ++this.turn, mix = this.pick === 'mix', id = this.pick === 'aus' ? null : mix ? this.next() : this.pick; this.stop(); this.failed = false; this.now = id; this.onChange(); if (!id) return;
    try {
      const r = await fetch(`godot/musik/${id}.ogg?v=1`); if (!r.ok) throw new Error('HTTP ' + r.status); const b = await this.ac.decodeAudioData(await r.arrayBuffer()); if (my !== this.turn) return;
      const s = this.ac.createBufferSource(), t = this.ac.currentTime + 0.05; s.buffer = b; s.loop = !mix; s.fade = this.ac.createGain(); s.connect(s.fade).connect(this.out); s.start(t);
      if (mix) { s.fade.gain.setValueAtTime(1, t + b.duration - FADE); s.fade.gain.linearRampToValueAtTime(0, t + b.duration); s.onended = () => { if (my === this.turn) this.go(); }; } this.src = s;
    } catch (e) { if (my !== this.turn) return; console.warn('Musik:', e); this.failed = true; this.now = null; this.onChange(); }
  }
}
window.Musik = { SONGS, Jukebox };
}
