# Spielregeln und Entscheidungen

Für alle, die an Farbschlacht mitarbeiten. Teil 1 beschreibt, wie das Spiel heute funktioniert, Teil 2, was davon festgelegt ist und was sich noch ändern darf. Stand: 29. Dezember 2026.

Die Zahlen gelten für die Standardeinstellungen und stammen aus `sim.js`. Weicht das Dokument vom Code ab, gilt der Code. Wer eine Regel ändert, ändert sie bitte auch hier.

## Teil 1: So funktioniert das Spiel

### Grundidee
Vier Teams aus Cartoon-Schnecken (Rot, Gelb, Grün, Blau) ziehen Schleimspuren in ihrer Farbe durch eine weiße griechische Küstenwelt. Sie kriechen auch Wände hoch und kopfüber an Decken. Jedes Team holt Farbe an der eigenen Basis und bringt sie zu Zielen. Die Spur ist dabei Straße und Schwachstelle zugleich: Wird sie durchtrennt, ist der Rückweg weg.

Ein Team hat drei Schnecken (einstellbar von 2 bis 4). Plätze ohne Menschen spielt der Computer.

### Farbe und Wege

| Untergrund | Was passiert |
| --- | --- |
| Eigene Spur | Kostet nichts, die Schnecke ist 25 % schneller |
| Weiße Fläche | Kostet etwa 1 Farbe je Feld und wird zur eigenen Spur (je nach Schnecke mehr oder weniger) |
| Fremde Spur | Sperrt. Durch kommt nur, wer sie übermalt. Das bremst und kostet je Feld 3 (dünn), 6 (mittel) oder 9 (dick) |

- Eine übermalte Stelle gehört danach dem eigenen Team und sperrt die anderen.
- Eine Spur hat drei Stärken: dünn ist blass, mittel kräftig, dick dunkel. Wer beim Malen die Umschalttaste hält, verstärkt den Weg.
- An der eigenen Basis füllt sich der Speicher in gut einer Sekunde. Fremde Basen sind gesperrt.

### Festsitzen und Rettung
- Ohne Farbe geht es nur auf der eigenen Spur weiter. Ist sie durchtrennt, sitzt die Schnecke fest.
- **Q** ruft um Hilfe. Wer einer Mitspielerin in Not Farbe abgibt, bekommt 5 Punkte für das Team.
- **R** ist der letzte Ausweg: Der Rückteleport dauert 6 Sekunden plus das 1,6-Fache des Fußwegs, also immer länger als Laufen. Bewegen bricht ihn ab.

### Die vier Schnecken

| Schnecke | Speicher | Tempo (Felder/s) | Spur | Besonderheit |
| --- | --- | --- | --- | --- |
| Tankschnecke | 96 | 3,5 | breit, sofort mittelstark | Trägt viel, braucht aber einen gebahnten Weg |
| Späherin | 36 | 7 | halb so breit, dünn | Verbraucht halb so viel, zeigt dem Team Gegner in der Nähe |
| Verstärkerin | 55 | 5 | normal, dünn | Verstärkt Wege doppelt so schnell |
| Allrounderin | 52 | 5,25 | normal, dünn | Von allem etwas |

### Ziele

| Ziel | Wer darf füllen | Farbbedarf | Punkte |
| --- | --- | --- | --- |
| Kuppel (zwei je Team, bei den Nachbarn) | nur das eigene Team | 40, danach jedes Mal 20 mehr | 30, danach jedes Mal 10 mehr |
| Große Kuppel (eine je Team, beim Team gegenüber) | nur das eigene Team | wie Kuppel | 45, danach jedes Mal 10 mehr |
| Windmühle | alle, wechselt den Besitzer | 28, beim Erobern 42 | 25 |
| Perlmuschel (ganz unten, nicht bei Flut) | alle, wechselt den Besitzer | 34, beim Erobern 46 | 40 |
| Quelle in der Mitte | alle, wechselt den Besitzer | 60, beim Erobern 80 | 60 |
| Amphore, Leuchtturm, Boot | je nach Phase | siehe Ablauf | siehe Ablauf |

Ein fertiges Ziel färbt weiße Flächen in seiner Umgebung mit ein.

**Farbbomben** erscheinen das ganze Spiel über an zufälligen Stellen, höchstens drei zugleich. Alle Teams füllen dieselbe Bombe (24 Farbe). Wer den letzten Rest einfüllt, färbt den ganzen Umkreis, auch Wände und fremde Spuren. In der Mittagshitze gibt es keine.

### Ablauf einer Partie

