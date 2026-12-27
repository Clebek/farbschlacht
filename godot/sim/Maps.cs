// Farbschlacht: die Karten zur Auswahl. Entspricht ../../karten.js und baut genau dieselben Würfel: immer beide ändern.
// "insel" steht in World.cs, alle anderen hier.
//
// Alle Maße zählen von der Mitte aus. Jede Karte sieht aus Sicht jedes Teams gleich aus: Was hier steht, wird
// dreimal um die Mitte gedreht. y zählt ab dem Meeresboden, bei Flut ist alles unter 5,2 überspült.
using System;

namespace Farbschlacht.Sim;

/// <summary>Tint: Farbe des Steins, Tip: Hinweis zu Beginn, Tide: Text der Flutwarnung.</summary>
public sealed record MapInfo(string Id, string Name, string Info, float[] Tint, string Tip, string Tide)
{
    public static readonly MapInfo[] All =
    {
        new("insel", "Inselstadt", "Gassen, Hügel, Grotten und Brücken", new[] { 1f, 1, 1 },
            "Kriech einen Turm hoch: Über die Brücken kommst du auf den Hügel und den anderen aus dem Weg.", "Strand, Grotten und Tunnel laufen voll. Geht nach oben!"),
        new("atoll", "Inselkette", "Neun Inseln: Jede Flut verschluckt die Sandbänke, nur die Brücken bleiben", new[] { 1, 0.985f, 0.95f },
            "Die Sandbank führt direkt zur Mittelinsel. Bei Flut verschwindet sie samt Farbe, dann bleiben nur die Brücken.", "Alle Sandbänke gehen unter. Rauf auf eine Insel!"),
        new("schlucht", "Schlucht", "Drei Stockwerke: Flussbett, Höhlen und Felsbögen", new[] { 1, 0.90f, 0.79f },
            "Durch die Höhlen im Fels geht es zu den Nachbarn, und kein Regen wäscht dort eure Wege weg. Oben warten die Kuppeln.", "Der Fluss füllt die Schlucht. Kriech die Felswand hoch!"),
        new("gaerten", "Himmelsgärten", "Schwebende Terrassen, auch kopfüber begehbar und dort regensicher", new[] { 0.93f, 0.985f, 0.925f },
            "Kriech über den Rand auf die Unterseite: Kopfüber kommst du an den anderen vorbei, und Regen erreicht dich dort nicht.", "Die Sandwege laufen voll. Kriech an einer Säule hoch!"),
    };
    public static int Index(string id) => Array.FindIndex(All, m => m.Id == id);
    public static MapInfo Get(string id) => All[Math.Max(0, Index(id))];
}

public sealed partial class World
{
    /// <summary>Plätze für Basen und Ziele, je [x, z, Höhe]. Near: Kuppeln neben den Nachbarn, Far: vor dem Team gegenüber.</summary>
    sealed class Plan { public int Light; public int[] Base, Amph, Boat, Near, Far, Mill, Shell, Spring; }

