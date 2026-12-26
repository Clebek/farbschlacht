# Farbschlacht

Cartoon-Schnecken malen eine griechische Inselstadt an, allein oder gemeinsam im Browser (PC, Tastatur und Maus).

## Gemeinsam spielen
1. Name eintragen und **Raum öffnen**.
2. **Einladungslink kopieren** und verschicken, oder den fünfstelligen Code durchgeben.
3. Alle wählen Team und Schnecke, eine Person drückt **Partie starten**. Freie Schnecken spielt der Computer.

Wer später kommt, kann einsteigen. Wer geht, wird vom Computer ersetzt.

## Wenn es ruckelt
Taste **F** zeigt Bilder pro Sekunde, Rechenzeit und die benutzte Grafikkarte. Im Menü und in der Pause lässt sich die Grafik auf Hoch, Mittel, Niedrig oder Sparsam (schlichtere Stadt, für einfache PCs) stellen; Automatisch senkt die Auflösung nur, wenn es nötig ist und hilft.

## Aufbau
Reine Webseite ohne Build-Schritt. Lokal starten: `npx http-server .`

| Datei | Inhalt |
| --- | --- |
| `sim.js` | Spielregeln und Computerschnecken, ohne Grafik |
| `net.js` | Gemeinsamer Spielstand, unabhängig von der Art der Verbindung |
| `film.js` | Aufzeichnung und Zeitraffer der Partie |
| `link.js` | Verbindung zwischen den Browsern (eigener Server oder WebRTC über PeerJS), Räume und Codes |
| `server/` | Kleiner Vermittlungsserver für Cloudflare Workers |
| `view.js` | 3D-Darstellung mit Three.js |
| `main.js` | Eingabe, Menü, Anzeige, Spielschleife |
| `vendor/` | Three.js, PeerJS und Schriften mit Lizenzen |
| `test/netztest.js` | Simuliert mehrere Spieler mit Verzögerung und Paketverlust: `node test/netztest.js` |
| `test/rollentest.js` | Vergleicht die Rollen in Testpartien: `node test/rollentest.js` |

## Eigener Spielserver
Der Ordner `server/` enthält einen kleinen Server, der die Nachrichten eines Raums weiterreicht. Er läuft im Gratis-Tarif von Cloudflare und kennt weder Spielregeln noch speichert er etwas.

Die veröffentlichte Webseite nutzt `farbschlacht-server.farbschlacht-insel.workers.dev`. Für einen eigenen Server:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/clebek/farbschlacht/tree/main/server)

Danach die Adresse (`wss://farbschlacht-server.….workers.dev`) in `link.js` bei `SERVER` eintragen. Wer das Spiel unter einer anderen Webadresse anbietet, trägt sie in `server/src/index.js` bei `HOSTS` ein. Lokal starten: `cd server && npm install && npm run dev`.

## Verbindung ohne eigenen Server
Ist `SERVER` leer, verbinden sich die Browser direkt miteinander. Beim Finden hilft der kostenlose Vermittlungsdienst von PeerJS. Klappt die direkte Verbindung nicht, läuft das Spiel über den kostenlosen Ausweichserver Open Relay von Metered. Dabei sehen Mitspieler und Dienste technisch bedingt die IP-Adresse.