| Phase | Dauer | Was gilt |
| --- | --- | --- |
| Erste Wege | 35 s | Wege zu den eigenen Kuppeln bahnen |
| Farben mischen (gemeinsam) | 80 s | Jede Amphore braucht je 52 Farbe von zwei bestimmten Teams: 40 Punkte für beide. Sind alle vier voll, gibt es 30 Punkte extra für alle |
| Die Stimmung kippt (gegeneinander), Flut | 50 s | Die meiste Farbe je Amphore zählt: 45, 20, 10 und 5 Punkte |
| Mittagshitze | 40 s | Keine neuen Spuren, kein Übermalen. Lieferungen über bestehende Wege zählen: 4 Punkte je 10 Farbe |
| Regenguss | 16 s | Offene Wege verlieren eine Stufe, dünne verschwinden. Unter Brücken und Bögen bleibt es trocken |
| Sturmwarnung (gemeinsam), Flut | 65 s | Jedes Team bringt 120 Farbe zum Leuchtturm. Geschafft: 60 Punkte für alle. Sonst verlieren alle 30 Punkte |
| Unwetter, Flut | 16 s | Nur wenn der Leuchtturm dunkel blieb: Offene Wege verlieren zwei Stufen |
| Schiffe taufen (gegeneinander) | 60 s | Wer ein Boot zuerst füllt (55 Farbe), bekommt es und 45 Punkte |
| Noch ein Schauer | 14 s | Wie der Regenguss |
| Letzter Anstrich (Finale) | ohne Uhr | Siehe unten |

Das Mischen, die Sturmwarnung und das Schiffetaufen enden früher, wenn alles gefüllt ist. Vor Mittagshitze, Regen und Flut warnt das Spiel 20 Sekunden vorher.

**Flut:** Alles Tiefliegende läuft voll und verliert seine Farbe. Wer unten bleibt, wird ins Meer gespült. Eine Möwe trägt die Schnecke zur Basis, das dauert länger als der Fußweg, und ihre Farbe ist weg.

**Finale:** Die Punkte füllen den Leuchtturm für jedes Team vor. Jeder weitere Punkt bringt etwas weniger Vorsprung als der vorige, eine Obergrenze gibt es nicht. Danach zählen keine anderen Punkte mehr. Das führende Team braucht noch 180 Farbe, die anderen entsprechend mehr. Wer den Leuchtturm zuerst voll hat, gewinnt. Zum Schluss zeigt ein Zeitraffer von oben, wie die Welt bunt wurde.

### Karten
Alle Karten sehen aus Sicht jedes Teams gleich aus und haben dieselben Ziele.

- **Inselstadt:** Gassen, hoher Hügel, Brücken, Grotten. Durch die Mitte führen Tunnel in eine große Halle.
- **Inselkette:** Neun Inseln, die Flut überspült die Sandbänke dazwischen.
- **Schlucht:** Flussbett, Höhlen und Felsbögen auf drei Stockwerken.
- **Himmelsgärten:** Schwebende Terrassen, kopfüber vor Regen geschützt.

### Einführungskampagne
Zuerst führen sechs Lektionen jede Mechanik einzeln ein: Der Brunnen, Wände und Decken, Die fremde Spur, Das Duell, Bombe Boot und Quelle, Gemeinsam mischen. Je Lektion gibt es einen Stern.

Dahinter folgen neun Kletterlevel für eine einzelne Schnecke: Erste Spur, Kopfüber, Die Flut kommt, Fremde Farben, Farbbomben, Schwere Fracht, Regenfest, Mittagshitze, Der Leuchtturm. Sterne gibt es für das Schaffen, für alle Perlen und für sparsames oder schnelles Spiel. Statt an der Basis wird in vielen Leveln an Farbtöpfen nachgefüllt, die auch als Zwischenstopp dienen. **R** bringt dort zum letzten Farbtopf zurück und löscht alles, was seitdem gemalt, gefüllt und gesammelt wurde, auch Perlen.

### Hauptkampagne „Die versiegte Quelle“
Über Nacht sind alle Brunnen der Küste ausgetrocknet. Eine Schnecke bricht mit dem letzten Rest Farbe auf und macht Ort für Ort wieder bunt. Die Weltkarte zeigt, was schon gerettet ist.

