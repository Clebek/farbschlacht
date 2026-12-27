// Farbschlacht: die Stadt aus Würfeln. Ohne Grafik, gleiche Rechenwege wie buildWorld in ../sim.js:
// Beide Fassungen müssen dieselbe Insel mit denselben Feldnummern ergeben, sonst passen gemeinsame Partien nicht zusammen.
using System;
using System.Collections.Generic;
using System.Linq;

namespace Farbschlacht.Sim;

public static class M
{
    public static double Round(double v) => Math.Floor(v + 0.5); // wie Math.round in JavaScript
    public static double Clamp(double v, double a, double b) => v < a ? a : v > b ? b : v;
    public static double Hypot(double x, double y) => Math.Sqrt(x * x + y * y);
    public static double Hypot(double x, double y, double z) => Math.Sqrt(x * x + y * y + z * z);
    static double H3(double x, double y, double z) { double q = Math.Sin(x * 41.3 + y * 73.7 + z * 289.1) * 4375.5; return q - Math.Floor(q); }
    static double Mix(double p, double q, double t) => p + (q - p) * t;
    public static double Noise3(double x, double y, double z)
    {
        double X = Math.Floor(x), Y = Math.Floor(y), Z = Math.Floor(z), a = x - X, b = y - Y, c = z - Z;
        a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); c = c * c * (3 - 2 * c);
        return Mix(Mix(Mix(H3(X, Y, Z), H3(X + 1, Y, Z), a), Mix(H3(X, Y + 1, Z), H3(X + 1, Y + 1, Z), a), b),
                   Mix(Mix(H3(X, Y, Z + 1), H3(X + 1, Y, Z + 1), a), Mix(H3(X, Y + 1, Z + 1), H3(X + 1, Y + 1, Z + 1), a), b), c);
    }
}

/// <summary>Zufallszahlen mit fester Folge je Startwert (mulberry32).</summary>
public sealed class Rng
{
    int seed;
    public Rng(double s) { seed = (int)(uint)(long)s; }
    public double Next()
    {
        unchecked
        {
            seed += 0x6D2B79F5; uint s = (uint)seed;
            uint t = (s ^ s >> 15) * (1 | s);
            t = t + (t ^ t >> 7) * (61 | t) ^ t;
            return (t ^ t >> 14) / 4294967296.0;
        }
    }
    public int Below(int n) => (int)(Next() * n);
}

public sealed class Base { public int Team, X, Y, Z; public List<int> Faces = new(); public int[] Spawn, Start; } // Start: in der Kampagne nur ein Startfeld (x, y, z, Richtung), keine Basis zum Auftanken

public sealed class Goal
{
    public int Id; public string Type, Name = ""; public double X, Y, Z;
    public double[] Amt = new double[World.NT];
    public int Owner = -1, Stage, Team = -1, Face = -1; public bool Done, Perm, Far; public int[] Pair; public double Ang; public int R = 1; // R: so weit reicht der Sockel, darum herum wird gefüllt
    public double Fix, Reach; public int[] Spot; public int Dir = -1; // Kampagne: fester Bedarf, Umkreis, Platz und Richtung einer Bombe
    public List<int> Pad = new();
    public void Empty() => Array.Clear(Amt);
    public double Sum() { double s = 0; foreach (var a in Amt) s += a; return s; }
    public Goal At(double x, double y, double z) { var g = (Goal)MemberwiseClone(); g.X = x; g.Y = y; g.Z = z; return g; }
}

public sealed partial class World
{
    // Farbe liegt in einem feinen Raster: je Würfelseite SxS Messpunkte, Randpunkte teilen sich Nachbarn
    public const int S = 9, SS = S * S, NT = 4;
    public const double ROUND = 0.3;
    public const int N = 75, H = 26, MID = 37, LAND = 33;
    public const double K = LAND / 24.0;      // Größe gegenüber der ersten Karte
    public const int LANE = 3;                // so breit ist jede Gasse mindestens
    public const int TOWN = 6;                // Stadtboden liegt über Grotten und Strand
    public const double SHORE = 36.5;         // bis hier reicht der Strand
    public const int DECK = TOWN + 8;         // Höhe der Brücken zum Hügel
    public const double EBB = 0.52, FLOOD = 5.2; // Wasserstand bei Ebbe und Flut
    public const int BOMBS = 3;
    public static readonly int[][] DIRS = { new[] { 1, 0, 0 }, new[] { -1, 0, 0 }, new[] { 0, 1, 0 }, new[] { 0, -1, 0 }, new[] { 0, 0, 1 }, new[] { 0, 0, -1 } };
    public static readonly int[][] TANG = { new[] { 2, 3, 4, 5 }, new[] { 2, 3, 4, 5 }, new[] { 0, 1, 4, 5 }, new[] { 0, 1, 4, 5 }, new[] { 0, 1, 2, 3 }, new[] { 0, 1, 2, 3 } };
    public static readonly string[] MixName = { "Orange", "Limette", "Türkis", "Violett" }; // Team k mit Team k+1

