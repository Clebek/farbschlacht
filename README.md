# Farbschlacht

Cartoon-Schnecken malen eine griechische Inselstadt an, allein oder gemeinsam im Browser: am PC mit Tastatur und Maus, auf Handy und Tablet mit den Fingern.

Wer mitarbeiten möchte: [Spielregeln und Entscheidungen](docs/spielregeln-und-entscheidungen.md) erklärt, wie das Spiel funktioniert, was festgelegt ist und was noch offen ist.

## Gemeinsam spielen
1. Name eintragen und **Raum öffnen**.
2. **Einladungslink kopieren** und verschicken, oder den fünfstelligen Code durchgeben.
3. Alle wählen Team und Schnecke, eine Person drückt **Partie starten**. Freie Schnecken spielt der Computer.

Wer später kommt, kann einsteigen. Wer geht, wird vom Computer ersetzt.

## Auf dem Handy
Dieselbe Adresse öffnen und das Handy quer halten. Linker Daumen kriecht, rechts wischen dreht die Kamera, zwei Finger ändern den Abstand. **Farbe** halten gibt Farbe ab, **Dick** schaltet die dicke Spur um, oben rechts sitzen **Karte**, **Zurück** und **Hilfe**. Handys starten mit der Grafikstufe Sparsam. Bilder pro Sekunde zeigt „Messanzeige“ in der Pause.

## Einführungskampagne

Über den gelben Knopf im Menü. Zuerst kommen sechs Lektionen, die jede Regel einzeln erklären:

1. Der Brunnen: Farbe geht aus, auf der eigenen Spur zurück, nachfüllen
2. Wände und Decken: überall entlangkriechen
3. Die fremde Spur: teuer übermalen und in mehreren Gängen liefern
4. Das Duell: gegen eine Computerschnecke, abgeschnitten werden, nach Hause teleportieren, selbst abschneiden
5. Bombe, Boot und Quelle: Farbbombe und alle Ziele außer dem Leuchtturm
6. Gemeinsam mischen: eine Amphore mit einer Partnerin aus einem anderen Team füllen

Dahinter folgen neun Kletterlevel für eine einzelne Schnecke. Jedes hat drei Sterne: geschafft, alle Perlen gefunden, sparsam oder schnell genug, die Lektionen haben je einen. Der Fortschritt bleibt auf dem eigenen Rechner gespeichert.

Das Ubuntu-Programm ruht zurzeit und kennt die Lektionen noch nicht. Vor dem nächsten Bauen muss `godot/sim/Campaign.cs` die neuen Angaben aus `level.js` lernen.

Die Level stehen in `level.js`, Webseite und Programm lesen dieselbe Datei. `node test/kampagnentest.js` spielt alle Level durch und prüft, ob sie zu schaffen und alle Perlen erreichbar sind.

## Hauptkampagne „Die versiegte Quelle“

Über den blauen Knopf im Menü. Alle Brunnen der Küste sind trocken, und eine Schnecke zieht mit dem letzten Rest Farbe von Ort zu Ort: 15 Orte in sechs Kapiteln, mit Eimern, fremden Spuren, Wächterinnen, fahrenden Bauteilen, gefangenen Schnecken und dem Grauen als Finale. Perlen schalten Hüte und Schneckenhäuser frei. Die Regeln stehen in [Spielregeln und Entscheidungen](docs/spielregeln-und-entscheidungen.md).

Die Orte stehen als Daten in `quelle-level.js`, die Felder erklärt der Kopf von `quelle.js`. `node test/quelletest.js` spielt alle Orte durch und prüft, ob sie zu schaffen und Perlen, Eimer und Schalter erreichbar sind. Mit einem Namen dahinter, zum Beispiel `node test/quelletest.js uhrwerk`, nur diesen Ort. Die Hauptkampagne gibt es nur auf der Webseite.

## Wenn es ruckelt
Taste **F** zeigt Bilder pro Sekunde, Rechenzeit und die benutzte Grafikkarte. Im Menü und in der Pause lässt sich die Grafik auf Hoch, Mittel, Niedrig oder Sparsam (schlichtere Stadt, für einfache PCs) stellen; Automatisch senkt die Auflösung nur, wenn es nötig ist und hilft. Im Programm misst **F8** alle Stufen und Bildteile nacheinander (gut 20 Sekunden) und zeigt, was die Grafikkarte bremst.

## Musik
Sechs eigene Stücke laufen im Hintergrund, von Haus aus abwechselnd. **J** oder der Knopf im Menü und in der Pause öffnet die Auswahl mit Lautstärke, **N** schaltet allen Ton aus und an.

Die Stücke stehen als Noten in `musik/stuecke.js`, die Instrumente berechnet `musik/klang.js`. Nach einer Änderung erzeugt `node musik/komponieren.js` (braucht ffmpeg) die Dateien in `godot/musik/` neu; Webseite und Programm nutzen dieselben. Danach in `music.js` das `?v=` hinter `.ogg` hochzählen.

## Als Programm für Ubuntu (Godot)
Der Ordner `godot/` enthält dasselbe Spiel, neu gebaut in Godot 4.8 mit C#. Regeln, Karte und Netzprotokoll sind gleich, deshalb können Spieler im Browser und im Programm denselben Raum nutzen: einfach den Code eingeben.

### Datei für Ubuntu selbst bauen
Auf einem Ubuntu-PC (64 Bit) im Terminal:

```
sudo apt install git curl unzip dotnet-sdk-10.0
git clone https://github.com/clebek/farbschlacht.git
cd farbschlacht
./godot/bauen.sh
```