| Kapitel | Orte | Neu dabei |
| --- | --- | --- |
| 1 Der letzte Tropfen | Der leere Brunnen, Lohnt sich der Umweg?, Ein Strich | Leerer Brunnen, Eimer, Tropfen einsammeln mit genau bemessener Farbe |
| 2 Das Farblabyrinth | Die bemalte Ruine, Drunter und drüber, Die Verfolgung | Lücken in fremden Spuren, steigende Flut |
| 3 Die Patrouille | Stur im Kreis, In die Falle, Die Zollbrücken | Wächterinnen auf festen Runden, die man abpasst oder mit dicker Farbe festsetzt |
| 4 Das Uhrwerk | Fahrende Steine, Zahnräder, Das große Uhrwerk | Bewegliche Bauteile, auf denen man mitfährt, und Wasserstrahlen, die Farbe und Schnecke fortspülen |
| 5 Die Rettung | Zu zweit, Die Viererbande | Gefangene befreien, zwischen Schnecken wechseln, Schalter halten |
| 6 Der Graue | Der Graue | Riesenschnecke, auf deren Haus drei Gefäße zu füllen sind |

- Meist genügt es, den Brunnen zu erreichen. Eimer füllen den Speicher auf und sind zugleich Zwischenstopps.
- **R** bringt hier sofort zum letzten Eimer zurück und stellt alles wieder so her, wie es dort war, auch Farbe, Spuren und Perlen.
- **Q** oder die Tasten 1 bis 4 wechseln die Schnecke, auf dem Handy der Knopf „Wechseln“.
- Drei Sterne je Ort: gerettet, alle Perlen, sparsam oder schnell. Perlen schalten Hüte und Schneckenhäuser frei, die auch in normalen Partien zu sehen sind.
- Orte öffnen sich der Reihe nach, „Alle Orte öffnen“ hebt das auf.

### Regler im Menü
Teamgröße, Farbspeicher (bis 200), Tempo, Tempo der Gegner, Dauer der Events, Farbbedarf der Ziele (bis 10-fach) und die drei Kosten fürs Übermalen lassen sich unter „Regeln einstellen“ ändern.

## Teil 2: Entscheidungen

### Festgelegt
Das hat der Projektinhaber (Clebek) so entschieden oder ausdrücklich gewünscht. Bitte nur nach Absprache ändern.

**Spielidee**
- Kriechende Schnecken mit Schleimspur, Cartoon-Stil, anfangs farblose griechische Küstenstadt auf mehreren Ebenen.
- Gemeinsame und gegnerische Events wechseln sich ab, mit spürbarem Zeitdruck.
- Vier Teams. Bei gemeinsamen Aufgaben sollen sich die Wege der Teams kreuzen.

**Wege und Festsitzen**
- Fremde Farbe sperrt und lässt sich nur teuer übermalen. Danach gehört die Stelle dem eigenen Team.
- Je stärker eine Spur, desto teurer ist das Übermalen.
- Festsitzen gehört zum Spiel, das Team rettet. Der Rückteleport bleibt der letzte Ausweg und ist immer langsamer als Laufen.
- Spuren fließen weich wie bei Splatoon, Hausecken sind abgerundet. Die drei Stärken müssen klar unterscheidbar sein, die dicke Spur ist dunkler und ohne helle Flecken.

**Rollen**
- Späherin: dünne Spur, wenig Verbrauch, weit unterwegs, erkundet und blockiert Gegner, vor allem vor der Mittagshitze.
- Tankschnecke: sehr viel Farbe, langsam, breite und starke Spur. Das Team bahnt ihr den Weg.

**Karte und Ziele**
- Viel Höhe: hoher Hügel, hohe Gebäude, Brücken und mehrere Routen. Trotzdem genug Platz zwischen den Häusern.
- Feste Ziele liegen weit weg von der eigenen Basis und nahe bei anderen Teams.
- Tunnel und Höhlen enthalten Ziele und sind bei Flut nicht passierbar. Eine ebenerdige Verbindung führt durch die Inselmitte mit einer großen Halle.
- Mehrere auswählbare Karten mit verschiedenem Gelände.

**Ereignisse**
- Mittagshitze: keine neuen Wege und kein Abschneiden, Liefern geht weiter.
- Regen zerstört Wege und soll so bleiben, wie er ist.
- Deutliche Vorwarnung vor Hitze und Regen, ohne dass die Infobox den Blick versperrt.
- Die Möwe bringt weggespülte Schnecken zur Basis. Das dauert länger als der Fußweg, und die Farbe ist weg.
- Farbbomben erscheinen das ganze Spiel über an neuen zufälligen Stellen, brauchen wenig Farbe und färben ihren Umkreis komplett um. Der letzte Rest entscheidet die Farbe.