    // Baukasten. Kästen reichen von x0 bis x1 und z0 bis z1 einschließlich und von Höhe y0 bis y1.
    void BuildMap(string id)
    {
        const int GROUND = 1, HOUSE = 2, BRIDGE = 3, AIR = 0;
        void Put(int x, int y, int z, int v, int r) { int i = Id(x + MID, y, z + MID); if (v == AIR) Vox[i] = 0; else if (Vox[i] == 0) { Vox[i] = (byte)v; if (v == HOUSE) Rel[i] = (sbyte)r; } }
        // Alle Säulen, für die fn(a, b) gilt; a und b sind der größere und der kleinere Abstand von der Mitte je Achse
        void Where(int v, int y0, int y1, Func<int, int, bool> fn) { for (int z = -MID; z <= MID; z++) for (int x = -MID; x <= MID; x++) { int p = Math.Abs(x), q = Math.Abs(z); if (fn(Math.Max(p, q), Math.Min(p, q))) for (int y = y0; y < y1; y++) Put(x, y, z, v, y - y0); } }
        void Box(int v, int x0, int x1, int z0, int z1, int y0, int y1) { for (int k = 0; k < 4; k++) for (int x = x0; x <= x1; x++) for (int z = z0; z <= z1; z++) { var (X, Z) = Turn(k, x, z); for (int y = y0; y < y1; y++) Put(X, y, Z, v, y - y0); } }
        void Both(int v, int x0, int x1, int z0, int z1, int y0, int y1) { Box(v, x0, x1, z0, z1, y0, y1); Box(v, x0, x1, -z1, -z0, y0, y1); } // dazu das Spiegelbild
        static Func<int, int, bool> Diag(int w, int lo, int hi) => (a, b) => a - b <= w && a + b >= lo && a + b <= hi; // schräger Streifen von der Mitte zur Ecke

        if (id == "atoll")
        {
            bool Home(int a, int b, int m) => Math.Abs(2 * a - 55) + 2 * b <= m; bool Ring(int a, int b, int m, int s) { int u = Math.Abs(a - 21), w = Math.Abs(b - 21); return u <= m && w <= m && u + w <= s; }
            // Strände und Sandbänke
            Where(GROUND, 0, 1, (a, b) => a * a + b * b <= 265 || (a >= 19 && a <= 36 && b <= 11 && Home(a, b, 36)) || Ring(a, b, 7, 11));
            Where(GROUND, 0, 1, (a, b) => (a >= 15 && a <= 20 && b <= 1) || (a <= 16 && b >= 12));
            // Inseln: Mitte mit Gipfel, vier Heimatinseln, vier Mühleninseln
            Where(GROUND, 1, 8, (a, b) => a * a + b * b <= 200); Where(GROUND, 8, 13, (a, _) => a <= 4);
            Where(GROUND, 1, 6, (a, b) => a >= 20 && a <= 35 && b <= 10 && Home(a, b, 30)); Where(GROUND, 1, 8, (a, b) => Ring(a, b, 5, 8));
            Where(AIR, 1, 5, (a, b) => b <= 1 && a <= 17 || a <= 4); // Tunnel von Strand zu Strand
            Where(AIR, 8, 12, (a, _) => a <= 3); Where(AIR, 8, 11, (a, b) => a == 4 && b <= 1); // Halle im Gipfel
            Both(HOUSE, 23, 27, 5, 9, 6, 9); Box(HOUSE, 7, 11, -2, 2, 8, 11); Box(HOUSE, 19, 23, 19, 23, 8, 14); // Sockel der Kuppeln, Mühlentürme
            Both(HOUSE, 31, 33, 6, 8, 6, 10); Both(AIR, 31, 33, 7, 7, 6, 8);
            Both(BRIDGE, 20, 22, 7, 16, 5, 6); Where(BRIDGE, 7, 8, Diag(2, 18, 36)); // außen herum und hinüber zur Mitte
            Set(new Plan { Base = new[] { 31, 6 }, Light = 13, Amph = new[] { 8, 8, 8 }, Boat = new[] { 28, 28 }, Near = new[] { 25, 7, 9 }, Far = new[] { 9, 11 }, Mill = new[] { 21, 21, 14 }, Shell = new[] { 14, 14 }, Spring = new[] { 8, 1 } });
        }
        else if (id == "schlucht")
        {
            bool Land(int a, int b) => a <= 34 && a + b <= 56; bool Mesa(int a, int b) => Land(a, b) && a >= 15 && b >= 7 && a - b >= 4;
            Where(GROUND, 0, 1, (a, b) => a <= 36 && a + b <= 59); // Flussbett und Strand
            Both(HOUSE, 28, 33, 7, 7, 6, 12); // Felswohnungen über der Basis
            Where(GROUND, 1, 6, (a, b) => Land(a, b) && a >= 15 && b <= 6); Where(GROUND, 1, 12, Mesa);
            Where(GROUND, 1, 12, (a, _) => a <= 9); Where(GROUND, 12, 16, (a, _) => a <= 4);
            Where(GROUND, 1, 12, (a, b) => b >= 15 && a <= 19); Where(GROUND, 1, 15, (a, b) => b >= 24 && a <= 28); // Felsnadeln verbinden die Hälften
            // Unten: Fluss durch die Nadeln und die Mitte. Darüber: Höhlen mit Halle
            Where(AIR, 1, 5, (a, b) => b >= 15 && a - b <= 1); Where(AIR, 1, 4, (a, b) => b <= 1 && a <= 9);
            Where(AIR, 6, 10, (a, b) => b <= 1 && a <= 9); Where(AIR, 6, 10, (a, _) => a <= 5); Where(AIR, 10, 12, (a, _) => a <= 3);
            Both(AIR, 21, 23, 7, 20, 6, 9);
            Where(BRIDGE, 5, 6, (a, b) => (a >= 10 && a <= 14 && b <= 1) || (b >= 20 && a <= 23)); // Stege auf Höhe der Höhlen
            Where(BRIDGE, 10, 12, (a, b) => b >= 10 && a <= 14 && a - b <= 2); // Felsbogen über der Schlucht
            Box(HOUSE, 18, 22, -2, 2, 6, 9); Both(HOUSE, 23, 27, 11, 15, 12, 14); // Sockel der Kuppeln
            Both(HOUSE, 30, 32, 9, 11, 12, 15); Both(HOUSE, 17, 19, 8, 10, 12, 16); Both(HOUSE, 31, 33, 17, 19, 12, 17); Both(AIR, 31, 33, 18, 18, 12, 14);
            Set(new Plan { Base = new[] { 29, 6 }, Light = 16, Amph = new[] { 7, 7, 12 }, Boat = new[] { 31, 31 }, Near = new[] { 25, 13, 14 }, Far = new[] { 20, 9 }, Mill = new[] { 26, 26, 15 }, Shell = new[] { 12, 12 }, Spring = new[] { 6, 2 } });
        }
        else
        {
            bool Home(int a, int b) => a >= 20 && a <= 35 && b <= 10 && Math.Abs(2 * a - 55) + 2 * b <= 30; bool Plot(int a, int b) { int u = Math.Abs(a - 20), w = Math.Abs(b - 20); return u <= 5 && w <= 5 && u + w <= 8; }
            // Sandwege unter den Gärten
            Where(GROUND, 0, 1, (a, b) => a <= 8 || (a >= 23 && a <= 31 && b <= 4) || Plot(a, b) || (b >= 10 && a <= 14) || (b >= 8 && a - b <= 2 && a <= 16) || (b <= 1 && a <= 23));
            // Säulen
            Box(GROUND, 25, 29, -2, 2, 1, 6); Box(GROUND, 18, 22, 18, 22, 1, 13); Box(GROUND, 4, 6, 4, 6, 1, 13);
            // Terrassen: Basen und untere Mitte, darüber Mühlengärten und obere Mitte, ganz oben die Krone
            Where(GROUND, 6, 8, (a, b) => Home(a, b) || (a <= 13 && a + b <= 20)); Where(GROUND, 13, 15, (a, b) => Plot(a, b) || a <= 9);
            Box(HOUSE, 3, 4, -1, 1, 15, 18); Where(GROUND, 18, 20, (a, _) => a <= 4);
            Box(HOUSE, 21, 23, -1, 1, 8, 20); Both(HOUSE, 23, 27, 6, 10, 8, 10); Box(HOUSE, 9, 13, -2, 2, 8, 10); Box(HOUSE, 18, 22, 18, 22, 15, 17); Both(HOUSE, 31, 33, 5, 7, 8, 11);
            // Stege: zur unteren Mitte, zu den Säulen der Mühlengärten, von dort zur oberen Mitte und vom Turm zur Krone
            Box(BRIDGE, 14, 20, -1, 1, 7, 8); Both(BRIDGE, 19, 21, 6, 17, 7, 8); Where(BRIDGE, 14, 15, Diag(2, 18, 34)); Box(BRIDGE, 5, 20, -1, 1, 19, 20);
            Set(new Plan { Base = new[] { 30, 8 }, Light = 20, Amph = new[] { 7, 7, 15 }, Boat = new[] { 28, 20 }, Near = new[] { 25, 8, 10 }, Far = new[] { 11, 10 }, Mill = new[] { 20, 20, 17 }, Shell = new[] { 12, 12 }, Spring = new[] { 8, 2 } });
        }
    }