Das Skript lädt beim ersten Mal Godot 4.8 und die Exportvorlagen (rund 1,3 GB) und legt danach `godot/export/Farbschlacht-Ubuntu.tar.gz` an. Dieses Archiv kannst du weitergeben: entpacken, im Ordner `Farbschlacht` ein Terminal öffnen, `./Farbschlacht.x86_64` starten. Findet apt das .NET SDK nicht, hilft die [Anleitung von Microsoft](https://learn.microsoft.com/de-de/dotnet/core/install/linux-ubuntu).

### Am Code arbeiten
- Starten beim Entwickeln: `godot/project.godot` in Godot 4.8 (.NET-Ausgabe, dazu das .NET 10 SDK) öffnen und F5 drücken.
- Eine Vorlage für Windows liegt in `export_presets.cfg` bei, ist aber ungetestet.
- Ohne Vulkan wechselt Godot selbst auf OpenGL. Erzwingen: `--rendering-method gl_compatibility`.
- Regeln mit der Browser-Fassung vergleichen: `node vergleich.js partie 2` und `dotnet run -c Release -- partie 2` in `godot/test` müssen dieselben Zeilen ausgeben.
- Ändern sich Regeln (`sim.js`) oder Protokoll (`net.js`), muss `godot/sim` und `godot/net` mitziehen und `PROTO` an beiden Stellen steigen. Sonst passen Browser und Programm nicht mehr zusammen.

| Ordner | Inhalt |
| --- | --- |
| `godot/sim/` | Regeln, Karte, Computerschnecken, Zeitraffer (ohne Godot nutzbar) |
| `godot/net/` | Gemeinsamer Spielstand und Verbindung zum Spielserver |
| `godot/view/` | 3D-Darstellung und Shader |
| `godot/ui/`, `godot/Main.cs` | Menü, Anzeige, Ton, Eingabe, Spielablauf |
| `godot/bauen.sh`, `godot/paket/` | Baut das fertige Archiv, dazu Startanleitung und Lizenzen |
| `godot/test/` | Vergleich mit der Browser-Fassung, Netztest und stockendes Netz (`dotnet run -c Release -- stau`) |

## Aufbau
Die Browser-Fassung ist eine reine Webseite ohne Build-Schritt. Lokal starten: `npx http-server .`

| Datei | Inhalt |
| --- | --- |
| `sim.js` | Spielregeln und Computerschnecken, ohne Grafik |
| `karten.js` | Auswählbare Karten. Gegenstück im Programm: `godot/sim/Maps.cs`, immer beide ändern |
| `level.js` | Level der Einführungskampagne, reine Daten für Webseite und Programm |
| `kampagne.js` | Regeln der Kampagne. Gegenstück im Programm: `godot/sim/Campaign.cs`, immer beide ändern (Vergleich: `kampagne` in `godot/test`) |
| `quelle.js` | Regeln der Hauptkampagne: Bauteile, Wächterinnen, Schneckenwechsel, Zurückspulen |
| `quelle-level.js` | Orte und Kapitel der Hauptkampagne, reine Daten |
| `quelle-bild.js` | Darstellung dazu: Wasserstrahlen, Käfige, der Graue, Hüte und Schneckenhäuser |
| `quelle-karte.js` | Weltkarte, Geschichte, Fortschritt und Kleiderschrank |
| `net.js` | Gemeinsamer Spielstand, unabhängig von der Art der Verbindung |
| `film.js` | Aufzeichnung und Zeitraffer der Partie |
| `link.js` | Verbindung zwischen den Browsern (eigener Server oder WebRTC über PeerJS), Räume und Codes |
| `server/` | Kleiner Vermittlungsserver für Cloudflare Workers |
| `view.js` | 3D-Darstellung mit Three.js |
| `main.js` | Eingabe, Menü, Anzeige, Spielschleife |
| `touch.js` | Steuerung mit den Fingern: Joystick, Kamera, Knöpfe und passende Hinweistexte |
| `music.js` | Musik abspielen und auswählen |
| `musik/` | Noten und Instrumente der Musikstücke |
| `vendor/` | Three.js, PeerJS und Schriften mit Lizenzen |
| `test/netztest.js` | Simuliert mehrere Spieler mit Verzögerung und Paketverlust: `node test/netztest.js` |
| `test/rollentest.js` | Vergleicht die Rollen in Testpartien: `node test/rollentest.js` |

Netztest, Rollentest und der Vergleich in `godot/test/` nehmen die Karte aus der Umgebungsvariable `KARTE`, zum Beispiel `KARTE=atoll node test/rollentest.js`.

## Eigener Spielserver
Der Ordner `server/` enthält einen kleinen Server, der die Nachrichten eines Raums weiterreicht. Er läuft im Gratis-Tarif von Cloudflare und kennt weder Spielregeln noch speichert er etwas.

Die veröffentlichte Webseite nutzt `farbschlacht-server.farbschlacht-insel.workers.dev`. Für einen eigenen Server:

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/clebek/farbschlacht/tree/main/server)

Danach die Adresse (`wss://farbschlacht-server.….workers.dev`) in `link.js` bei `SERVER` eintragen. Wer das Spiel unter einer anderen Webadresse anbietet, trägt sie in `server/src/index.js` bei `HOSTS` ein. Lokal starten: `cd server && npm install && npm run dev`.

## Verbindung ohne eigenen Server
Ist `SERVER` leer, verbinden sich die Browser direkt miteinander. Beim Finden hilft der kostenlose Vermittlungsdienst von PeerJS. Klappt die direkte Verbindung nicht, läuft das Spiel über den kostenlosen Ausweichserver Open Relay von Metered. Dabei sehen Mitspieler und Dienste technisch bedingt die IP-Adresse.