**Finale**
- Punkte füllen den Leuchtturm vor, mit abnehmendem Zuwachs und ohne Obergrenze. Danach zählt nur noch der Leuchtturm, kein Sieg durch Zeitablauf.
- Im Endstand markiert ein Strich auf dem Balken, womit jedes Team ins Finale gestartet ist.
- Zeitraffer aus der Vogelperspektive am Ende.

**Kampagne und Einstellungen**
- Eine Einführung für eine einzelne Schnecke. Im Mittelpunkt steht das Klettern in 3D, die Level erklären Regeln und Schnecken. Die Liste der neun Level ist bestätigt.
- Die Einführung soll das Spiel neuen Spielern zugänglich machen und jede Mechanik nach und nach zeigen, in der Reihenfolge der sechs Lektionen.
- Danach kommt eine größere Kampagne für Einzelspieler: leere Brunnen, sparsamer Umgang mit Farbe, Eimer am Weg, Gegner mit Taktik, Hindernisparcours und kürzeste Wege über 3D-Objekte. Alle sechs Kapitel sind beauftragt.
- In Leveln ohne Brunnen löscht das Zurückkehren zum letzten Farbtopf die Spur und die Perlen seitdem. So zählt wirklich der sparsamste Weg. Vor dem Start erklärt eine große Meldung, dass es keinen Brunnen gibt.
- Jedes Level muss in einem einzigen Durchlauf mit allen Perlen und dem Ziel zu schaffen sein. Die beiden Kampagnentests prüfen das und verschwenden dabei etwas Farbe, damit Reserve bleibt.
- Der Farbspeicher ist bis 200 einstellbar. Damit Ziele dadurch nicht leichter werden, lässt sich auch der Farbbedarf erhöhen.
- Hintergrundmusik läuft von Haus aus, mit Menü zur Auswahl.

**Technik**
- Mitspielen geht ohne Konto, per Einladungslink oder Code.
- Es gibt zwei Fassungen: die Webseite und ein Programm für Ubuntu (Godot). Ein Windows-Programm ist nicht das Ziel.
- Flüssiges Spielen ist wichtiger als Zeitraffer und Statistik.
- Die Webseite lässt sich auch auf dem Handy mit den Fingern spielen.
- Vorerst wird nur die Webseite weiterentwickelt, um das Spiel inhaltlich voranzubringen. Das Ubuntu-Programm ruht.

### Vorschläge, noch nicht bestätigt
Diese Punkte hat Claude beim Bauen gewählt. Sie sind im Spiel, dürfen aber ohne Weiteres infrage gestellt werden.

- Alle genauen Zahlen aus Teil 1: Kosten, Speicher, Tempo, Punkte, Farbbedarf, Dauer und Reihenfolge der Phasen.
- Drei Schnecken je Team.
- Die Farben der vier Teams und die Mischfarben Orange, Limette, Türkis und Violett.
- Fremde Farbe sperrt auch in gemeinsamen Phasen.
- 5 Punkte für eine Rettung.
- In der Mittagshitze zählen Lieferungen an jedem erreichbaren Ziel außer Booten und fremden Kuppeln.
- Die Werte von Verstärkerin und Allrounderin.
- Die drei Sterne beider Kampagnen und ihre Grenzwerte, geschätzt aus Computerläufen.
- Die neun Kletterlevel bleiben hinter den Lektionen.
- In der Hauptkampagne: Aufbau, Namen und Schwierigkeit der 15 Orte, wie viel Reserve an Farbe bleibt (im Test 10 bis 15 %), das Verhalten der Wächterinnen und die Freischaltungen für Perlen.

### Offen
- Endgültige Teamgröße und Feinabstimmung der Werte.
- Rückmeldung zu den drei neueren Karten, zur Halle, zur Musik und zur Schwierigkeit beider Kampagnen.
- Auf der Inselkette sitzen Computerschnecken etwa doppelt so lange fest wie in der Schlucht.
- Wer am Start nur geradeaus kriecht, bleibt am eigenen Brunnen hängen.

## Beim Ändern beachten
- Regeln, Karten und Netzprotokoll gibt es doppelt, für Webseite und Programm. Solange das Ubuntu-Programm ruht, genügt die Webseite. Vor dem nächsten Bauen muss das Programm nachziehen, die Hauptkampagne kennt es noch gar nicht. Welche Dateien zusammengehören und wie man sie vergleicht, steht in der [README](../README.md).
- Was in `main` landet, ist sofort auf der Webseite. Änderungen kommen deshalb als Pull Request.
- Ändern sich Dateien der Webseite, muss das `?v=` in `index.html` steigen, sonst zeigen Browser die alte Fassung.