    void Set(Plan p)
    {
        void Add(string type, int x, int y, int z, Goal g) { g.Id = Goals.Count; g.Type = type; g.X = x + MID; g.Y = y; g.Z = z + MID; Goals.Add(g); }
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, p.Base[0], 0); Bases.Add(new Base { Team = k, X = x + MID, Y = p.Base[1], Z = z + MID }); }
        Add("light", 0, p.Light, 0, new Goal { Name = "Leuchtturm" });
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k + 2, p.Amph[0], p.Amph[1]); Add("amph", x, p.Amph[2], z, new Goal { Name = "Amphore " + MixName[k], Pair = new[] { k, (k + 1) % 4 } }); }
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, p.Boat[0], p.Boat[1]); Add("boat", x, 0, z, new Goal { Name = "Boot", Ang = Math.Atan2(z, x) }); }
        for (int t = 0; t < 4; t++) foreach (var (b, x, z, y, name) in new[] { (t + 3, p.Near[0], p.Near[1], p.Near[2], "Kuppel"), (t + 1, p.Near[0], -p.Near[1], p.Near[2], "Kuppel"), (t + 2, p.Far[0], 0, p.Far[1], "Große Kuppel") })
            { var (X, Z) = Turn(b % 4, x, z); Add("dome", X, y, Z, new Goal { Name = name, Perm = true, Team = t, Far = b == t + 2 }); }
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, p.Mill[0], p.Mill[1]); Add("mill", x, p.Mill[2], z, new Goal { Name = "Windmühle", Perm = true }); }
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, p.Shell[0], p.Shell[1]); Add("shell", x, 1, z, new Goal { Name = "Perlmuschel", Perm = true }); }
        Add("spring", 0, p.Spring[0], 0, new Goal { Name = "Alte Quelle", Perm = true, R = p.Spring[1] });
        for (int i = 0; i < BOMBS; i++) Add("bomb", 0, 0, 0, new Goal { Name = "Farbbombe" });
    }
}
