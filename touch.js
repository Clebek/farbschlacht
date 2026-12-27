// Farbschlacht: Steuerung mit den Fingern. Links entsteht der Joystick unter dem Daumen, rechts wischen dreht die Kamera.
{
const REACH = 46, DEAD = 0.22; // Weg des Knopfs in Pixeln und Anteil davon, ab dem die Schnecke loskriecht

class Pad {
  /** on: look(dx, dy) in Pixeln, zoom(Faktor), press(Name) für Knöpfe mit data-do. Gehaltene Knöpfe stehen in held */
  constructor(root, on) {
    this.x = this.y = 0; this.held = new Set(); this.thick = false; this.root = root; this.on = on; this.id = null; this.eyes = new Map();
    this.stick = root.querySelector('.stick'); this.knob = this.stick.firstElementChild;
    const left = root.querySelector('.left'), right = root.querySelector('.right');
    // Ohne das hier deutet Safari schnelles Tippen als Zoomen und Wischen am Rand als "Zurück"
    root.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); root.addEventListener('contextmenu', e => e.preventDefault());
    left.addEventListener('pointerdown', e => { if (this.id !== null) return; this.id = e.pointerId; this.grab(left, e); const r = REACH + 20; this.ox = Math.max(r, e.clientX); this.oy = Math.min(innerHeight - r, e.clientY); this.stick.classList.add('on'); this.stick.style.left = this.ox + 'px'; this.stick.style.top = this.oy + 'px'; this.move(e); });
    left.addEventListener('pointermove', e => { if (e.pointerId === this.id) this.move(e); });
    right.addEventListener('pointerdown', e => { this.grab(right, e); this.eyes.set(e.pointerId, [e.clientX, e.clientY]); });
    right.addEventListener('pointermove', e => {
      const p = this.eyes.get(e.pointerId); if (!p) return; const gap = () => { const [a, b] = [...this.eyes.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }, two = this.eyes.size === 2, was = two ? gap() : 0, dx = e.clientX - p[0], dy = e.clientY - p[1];
      p[0] = e.clientX; p[1] = e.clientY; if (two) on.zoom(was / Math.max(20, gap())); else on.look(dx, dy);
    });
    for (const b of root.querySelectorAll('button')) {
      const hold = b.dataset.hold, k = hold || b.dataset.do;
      b.addEventListener('pointerdown', e => { this.grab(b, e); b.classList.add('down'); if (hold) this.held.add(k); else if (k === 'thick') this.setThick(!this.thick); else on.press(k); });
      b.up = () => { b.classList.remove('down'); if (hold) this.held.delete(k); };
    }
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) root.addEventListener(t, e => { if (e.pointerId === this.id) this.release(); this.eyes.delete(e.pointerId); if (e.target.up) e.target.up(); });
  }
  grab(el, e) { try { el.setPointerCapture(e.pointerId); } catch (x) {} }
  move(e) {
    let x = (e.clientX - this.ox) / REACH, y = (e.clientY - this.oy) / REACH; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    this.knob.style.transform = `translate(${x * REACH}px,${y * REACH}px)`; const go = l > DEAD; this.x = go ? x : 0; this.y = go ? -y : 0;
  }
  release() { this.id = null; this.x = this.y = 0; this.stick.classList.remove('on'); this.stick.style.left = this.stick.style.top = this.knob.style.transform = ''; }
  setThick(on) { this.thick = on; const b = this.root.querySelector('[data-do=thick]'); b.classList.toggle('lit', on); b.setAttribute('aria-pressed', on); }
  /** alles loslassen, etwa bei Pause; die dicke Spur bleibt nur innerhalb einer Partie gewählt */
  clear(fresh) { this.release(); this.eyes.clear(); this.held.clear(); for (const b of this.root.querySelectorAll('button')) b.classList.remove('down'); if (fresh) this.setThick(false); }
}

// Hinweise nennen Tasten. Auf dem Handy heißen sie wie die Knöpfe
const WORDS = [
  [/(<kbd>[WASD]<\/kbd> ?){4} ?zum Kriechen, (die )?Maus (dreht die Kamera|zum Umsehen)/, 'Linker Daumen: kriechen. Rechts wischen: umsehen'], [/Halte <kbd>Umschalt<\/kbd>/g, 'Tippe auf <kbd>Dick</kbd>'],
  [/<kbd>Umschalt<\/kbd>/g, '<kbd>Dick</kbd>'], [/<kbd>Leertaste<\/kbd>/g, '<kbd>Farbe</kbd>'], [/<kbd>Q<\/kbd>/g, '<kbd>Hilfe</kbd>'], [/<kbd>R<\/kbd>/g, '<kbd>Zurück</kbd>']];
const words = t => WORDS.reduce((s, [a, b]) => s.replace(a, b), t);

window.Touch = { Pad, words, first: matchMedia('(hover: none) and (pointer: coarse)').matches };
}