    public int NF;                            // Zahl der Felder (sichtbare Würfelseiten)
    public int[] F;                           // je Feld x, y, z, Richtung
    public byte[] Vox; public sbyte[] Rel;    // 1 Boden, 2 Haus, 3 Brücke
    public byte[] Dir, Kind, Sky, Deco, Low, Rad, Rev; public bool[] Walk; public sbyte[] BaseOf, PadOf;
    public float[] C, Sp; public int[] Nb;
    public short[][] Dist; public int[] Lows, Spots; public int[][] Wash;
    public List<Goal> Goals = new(); public List<Base> Bases = new();
    int[] map;

    static int Id(int x, int y, int z) => x + N * (z + N * y);
    static int At2(int x, int z) => x + MID + (z + MID) * N;
    public bool Solid(int x, int y, int z) => x >= 0 && z >= 0 && y >= 0 && x < N && z < N && y < H && Vox[Id(x, y, z)] > 0;
    public int At(int x, int y, int z, int d) => x < 0 || y < 0 || z < 0 || x >= N || y >= H || z >= N ? -1 : map[Id(x, y, z) * 6 + d];
    static (int, int) Turn(int k, int x, int z) { for (; k > 0; k--) (x, z) = (-z, x); return (x, z); }

    delegate void Rect(int x, int z, int w, int d, int k);
    /// <summary>Ein Rechteck in allen vier Vierteln der Insel.</summary>
    static void Quad(int x0, int z0, int w, int d, Rect fn)
    {
        for (int k = 0; k < 4; k++)
        {
            var (a, b) = Turn(k, x0, z0); var (e, f) = Turn(k, x0 + w - 1, z0 + d - 1);
            fn(Math.Min(a, e), Math.Min(b, f), Math.Abs(a - e) + 1, Math.Abs(b - f) + 1, k);
        }
    }
    static void Each(int x0, int z0, int w, int d, Action<int, int, int> fn) { for (int z = z0; z < z0 + d; z++) for (int x = x0; x < x0 + w; x++) fn(x, z, At2(x, z)); }

    record Box(int X0, int Z0, int X1, int Z1, int Top);

    // Die Insel sieht aus Sicht jedes Teams gleich aus: ein Viertel wird gebaut und dreimal um die Mitte gedreht
    static readonly Dictionary<(int, string), World> made = new();
    /// <summary>Unbenutzte Karte. Die teuren Teile entstehen nur einmal und werden von allen Partien geteilt.</summary>
    public readonly MapInfo Map;
    public static World For(int seed, string map = "insel")
    {
        if (!made.TryGetValue((seed, map), out var a)) made[(seed, map)] = a = new World(seed, map);
        var W = (World)a.MemberwiseClone(); W.Walk = (bool[])a.Walk.Clone(); W.PadOf = (sbyte[])a.PadOf.Clone(); // ändern sich durch Farbbomben
        W.Goals = a.Goals.Select(g => { var c = g.At(g.X, g.Y, g.Z); c.Amt = new double[NT]; return c; }).ToList(); return W;
    }
    World(int seed, string map)
    {
        Map = MapInfo.Get(map); var rand = new Rng(seed);
        Vox = new byte[N * N * H]; Rel = new sbyte[N * N * H]; Array.Fill(Rel, (sbyte)-1);
        if (Map.Id == "insel") BuildBlocks(rand); else BuildMap(Map.Id); BuildFaces(rand); BuildPads(); BuildWays(); BuildRounding(); BuildWash();
    }

