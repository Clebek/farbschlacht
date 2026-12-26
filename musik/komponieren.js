// Berechnet die Musik des Spiels neu: node musik/komponieren.js [Stück …]. Braucht ffmpeg mit libvorbis.
// Die OGG-Dateien liegen in godot/musik, die Webseite lädt sie von dort mit.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), stuecke = require('./stuecke.js'), { reseed } = require('./klang.js');
const names = process.argv.slice(2), dir = path.join(__dirname, '../godot/musik'); fs.mkdirSync(dir, { recursive: true });
for (const n of names.length ? names : Object.keys(stuecke)) {
  reseed(4711); const s = stuecke[n]().finish(), f = path.join(dir, n + '.ogg'), r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', '-', '-c:a', 'libvorbis', '-q:a', '2', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', f], { input: s.wav(), maxBuffer: 1e9 });
  if (r.status) throw Error(String(r.stderr)); console.log(`${n}: ${(s.n / 44100).toFixed(1)} s, Spitze ${s.peak.toFixed(2)}, ${(fs.statSync(f).size / 1024).toFixed(0)} KB`);
}