    void BuildBlocks(Rng rand)
    {
        var hgt = new sbyte[N * N]; var used = new bool[N * N]; // x, z ab hier von der Mitte aus gezählt
        // Hügel aus drei hohen Terrassen
        Each(-MID, -MID, N, N, (x, z, c) =>
        {
            double r = M.Hypot(x, z), w = 0.7 * Math.Sin(Math.Atan2(z, x) * 8);
            hgt[c] = (sbyte)(r < 6.5 ? TOWN + 12 : r < 12 ? TOWN + 8 : r < 17 ? TOWN + 4 : r < LAND + w ? TOWN : r < SHORE - 0.3 + w * 0.4 ? 1 : 0);
        });
        void Flat(int cx, int cz, int m, int h) => Quad(cx - m, cz - m, 2 * m + 1, 2 * m + 1, (x, z, w, d, _) => Each(x, z, w, d, (i, j, c) => { if (hgt[c] != 0 && !used[c]) hgt[c] = (sbyte)h; }));
        void Reserve(int cx, int cz, int m) => Quad(cx - m, cz - m, 2 * m + 1, 2 * m + 1, (x, z, w, d, _) => Each(x, z, w, d, (i, j, c) => used[c] = true));
        var boxes = new List<Box>();
        void AddGoal(string type, int x, int y, int z, Goal g) { g.Id = Goals.Count; g.Type = type; g.X = x + MID; g.Y = y; g.Z = z + MID; Goals.Add(g); }
        void Pillar(int x0, int z0, int w, int d, int top) // Block vom Boden bis zur Höhe top
        {
            Each(x0, z0, w, d, (x, z, c) => { for (int y = hgt[c]; y < top; y++) { int i = Id(x + MID, y, z + MID); if (Vox[i] == 0) { Vox[i] = 2; Rel[i] = (sbyte)(y - hgt[c]); } } used[c] = true; });
            boxes.Add(new Box(x0, z0, x0 + w, z0 + d, top));
        }
        void Span(int x0, int z0, int w, int d, int y) => Each(x0, z0, w, d, (x, z, _) => { int i = Id(x + MID, y - 1, z + MID); if (Vox[i] == 0) Vox[i] = 3; }); // Brücke, oben begehbar auf Höhe y
        void Hole(int x0, int z0, int w, int d, int y, int h) => Each(x0, z0, w, d, (x, z, _) => { for (int q = y; q < y + h; q++) Vox[Id(x + MID, q, z + MID)] = 0; });
        void Bridge(int x0, int z0, int w, int d, int y) => Quad(x0, z0, w, d, (x, z, a, b, _) => Span(x, z, a, b, y));
        void Cut(int x0, int z0, int w, int d, int y, int h) => Quad(x0, z0, w, d, (x, z, a, b, _) => Hole(x, z, a, b, y, h));

        // Feste Plätze eines Viertels: Basis, Amphore, drei Kuppeln, Türme
        Flat(27, 0, 4, TOWN); Reserve(27, 0, 2); Reserve(11, 11, 2); Flat(11, 11, 2, TOWN + 4); Flat(0, 0, 3, TOWN + 12); Reserve(0, 0, 2);
        Flat(24, 10, 4, TOWN); Flat(24, -10, 4, TOWN); Flat(15, 0, 5, TOWN + 4); Flat(18, 8, 2, TOWN); Flat(18, -8, 2, TOWN); Flat(18, 18, 4, TOWN); Reserve(13, 18, 2); // Schacht
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, 27, 0); Bases.Add(new Base { Team = k, X = x + MID, Y = TOWN, Z = z + MID }); }

        // Schmale Gräben im Gelände auffüllen, damit es nicht runter und sofort wieder hoch geht
        int Wall(int x, int z, int dx, int dz, int h, int m) { for (int k = 1; k <= m; k++) { int X = x + dx * k, Z = z + dz * k; if (Math.Abs(X) <= MID && Math.Abs(Z) <= MID && hgt[At2(X, Z)] > h) return k; } return 99; }
        bool Tight(int x, int z)
        {
            int h = hgt[At2(x, z)]; if (h <= 0) return false;
            return Wall(x, z, 1, 0, h, LANE) + Wall(x, z, -1, 0, h, LANE) - 1 < LANE || Wall(x, z, 0, 1, h, LANE) + Wall(x, z, 0, -1, h, LANE) - 1 < LANE;
        }
        for (int n = 0; n < 16; n++) { var up = new List<int>(); Each(-MID, -MID, N, N, (x, z, c) => { if (!used[c] && Tight(x, z)) up.Add(c); }); if (up.Count == 0) break; foreach (int c in up) hgt[c]++; }

        // ---------- Ziele ----------
        AddGoal("light", 0, TOWN + 12, 0, new Goal { Name = "Leuchtturm" });
        // Amphoren stehen von beiden Partnerteams aus auf der anderen Seite des Hügels, die Wege der Paare kreuzen sich
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k + 2, 11, 11); AddGoal("amph", x, TOWN + 4, z, new Goal { Name = "Amphore " + MixName[k], Pair = new[] { k, (k + 1) % 4 } }); }
        for (int k = 0; k < 4; k++) { var (x, z) = Turn(k, 27, 27); AddGoal("boat", x, 0, z, new Goal { Name = "Boot", Ang = Math.Atan2(z, x) }); }
        // Jedes Team hat drei eigene Kuppeln, alle bei den anderen: neben beiden Nachbarn und am Hang vor dem Team gegenüber
        for (int t = 0; t < 4; t++) foreach (var (b, x, z, name) in new[] { (t + 3, 26, 10, "Kuppel"), (t + 1, 26, -10, "Kuppel"), (t + 2, 15, 0, "Große Kuppel") })
            { var (X, Z) = Turn(b % 4, x, z); Pillar(X - 2, Z - 2, 5, 5, DECK); AddGoal("dome", X, DECK, Z, new Goal { Name = name, Perm = true, Team = t, Far = b == t + 2 }); }
        // Ecktürme mit Windmühle für alle; Brücken führen über die Wachtürme auf den Hügel
        Quad(16, 16, 5, 5, (x, z, w, d, k) => { Pillar(x, z, w, d, TOWN + 12); AddGoal("mill", x + 2, TOWN + 12, z + 2, new Goal { Name = "Windmühle", Perm = true }); });
        foreach (int z0 in new[] { 6, -10 }) Quad(16, z0, 5, 5, (x, z, w, d, _) => Pillar(x, z, w, d, DECK));
        Quad(18, 18, 1, 1, (x, z, w, d, k) => AddGoal("shell", x, 1, z, new Goal { Name = "Perlmuschel", Perm = true })); // in jeder Grotte
        AddGoal("spring", 0, TOWN, 0, new Goal { Name = "Große Quelle", Perm = true, R = 2 }); // in der Halle unter dem Leuchtturm
        for (int i = 0; i < BOMBS; i++) { AddGoal("bomb", 0, 0, 0, new Goal { Name = "Farbbombe" }); } // Plätze werden im Spiel ausgelost
        Each(-MID, -MID, N, N, (x, z, c) => { for (int y = 0; y < hgt[c]; y++) Vox[Id(x + MID, y, z + MID)] = 1; });
        foreach (bool s in new[] { true, false })
        {
            Bridge(7, s ? 6 : -8, 9, 3, DECK);          // Wachturm zum Hügel
            Bridge(17, s ? 11 : -15, 3, 5, DECK);       // Wachturm zum Eckturm
            Bridge(21, s ? 8 : -10, 3, 3, DECK);        // Wachturm zur Kuppel am Ufer
            Cut(16, s ? 7 : -9, 5, 3, TOWN, 3);         // Tor unter dem Wachturm
        }
        Bridge(9, -1, 4, 3, DECK);                      // Hügel zur Großen Kuppel
        // ---------- Unter der Stadt ----------
        Cut(16, 17, 5, 3, TOWN, 4); Cut(17, 16, 3, 5, TOWN, 4);    // begehbarer Eckturm
        Cut(14, 14, 9, 9, 1, 4);                                   // Grotte unter dem Eckturm
        Cut(23, 17, 11, 3, 1, 4); Cut(17, 23, 3, 11, 1, 4);        // Ausgänge zum Strand
        Cut(-13, 17, 27, 3, 1, 4);                                 // Tunnel zur nächsten Grotte
        Cut(11, 17, 3, 3, 5, 1);                                   // Schacht in die Stadt
        // Große Halle auf Höhe der Stadt mit Empore ringsum; Tunnel führen von jeder Basis ebenerdig hindurch, die oberen Eingänge auf die Empore
        Each(-8, -8, 17, 17, (x, z, _) => { if (M.Hypot(x, z) < 9) { Hole(x, z, 1, 1, TOWN, 3); Hole(x, z, 1, 1, TOWN + 4, 3); } });
        Hole(-4, -4, 9, 9, TOWN + 3, 1); Hole(-5, -5, 11, 11, TOWN + 7, 2); // Öffnung in der Empore und Kuppel
        Quad(5, 5, 1, 1, (x, z, _, _, _) => { for (int y = TOWN; y < TOWN + 3; y++) Vox[Id(x + MID, y, z + MID)] = 1; }); // Säulen
        Cut(8, -2, 13, 5, TOWN, 3); Cut(8, -1, 3, 3, TOWN + 4, 3);

        // ---------- Häuser ----------
        (int, int) Top(int x0, int z0, int w, int d) { int m = 0, lo = 99; Each(x0, z0, w, d, (x, z, c) => { m = Math.Max(m, hgt[c]); lo = Math.Min(lo, hgt[c]); }); return (m, lo); }
        bool Cramped(int x0, int z0, int w, int d) // Steht das Haus zu dicht vor einer Geländestufe?
        {
            bool Side(int x, int z, int dx, int dz) => Wall(x + dx, z + dz, dx, dz, hgt[At2(x + dx, z + dz)], LANE) < LANE;
            for (int x = x0; x < x0 + w; x++) if (Side(x, z0, 0, -1) || Side(x, z0 + d - 1, 0, 1)) return true;
            for (int z = z0; z < z0 + d; z++) if (Side(x0, z, -1, 0) || Side(x0 + w - 1, z, 1, 0)) return true;
            return false;
        }
        // Aus vielen Plätzen den nehmen, der am besten an die Nachbarn anschließt: gleichmäßige Gassen statt großer Lücken
        (int x, int z, int w, int d, int m)? Site()
        {
            (int, int, int, int, int)? best = null; double bs = -1;
            for (int i = 0; i < 1500; i++)
            {
                int w = 3 + rand.Below(3), d = 3 + rand.Below(3); double a = (rand.Next() - 0.5) * 1.57, r = 8 + rand.Next() * 24;
                int x0 = (int)M.Round(Math.Cos(a) * r - w / 2.0), z0 = (int)M.Round(Math.Sin(a) * r - d / 2.0), g = LANE + 1;
                if (x0 + w > MID - g || Math.Max(Math.Abs(z0), Math.Abs(z0 + d - 1)) > x0 - 2) continue; // im eigenen Viertel bleiben
                bool ok = true; int near = 0;
                Each(x0 - LANE, z0 - LANE, w + 2 * LANE, d + 2 * LANE, (x, z, c) => { if (used[c] || (hgt[c] == 0 && x >= x0 && x < x0 + w && z >= z0 && z < z0 + d)) ok = false; });
                if (!ok) continue;
                var (m, lo) = Top(x0, z0, w, d); if (m - lo > 4 || Cramped(x0, z0, w, d)) continue;
                Each(x0 - g, z0 - g, w + 2 * g, d + 2 * g, (x, z, c) => { if (used[c]) near++; });
                double q = near + rand.Next() * 3; if (q > bs) { bs = q; best = (x0, z0, w, d, m); }
            }
            return best;
        }
        int first = boxes.Count;
        for (int n = 0; n < 15; n++)
        {
            if (Site() is not (int x0, int z0, int w, int d, int m)) break;
            int h = m > TOWN + 4 ? 2 + rand.Below(2) : 3 + rand.Below(5);
            Quad(x0, z0, w, d, (x, z, a, b, _) => Pillar(x, z, a, b, m + h));
            if (rand.Next() < 0.45 && w > 3 && d > 3) { int o = rand.Below(2); Quad(x0, z0 + o, w - 2, d - 2, (x, z, a, b, _) => Pillar(x, z, a, b, m + h + 2)); }
            // Torbogen: Tunnel durch das Haus, mit begehbarer Decke
            else if (w >= 4 || d >= 4) { if (w >= d) Cut(x0 + 1, z0, w - 2, d, m, 2); else Cut(x0, z0 + 1, w, d - 2, m, 2); }
        }
        // Brücken zwischen Dächern
        int bridges = 0;
        for (int i = first; i < boxes.Count; i += 4) foreach (var B in boxes) for (int ax = 0; ax < 2; ax++) for (int back = 0; back < 2; back++)
        {
            var (P, Q) = back == 1 ? (B, boxes[i]) : (boxes[i], B); if (ReferenceEquals(P, Q) || bridges >= 8) continue;
            var (a0, a1, b0, b1) = ax == 1 ? (P.Z1, P.X0, Q.Z0, Q.X0) : (P.X1, P.Z0, Q.X0, Q.Z0);
            int len = b0 - a0, s0 = Math.Max(a1, b1), s1 = Math.Min(ax == 1 ? P.X1 : P.Z1, ax == 1 ? Q.X1 : Q.Z1), y = Math.Min(P.Top, Q.Top), wd = Math.Min(3, s1 - s0);
            if (len < 2 || len > 9 || wd < 2) continue;
            var (x, z, w, d) = ax == 1 ? (s0, a0, wd, len) : (a0, s0, len, wd); bool ok = true;
            Quad(x, z, w, d, (X, Z, A, D, _) => Each(X, Z, A, D, (u, v, _) => { for (int q = y - 3; q <= y + 1; q++) if (q < 0 || Solid(u + MID, q, v + MID)) ok = false; })); if (!ok) continue;
            Bridge(x, z, w, d, y); bridges++;
        }
    }

    // ---------- Oberflächen: jede sichtbare Würfelseite ist ein Feld ----------
    void BuildFaces(Rng rand)
    {
        map = new int[N * N * H * 6]; Array.Fill(map, -1); var L = new List<int>();
        for (int y = 0; y < H; y++) for (int z = 0; z < N; z++) for (int x = 0; x < N; x++) if (Solid(x, y, z))
            for (int d = 0; d < 6; d++)
            {
                var D = DIRS[d]; if (d == 3 && y == 0) continue;
                if (!Solid(x + D[0], y + D[1], z + D[2])) { map[Id(x, y, z) * 6 + d] = L.Count / 4; L.Add(x); L.Add(y); L.Add(z); L.Add(d); }
            }
        F = L.ToArray(); NF = F.Length / 4;
        Dir = new byte[NF]; C = new float[NF * 3]; Nb = new int[NF * 4]; Array.Fill(Nb, -1); Kind = new byte[NF * 4]; Sky = new byte[NF]; Deco = new byte[NF];
        Walk = new bool[NF]; Array.Fill(Walk, true); BaseOf = new sbyte[NF]; Array.Fill(BaseOf, (sbyte)-1); PadOf = new sbyte[NF]; Array.Fill(PadOf, (sbyte)-1);
        for (int f = 0; f < NF; f++)
        {
            int x = F[f * 4], y = F[f * 4 + 1], z = F[f * 4 + 2], d = F[f * 4 + 3]; var n = DIRS[d]; Dir[f] = (byte)d;
            C[f * 3] = x + n[0] * 0.5f; C[f * 3 + 1] = y + n[1] * 0.5f + 0.5f; C[f * 3 + 2] = z + n[2] * 0.5f; // Boden liegt auf ganzen Höhen
            for (int k = 0; k < 4; k++)
            {
                int td = TANG[d][k]; var t = DIRS[td]; int X = x + n[0] + t[0], Y = y + n[1] + t[1], Z = z + n[2] + t[2], g, kind;
                if (Solid(X, Y, Z)) { g = At(X, Y, Z, td ^ 1); kind = 1; }
                else if (Solid(x + t[0], y + t[1], z + t[2])) { g = At(x + t[0], y + t[1], z + t[2], d); kind = 0; }
                else { g = At(x, y, z, td); kind = 2; }
                Nb[f * 4 + k] = g; Kind[f * 4 + k] = (byte)kind;
            }
            if (y == 0 && d != 2) Walk[f] = false; // Kaimauer am Wasser
            bool open = d != 3; for (int q = y + n[1] + (d == 2 ? 0 : 1); open && q < H; q++) if (Solid(x + n[0], q, z + n[2])) open = false;
            Sky[f] = (byte)(open ? d == 2 ? 2 : 1 : 0);
            if (d != 2 && d != 3 && Vox[Id(x, y, z)] == 2)
            {
                int r = Rel[Id(x, y, z)]; double q = rand.Next(); bool side = true;
                foreach (int t in TANG[d]) if (t != 2 && t != 3 && !Solid(x + DIRS[t][0], y, z + DIRS[t][2])) side = false;
                if (side && r % 2 == 1 && q < 0.6) Deco[f] = 1; else if (side && r == 0 && q < 0.22) Deco[f] = 2;
            }
        }
    }

    void BuildPads()
    {
        foreach (var b in Bases)
        {
            if (b.Start is { } a) { b.Spawn = new[] { At(a[0], a[1], a[2], a[3]) }; continue; }
            for (int z = b.Z - 2; z <= b.Z + 2; z++) for (int x = b.X - 2; x <= b.X + 2; x++) { int f = At(x, b.Y - 1, z, 2); BaseOf[f] = (sbyte)b.Team; b.Faces.Add(f); if (x == b.X && z == b.Z) Walk[f] = false; }
            b.Spawn = b.Faces.Where(f => Walk[f]).ToArray();
        }
        foreach (var g in Goals)
        {
            if (g.Type == "bomb") continue;
            for (int f = 0; f < NF; f++) if (Dir[f] == 2)
            {
                double dx = Math.Abs(C[f * 3] - g.X), dz = Math.Abs(C[f * 3 + 2] - g.Z);
                if (g.Type == "boat") { if (M.Hypot(dx, dz) < 4.1 && C[f * 3 + 1] == 1) g.Pad.Add(f); }
                else if (C[f * 3 + 1] == g.Y) { double m = Math.Max(dx, dz); if (m <= g.R) Walk[f] = false; else if (m == g.R + 1) g.Pad.Add(f); }
            }
        }
        Low = new byte[NF]; var L = new List<int>(); for (int f = 0; f < NF; f++) if (C[f * 3 + 1] < FLOOD) { Low[f] = 1; L.Add(f); }
        Lows = L.OrderBy(f => C[f * 3 + 1]).ToArray(); // läuft bei Flut voll, von unten nach oben
        foreach (var g in Goals) foreach (int f in g.Pad) PadOf[f] = (sbyte)g.Id;
    }

    void BuildWays()
    {
        // Laufweite ab Basis (für die Dauer des Rückteleports)
        Dist = Bases.Select(b =>
        {
            var d = new short[NF]; Array.Fill(d, (short)-1); var q = new List<int>(b.Spawn); foreach (int f in q) d[f] = 0;
            for (int i = 0; i < q.Count; i++) for (int k = 0; k < 4; k++) { int g = Nb[q[i] * 4 + k]; if (g >= 0 && d[g] < 0 && Walk[g] && (BaseOf[g] < 0 || BaseOf[g] == b.Team)) { d[g] = (short)(d[q[i]] + 1); q.Add(g); } }
            return d;
        }).ToArray();
        for (int f = 0; f < NF; f++) if (Dist.All(d => d[f] < 0)) Walk[f] = false;
        bool Ring(int f, List<int> o) { int x = F[f * 4], y = F[f * 4 + 1], z = F[f * 4 + 2]; for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) if (!o.Contains(At(x + i, y, z + j, 2))) return false; return true; } // rundherum begehbar
        var S0 = new List<int>(); // freie, ebene Plätze für Farbbomben, nicht direkt an einer Basis
        for (int f = 0; f < NF; f++) if (Dir[f] == 2 && Dist.All(d => d[f] > 11)) { var o = Around(f); if (o.Count > 14 && Ring(f, o)) S0.Add(f); }
        Spots = S0.ToArray();
        Rev = new byte[NF * 4]; for (int f = 0; f < NF; f++) for (int k = 0; k < 4; k++) { int g = Nb[f * 4 + k]; if (g >= 0) for (int m = 0; m < 4; m++) if (Nb[g * 4 + m] == f) Rev[f * 4 + k] = (byte)m; }
    }
    public List<int> Around(int f)
    {
        int x = F[f * 4], y = F[f * 4 + 1], z = F[f * 4 + 2]; var o = new List<int>();
        for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { int g = i != 0 || j != 0 ? At(x + i, y, z + j, 2) : f; if (g >= 0 && Walk[g] && BaseOf[g] < 0 && PadOf[g] < 0) o.Add(g); }
        return o;
    }

    // ---------- Abgerundete Kanten ----------
    void BuildRounding()
    {
        // Eine Ecke wird nur rund, wenn die acht Würfel ringsum eine saubere Kante oder Ecke bilden
        byte Soft(int x, int y, int z)
        {
            int n = 0, bits = 0; for (int i = 0; i < 8; i++) if (Solid(x + (i & 1), y + (i >> 1 & 1), z + (i >> 2))) { n++; bits |= 1 << i; }
            if (n == 1 || n == 7) return 1; if (n != 2 && n != 6) return 0;
            if (n == 6) bits ^= 255; int a = -1, b = -1; for (int i = 0; i < 8; i++) if ((bits >> i & 1) == 1) { if (a < 0) a = i; else b = i; }
            int q = a ^ b; return (byte)(q == 1 || q == 2 || q == 4 ? 1 : 0);
        }
        Rad = new byte[NF * 4]; // Radius an den Ecken (-u-v, +u-v, -u+v, +u+v)
        for (int f = 0; f < NF; f++)
        {
            var n = DIRS[Dir[f]]; var a = DIRS[TANG[Dir[f]][0]]; var b = DIRS[TANG[Dir[f]][2]];
            for (int i = 0; i < 4; i++) { int su = (i & 1) != 0 ? 1 : -1, sv = (i & 2) != 0 ? 1 : -1; int P(int k) => F[f * 4 + k] + (n[k] + a[k] * su + b[k] * sv - 1) / 2; Rad[f * 4 + i] = Soft(P(0), P(1), P(2)); }
        }
        Sp = new float[NF * SS * 3]; Span<double> o = stackalloc double[6];
        for (int f = 0; f < NF; f++) for (int j = 0; j < S; j++) for (int i = 0; i < S; i++) { Surf(f, i / (S - 1.0) - 0.5, j / (S - 1.0) - 0.5, o); int q = (f * SS + j * S + i) * 3; Sp[q] = (float)o[0]; Sp[q + 1] = (float)o[1]; Sp[q + 2] = (float)o[2]; }
    }
    static double Plateau(double t) { t = M.Clamp((t - ROUND) / (1 - 2 * ROUND), 0, 1); return t * t * (3 - 2 * t); }
    /// <summary>Punkt (u,v) in [-0.5,0.5] auf Feld f: gerundete Position in o[0..2], Normale in o[3..5].</summary>
    public void Surf(int f, double u, double v, Span<double> o)
    {
        int d = Dir[f], q = f * 4; var n = DIRS[d]; var a = DIRS[TANG[d][0]]; var b = DIRS[TANG[d][2]];
        double tu = 0, tv = 0, ru = 0, rv = 0; int su = u > 0 ? 1 : -1, sv = v > 0 ? 1 : -1, cu = Kind[q + (u > 0 ? 0 : 1)], cv = Kind[q + (v > 0 ? 2 : 3)];
        if (cu != 0) { int i = u > 0 ? 1 : 0; double t = Plateau(v + 0.5); ru = ROUND * (Rad[q + i] * (1 - t) + Rad[q + i + 2] * t); double e = 0.5 - Math.Abs(u); if (e < ru) tu = Math.Tan((1 - e / ru) * Math.PI / 4); }
        if (cv != 0) { int i = v > 0 ? 2 : 0; double t = Plateau(u + 0.5); rv = ROUND * (Rad[q + i] * (1 - t) + Rad[q + i + 1] * t); double e = 0.5 - Math.Abs(v); if (e < rv) tv = Math.Tan((1 - e / rv) * Math.PI / 4); }
        double l = 1 / M.Hypot(1, tu, tv), r = Math.Max(tu != 0 ? ru : 0, tv != 0 ? rv : 0); int gu = cu == 1 ? -1 : 1, gv = cv == 1 ? -1 : 1;
        double U = tu != 0 ? su * (0.5 - ru * (1 - tu * l)) : u, V = tv != 0 ? sv * (0.5 - rv * (1 - tv * l)) : v, D = -(tu != 0 ? gu : gv) * r * (1 - l);
        for (int i = 0; i < 3; i++) { o[i] = C[f * 3 + i] + a[i] * U + b[i] * V + n[i] * D; o[i + 3] = (n[i] + a[i] * su * tu * gu + b[i] * sv * tv * gv) * l; }
    }
    public (double u, double v) Uv(int f, double[] p)
    {
        int d = Dir[f]; var a = DIRS[TANG[d][0]]; var b = DIRS[TANG[d][2]]; double u = 0, v = 0;
        for (int i = 0; i < 3; i++) { double q = p[i] - C[f * 3 + i]; u += q * a[i]; v += q * b[i]; }
        return (M.Clamp(u, -0.5, 0.5), M.Clamp(v, -0.5, 0.5));
    }

    // Reihenfolge, in der Regen die Farbe auflöst: Flecken aus weichem Rauschen
    void BuildWash()
    {
        const int B = 96; var bk = new List<int>[B]; for (int i = 0; i < B; i++) bk[i] = new();
        for (int f = 0; f < NF; f++)
        {
            int s = Sky[f]; if (s == 0 || BaseOf[f] >= 0) continue;
            for (int i = 0; i < SS; i++)
            {
                int q = (f * SS + i) * 3; double x = Sp[q], y = Sp[q + 1], z = Sp[q + 2]; if (s == 1 && M.Noise3(x * 0.9 + 50, y * 0.9, z * 0.9) > 0.5) continue;
                double n = M.Noise3(x * 2.3, y * 2.3, z * 2.3) * 0.65 + M.Noise3(x * 0.4 + 9, y * 0.4, z * 0.4) * 0.35; bk[(int)M.Clamp((int)(n * B), 0, B - 1)].Add(q / 3);
            }
        }
        Wash = bk.Where(b => b.Count > 0).Select(b => b.ToArray()).ToArray();
    }
}
