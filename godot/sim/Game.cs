// Farbschlacht: Spielregeln ohne Grafik. Entspricht ../sim.js Schritt für Schritt (gleiche Zufallsfolge, gleiche Reihenfolge),
// damit beide Fassungen dieselbe Partie spielen und gemeinsam in einem Raum laufen können. Regeln immer in beiden ändern.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;

namespace Farbschlacht.Sim;

public sealed class Rules
{
    public int TeamSize = 3;                     // Schnecken je Team
    public double Tank = 40;                     // Grundgröße Farbspeicher
    public double[] Over = { 0, 3, 6, 9 };       // Kosten zum Übermalen fremder Farbe je Stärke 1..3 (pro Feldlänge)
    public double Speed = 5;                     // Felder pro Sekunde
    public double EnemySpeed = 1;                // Tempo der gegnerischen Teams
    public double Time = 1;                      // Faktor für die Dauer der Events
    public double Need = 1;                      // Faktor für die Farbmenge der Ziele
    public string Map = "insel";                 // Karte, siehe Maps.cs
}

/// <summary>Wid: Breite der Spur, Lev: Stärke der Spur ohne Umschalttaste.</summary>
public sealed record Role(string Key, string Name, double Cap, double Speed, double Size, double Wid, int Lev, string Info);
public sealed record Phase(string Id, string Kind, double Dur, string Title, string Text, bool Tide = false);

public static class Data
{
    public static readonly string[] Teams = { "Rot", "Gelb", "Grün", "Blau" }; // Nachbarn auf der Insel in dieser Reihenfolge
    public static readonly int[] All = { 0, 1, 2, 3 };
    public static readonly Role[] Roles =
    {
        new("tank", "Tankschnecke", 2.4, 0.7, 1.22, 1.35, 2, "Riesiger Speicher und breite, starke Spur, aber langsam"),
        new("scout", "Späherin", 0.9, 1.4, 0.86, 0.5, 1, "Schnell und weit unterwegs: dünne Spur, halber Verbrauch, sieht Gegner"),
        new("mason", "Verstärkerin", 1.38, 1, 1.0, 1, 1, "Verstärkt Wege doppelt so schnell"),
        new("all", "Allrounderin", 1.3, 1.05, 1.0, 1, 1, "Von allem etwas"),
    };
    public static int RoleIndex(string key) => Array.FindIndex(Roles, r => r.Key == key);
    public static readonly string[][] Names = { new[] { "Rubina", "Kirsa", "Mohna", "Paprika" }, new[] { "Zitra", "Sola", "Honia", "Currya" }, new[] { "Minza", "Olivia", "Farna", "Smaragda" }, new[] { "Azura", "Marina", "Indiga", "Kobalta" } };
    public static readonly Phase[] Phases =
    {
        new("build", "calm", 35, "Erste Wege", "Bahnt euch Wege zu euren Kuppeln. Sie stehen drüben bei den anderen Teams."),
        new("mix", "coop", 80, "Farben mischen", "Jede Amphore braucht zwei Teams und steht weit weg von beiden. Eure Wege kreuzen sich!"),
        new("flip", "comp", 50, "Die Stimmung kippt!", "Jetzt gewinnt an jeder Amphore das Team mit der meisten Farbe.", true),
        new("heat", "heat", 40, "Mittagshitze", "Alle Spuren sind festgebacken, neue Farbe hält nicht. Liefert über eure Wege: Jedes erreichbare Ziel zählt."),
        new("rain", "rain", 16, "Regenguss", "Dünne Wege werden abgewaschen. Unter Brücken und Bögen bleibt Farbe trocken."),
        new("light", "coop", 65, "Sturmwarnung", "Füllt gemeinsam den Leuchtturm, sonst trifft alle ein schweres Unwetter.", true),
        new("storm", "rain", 16, "Unwetter", "Der Leuchtturm blieb dunkel. Selbst starke Wege leiden.", true),
        new("boats", "comp", 60, "Schiffe taufen", "Wer ein Boot zuerst füllt, bekommt es."),
        new("rain2", "rain", 14, "Noch ein Schauer", "Achtet auf euren Rückweg."),
        new("final", "comp", 60, "Letzter Anstrich", "Eure Punkte haben den Leuchtturm schon vorgefüllt. Wer ihn zuerst voll hat, gewinnt!"),
    };
    public static readonly Phase Tide = new("tide", "tide", 0, "Flut", "");
    // Finale: Punkte füllen den Leuchtturm vor. Mehr Punkte bringen immer mehr Vorsprung, jeder weitere aber etwas weniger.
    // Voll ist er, wenn das führende Team noch Rest Farbe dazugibt; wer weniger Punkte hat, braucht entsprechend mehr.
    public const double Rest = 180, Warn = 20;   // Warn: so viele Sekunden vor Hitze, Regen und Flut wird gewarnt
    public static double Head(double v) => 5 * Math.Pow(Math.Max(0, v), 0.7);
    public const double BombNeed = 24, BombR = 4.5, BombEvery = 12; // Farbbomben: Farbbedarf, Umkreis, Sekunden bis zur nächsten
}

/// <summary>Menge von Feldern in der Reihenfolge des Eintragens.</summary>
public sealed class FaceSet
{
    readonly bool[] has; public readonly List<int> L = new();
    public FaceSet(int n) { has = new bool[n]; }
    public int Count => L.Count;
    public void Add(int f) { if (has[f]) return; has[f] = true; L.Add(f); }
    public void Clear() { foreach (int f in L) has[f] = false; L.Clear(); }
    public void DropFirst(int n) { for (int i = 0; i < n; i++) has[L[i]] = false; L.RemoveRange(0, n); }
}

public sealed class Way { public List<int> F; public double Paint; }

public sealed class Snail
{
    public int Id, Team, Role; public bool Human; public string Name = "", Bot = "", Peer = "";
    public double Cap, Tank, Spd; public int Face; public double[] P = new double[3], H = new double[3], Wish;
    public bool Thick, Act, Moving, Distress, Gull, Cutting, Skip, Lk, Lay, Track; public int Giving, WallLev;
    public double Slow, Blocked, DistressT, Port, PortDur; public string Why = "", BWhy = "";
    // Lage vor dem letzten Schritt, damit das Bild dazwischen mischen kann
    public int LastFace = -1; public double[] LastP = new double[3];
    // Computersteuerung
    public string Mode = "idle"; public Way Path; public int Pi, HomeFail, HomeSpot = -1; public Goal Goal; public Snail Mate;
    public double Think, Wait, Force, Still, StuckT, LastStuck = -1e9, Fled = -1e9; public double[] Seen;
    // Mehrspieler
    public int W, Ack, Inq; public double Credit, Debt, Idle; public Action<double> Drive; public Action<double, double> OnTrack;
    public List<Step> Q = new(); public double[] Acts; public bool? Full; public double Told = -1e9;
    public Role R => Data.Roles[Role];
}
public struct Step { public int Sq, F, Fl; public double U, V; }

public sealed class Ev
{
    public string Type; public Snail S, M; public Goal G; public int Team, L; public double V, R; public string Why, Text; public double[] At; public Phase Phase; public bool Ok, Over, Thick, Mine, Sent;
}

public partial class Game
{
    const int S = World.S, SS = World.SS, NT = World.NT; const double BR = 0.42, INKCOST = 1.19;
    static readonly int[][] DIRS = World.DIRS, TANG = World.TANG; static readonly int[] ALL = Data.All;
    static readonly double[] WGT = Enumerable.Range(0, SS).Select(i => { int a = i % S, b = i / S; return (double)(float)((a % (S - 1) != 0 ? 1 : 0.5) * (b % (S - 1) != 0 ? 1 : 0.5) / ((S - 1) * (S - 1))); }).ToArray();
    static readonly int[][] EDGE = Enumerable.Range(0, 4).Select(k => Enumerable.Range(0, S).Select(i => k == 0 ? i * S + S - 1 : k == 1 ? i * S : k == 2 ? (S - 1) * S + i : i).ToArray()).ToArray();

    protected readonly Level Lv; // nur in der Kampagne (Campaign.cs), die Teile hiervon durch eigene Regeln ersetzt
    public Rules R; public World W; public Rng Rand;
    // Farbe je Messpunkt: Team, Deckung (ab 128 gilt der Punkt als bemalt), Stärke, letzte Verstärkung
    public sbyte[] Own; public byte[] Amt, Lev; ushort[] tch;
    public float[] Area, Tot, Lvl; public byte[] Link; public ushort[] Thru; readonly byte[] lab = new byte[SS]; readonly byte[] stk = new byte[SS * 5];
    public FaceSet Dirty, Fresh, Net, Film; public double[] Chg; public bool Quiet; readonly int[] bf = new int[64]; public int[] Bf => bf;
    public double[] Count = new double[NT], Total = new double[NT], Hot = new double[NT]; public int[] Score = new int[NT];
    public List<Ev> Events = new(); public double T, Left, Dur, Level = World.EBB; public bool Over, Warned, LightOk, Drowned; public int Pi = -1;
    public bool[][] Conn, ConnE; public double ConnT; int[] connQ;
    public Snail[] Snails; public Snail Human; public int StCoop, StRescue, StStuck, StPort, StSwept, StBomb; public double StWashed, StCut;
    int wetN; double bombT = 15;
    sealed class Burst { public (double d, int q)[] L; public int I, T, Lev; public double R, K; public bool All; }
    readonly List<Burst> bursts = new();
    readonly Snail ghost = new() { Track = false };

    public Game(int seed = 7, int run = 0, int team = -1, string role = "all", Rules rules = null, string[][] comp = null, World world = null, Level level = null)
    {
        Lv = level; R = rules ?? new Rules(); W = world ?? World.For(seed, R.Map); Rand = new Rng((double)seed * 31 + run); int n = W.NF;
        Own = new sbyte[n * SS]; Array.Fill(Own, (sbyte)-1); Amt = new byte[n * SS]; Lev = new byte[n * SS]; tch = new ushort[n * SS];
        Area = new float[n * NT]; Tot = new float[n]; Lvl = new float[n]; Link = new byte[n * 4]; Thru = new ushort[n * NT];
        Dirty = new FaceSet(n); Fresh = new FaceSet(n); Chg = new double[(n >> 5) + 1]; Array.Fill(Chg, -9);
        Conn = ALL.Select(_ => new bool[n]).ToArray(); ConnE = ALL.Select(_ => new bool[n * 4]).ToArray(); connQ = new int[n * 4];
        pG = new float[n * 4 + 4]; prev = new int[n * 4 + 4]; seen = new int[n * 4 + 4];
        foreach (var b in W.Bases) foreach (int f in b.Faces) for (int i = 0; i < SS; i++)
        {
            int q = f * SS + i; double x = W.Sp[q * 3], z = W.Sp[q * 3 + 2], d = M.Hypot(x - b.X, z - b.Z) + (M.Noise3(x * 1.7, 0, z * 1.7) - 0.5) * 0.5;
            Own[q] = (sbyte)b.Team; Lev[q] = 3; Amt[q] = (byte)M.Clamp((2.62 - d) * 1600 + 128, 0, 255); Fresh.Add(f); Dirty.Add(f);
        }
        Relink();
        var order = new[] { "tank", "scout", "mason", "all" }; var L = new List<Snail>();
        for (int t = 0; t < NT; t++)
        {
            var roles = comp != null ? comp[t] : order.Take(R.TeamSize).ToArray(); // comp: feste Rollen je Team, für Testspiele
            if (t == team) roles = new[] { role }.Concat(order.Where(r => r != role)).Take(R.TeamSize).ToArray();
            for (int i = 0; i < roles.Length; i++) L.Add(MakeSnail(t, Data.RoleIndex(roles[i]), i, t == team && i == 0));
        }
        Snails = L.ToArray(); Human = Snails.FirstOrDefault(s => s.Human);
        NextPhase();
    }
    Snail MakeSnail(int team, int role, int i, bool human)
    {
        var b = W.Bases[team]; int f = b.Spawn[(i * 7 + 2) % b.Spawn.Length]; double cap = M.Round(R.Tank * Data.Roles[role].Cap), dx = World.MID - b.X, dz = World.MID - b.Z, l = M.Hypot(dx, dz);
        return new Snail { Id = team * 4 + i, Team = team, Role = role, Human = human, Name = Data.Names[team][i], Bot = Data.Names[team][i], Cap = cap, Tank = cap, Spd = Data.Roles[role].Speed, Face = f,
            P = new double[] { W.C[f * 3], W.C[f * 3 + 1], W.C[f * 3 + 2] }, H = new[] { dx / l, 0, dz / l }, Think = 0.4 + Rand.Next() * 1.5 };
    }
    public bool HasHuman(int t) { foreach (var s in Snails) if (s.Human && s.Team == t) return true; return false; }
    public void SetRole(Snail s, int role) { s.Role = role; s.Spd = s.R.Speed; double f = s.Tank / s.Cap; s.Cap = M.Round(R.Tank * s.R.Cap); s.Tank = f * s.Cap; }
    public void ToAI(Snail s) { s.Human = false; s.Wish = null; s.Act = s.Thick = false; s.Mode = s.Port > 0 ? "port" : "idle"; s.Path = null; s.Pi = 0; s.Goal = null; s.Mate = null; s.Think = Rand.Next() * 0.6; s.Wait = s.StuckT = 0; s.HomeFail = 0; }
    public void Emit(Ev e) => Events.Add(e);
    static readonly Phase[] PH = Data.Phases;
    public virtual Phase Phase => Pi >= 0 && Pi < PH.Length ? PH[Pi] : null;
    public virtual double WarnTime => Data.Warn;
    public virtual Phase Alarm // was als Nächstes Wege oder Schnecken bedroht
    {
        get
        {
            var p = Phase; if (Over || p == null || Pi + 1 >= PH.Length) return null; var n = PH[Pi + 1];
            if (n.Tide && !p.Tide) return Data.Tide; return (n.Kind == "heat" || n.Kind == "rain") && p.Kind != "rain" ? n : null;
        }
    }
    public virtual double Sea // Wasserstand, auf allen Rechnern aus Phase und Restzeit berechnet
    {
        get
        {
            var p = Phase; if (p == null) return World.EBB; bool was = Pi > 0 && PH[Pi - 1].Tide; double k = Dur - Left;
            double up = p.Tide ? was ? 1 : Math.Min(1, k / 10) : was ? Math.Max(0, 1 - k / 8) : 0; return World.EBB + (World.FLOOD - World.EBB) * up;
        }
    }
    public virtual double TideIn { get { double t = Left; if (Phase == null || Phase.Tide) return 0; for (int i = Pi + 1; i < PH.Length; i++) { if (PH[i].Tide) return t; t += PH[i].Dur * R.Time; } return 999; } }
    public bool Wet(int f) => W.Low[f] != 0 && W.C[f * 3 + 1] < Level;
    public bool Coop => Phase?.Kind == "coop";
    public bool Heat => Phase?.Kind == "heat";
    void AddScore(int t, int v, string why, double[] at = null)
    {
        if (Over || Phase?.Id == "final") return; // im Finale zählt nur noch der Leuchtturm
        Score[t] = Math.Max(0, Score[t] + v); Emit(new Ev { Type = "score", Team = t, V = v, Why = why, At = at });
    }
    static double[] Pos(Goal g) => new[] { g.X, g.Y, g.Z };

    // ---------- Phasen ----------
    public virtual double Need(Goal g)
    {
        double k = R.Need * R.TeamSize / 3;
        return M.Round(k * (g.Type == "bomb" ? Data.BombNeed : g.Team >= 0 ? 40 + 20 * g.Stage : g.Type == "shell" ? g.Owner < 0 ? 34 : 46 : g.Type == "spring" ? g.Owner < 0 ? 60 : 80 : g.Perm ? g.Owner < 0 ? 28 : 42 : g.Type == "amph" ? 52
            : g.Type == "light" ? Over || Phase?.Id == "final" ? Data.Head(Score.Max()) + Data.Rest : 120 : 55));
    }
    public virtual double Accepts(Goal g, int t)
    {
        var p = Phase; if (p == null || Over || (g.Type == "shell" && Level > 1)) return 0;
        if (g.Type == "bomb") return g.Face < 0 || Heat ? 0 : Math.Max(0, Need(g) - g.Sum());
        if (p.Id == "heat") return g.Type == "boat" || (g.Team >= 0 && g.Team != t) ? 0 : 999;
        if (p.Id == "final") return g.Type == "light" ? Math.Max(0, Need(g) - g.Amt[t]) : 0;
        if (g.Team >= 0) return g.Team == t ? Need(g) - g.Amt[t] : 0;
        if (g.Perm) return g.Owner == t ? 0 : Need(g) - g.Amt[t];
        if (g.Type == "amph") return p.Id == "mix" ? g.Pair[0] == t || g.Pair[1] == t ? Math.Max(0, Need(g) - g.Amt[t]) : 0 : p.Id == "flip" ? 999 : 0;
        if (g.Type == "light") return p.Id == "light" ? Math.Max(0, Need(g) - g.Amt[t]) : 0;
        return p.Id == "boats" && g.Owner < 0 ? Need(g) - g.Amt[t] : 0;
    }
    protected virtual void NextPhase()
    {
        if (Pi >= 0) EndPhase(Phase);
        Pi++;
        if (Phase?.Id == "storm" && LightOk) Pi++;
        var p = Phase; if (p == null) { Finish(); return; }
        Left = Dur = p.Dur * (p.Kind == "rain" ? 1 : R.Time); Warned = false;
        if (p.Id is "mix" or "flip") foreach (var g in W.Goals) if (g.Type == "amph") { g.Empty(); g.Done = false; }
        if (p.Id is "light" or "final") foreach (var g in W.Goals) if (g.Type == "light") { g.Empty(); g.Done = false; g.Owner = -1; if (p.Id == "final") for (int t = 0; t < NT; t++) g.Amt[t] = Start(t); }
        Array.Clear(Hot); if (p.Kind == "heat") bursts.Clear();
        if (p.Kind == "rain") StartRain(p);
        foreach (var s in Snails) if (!s.Human && s.Mode != "stuck" && s.Mode != "port") s.Think = Rand.Next() * 0.8;
        Emit(new Ev { Type = "phase", Phase = p });
    }
    public void Tide() // Wasser steigt oder fällt; unter Wasser hält keine Farbe
    {
        var L = W.Lows; double sea = Level = Sea; while (wetN > 0 && W.C[L[wetN - 1] * 3 + 1] >= sea) wetN--;
        Quiet = true; for (; wetN < L.Length && W.C[L[wetN] * 3 + 1] < sea; wetN++) { int f = L[wetN]; for (int q = f * SS; q < f * SS + SS; q++) if (Amt[q] != 0) Put(q, f, -1, 0, 0); }
        Quiet = false;
        if (sea > 1 && !Drowned) { Drowned = true; foreach (var g in W.Goals) if (g.Type == "shell") { g.Owner = -1; g.Empty(); g.Stage = 0; } } else if (sea <= 1) Drowned = false;
    }
    protected virtual void Sweep(Snail s) // ins Meer gespült: Die Möwe trägt die Schnecke zur Basis, langsamer als der Fußweg
    {
        s.Port = s.PortDur = PortTime(s) + 3; s.Gull = true; s.Tank = 0; s.Wish = null; s.Act = false; s.Path = null; s.Goal = null; s.Mate = null; s.Distress = false; s.Mode = "port"; StSwept++; Emit(new Ev { Type = "swept", S = s });
    }
    // Farbbomben: Alle Teams füllen dieselbe Bombe, der letzte Rest entscheidet über die Farbe
    public virtual void SetBomb(Goal g, int f)
    {
        if (g.Face == f) return; if (g.Face >= 0) { W.Walk[g.Face] = true; foreach (int p in g.Pad) W.PadOf[p] = -1; }
        g.Face = f; g.Pad = new(); g.Empty(); if (f < 0) return;
        foreach (int p in W.Around(f)) if (p != f) { g.Pad.Add(p); }
        foreach (int p in g.Pad) W.PadOf[p] = (sbyte)g.Id;
        W.Walk[f] = false; g.X = W.C[f * 3]; g.Y = W.C[f * 3 + 1]; g.Z = W.C[f * 3 + 2]; Emit(new Ev { Type = "bomb", G = g });
    }
    void Bombs(double dt)
    {
        Goal g = null; int first = W.Goals.Count - World.BOMBS;
        for (int i = first; i < W.Goals.Count; i++) { var b = W.Goals[i]; if (b.Face >= 0 && (Heat || (W.Low[b.Face] != 0 && Level > 1))) SetBomb(b, -1); } // In der Hitze hält keine Farbe, die Flut nimmt Bomben mit
        for (int i = first; i < W.Goals.Count && g == null; i++) if (W.Goals[i].Face < 0) g = W.Goals[i];
        if (g == null || Heat || (bombT -= dt) > 0) return;
        for (int n = 0; n < 40; n++)
        {
            int f = W.Spots[Rand.Below(W.Spots.Length)]; double x = W.C[f * 3], y = W.C[f * 3 + 1], z = W.C[f * 3 + 2]; bool Far(double a, double b, double c, double r) => M.Hypot(a - x, b - y, c - z) > r;
            if ((Tot[f] > 0.05 && n < 30) || (W.Low[f] != 0 && TideIn < 45) || W.Around(f).Count < 15 || W.Goals.Any(b => b.Type == "bomb" && b.Face >= 0 && !Far(b.X, b.Y, b.Z, 14)) || Snails.Any(s => !Far(s.P[0], s.P[1], s.P[2], 4))) continue;
            SetBomb(g, f); bombT = Data.BombEvery; return;
        }
        bombT = 1;
    }
    int washB, washI, washD, washT, washN;
    public void StartRain(Phase p) { washB = washI = washD = 0; washT = W.Wash.Sum(b => b.Length); washN = p.Id == "storm" ? 2 : 1; } // Regen löst Farbe in Flecken auf; Reihenfolge aus weichem Rauschen
    public void Rain()
    {
        double to = washT * M.Clamp(1 - (Left - 1) / (Dur - 1), 0, 1); Quiet = true;
        while (washD < to && washB < W.Wash.Length)
        {
            var b = W.Wash[washB]; if (washI >= b.Length) { washB++; washI = 0; continue; }
            int q = b[washI++], f = q / SS; washD++; if (Amt[q] == 0) continue;
            int l = Lev[q] - washN; if (Amt[q] >= 128) StWashed += WGT[q - f * SS]; if (l > 0) Put(q, f, Own[q], Amt[q], l); else Put(q, f, -1, 0, 0);
        }
        Quiet = false;
    }
    void EndPhase(Phase p)
    {
        var G = W.Goals;
        if (p.Id == "mix")
        {
            int n = G.Count(g => g.Type == "amph" && g.Done);
            if (n == 4) { foreach (int t in ALL) AddScore(t, 30, "Alle Mischfarben"); StCoop++; }
            Emit(new Ev { Type = "result", Ok = n == 4, Text = n == 4 ? "Alle vier Mischfarben geschafft: 30 Punkte extra für jedes Team." : n + " von 4 Amphoren gefüllt. Der gemeinsame Bonus ist weg." });
        }
        if (p.Id == "flip") foreach (var g in G) if (g.Type == "amph")
        {
            int[] pts = { 45, 20, 10, 5 }; var o = ALL.Where(t => g.Amt[t] > 0.5).OrderByDescending(t => g.Amt[t]).ToArray();
            for (int i = 0; i < o.Length; i++) AddScore(o[i], pts[i], g.Name, Pos(g)); if (o.Length > 0) g.Owner = o[0]; g.Done = true;
            if (g.Owner >= 0) StartBurst(g, g.Owner, 3, 2);
        }
        if (p.Id == "light")
        {
            var g = G[0]; LightOk = g.Done; if (g.Done) StCoop++;
            foreach (int t in ALL) AddScore(t, g.Done ? 60 : -30, g.Done ? "Leuchtturm" : "Unwetter");
            Emit(new Ev { Type = "result", Ok = g.Done, Text = g.Done ? "Der Leuchtturm strahlt: 60 Punkte für jedes Team, der Sturm zieht vorbei." : "Der Leuchtturm blieb dunkel: Alle verlieren 30 Punkte." });
        }
        if (p.Id == "final") { G[0].Owner = Ranking()[0]; G[0].Done = true; }
    }
    public double Start(int t) => Data.Head(Score[t]) * R.Need * R.TeamSize / 3; // so viel Farbe bringt das Team mit seinen Punkten in den Leuchtturm mit
    public int[] Ranking() { var g = W.Goals[0]; return ALL.OrderByDescending(t => g.Owner == t).ThenByDescending(t => g.Amt[t]).ThenByDescending(t => Score[t]).ToArray(); } // Endstand nach Füllung des Leuchtturms
    void Finish()
    {
        Over = true; for (int t = 0; t < NT; t++) Total[t] = M.Round(Count[t]);
        foreach (var g in W.Goals) if (g.Owner >= 0) StartBurst(g, g.Owner, g.Type == "light" ? 9 : 7, 2);
        Emit(new Ev { Type = "over" });
    }

    // ---------- Farbe ----------
    public void Put(int q, int f, int t, int a, int l) // einen Messpunkt setzen und Flächen mitzählen
    {
        double w = WGT[q - f * SS]; int o = Own[q];
        if (Amt[q] >= 128) { Area[f * NT + o] = (float)(Area[f * NT + o] - w); Tot[f] = (float)(Tot[f] - w); Count[o] -= w; Lvl[f] = (float)(Lvl[f] - w * Lev[q]); }
        Own[q] = (sbyte)t; Amt[q] = (byte)a; Lev[q] = (byte)l; if (a >= 128) { Area[f * NT + t] = (float)(Area[f * NT + t] + w); Tot[f] = (float)(Tot[f] + w); Count[t] += w; Lvl[f] = (float)(Lvl[f] + w * l); }
        Fresh.Add(f); Dirty.Add(f); Film?.Add(f); Chg[f >> 5] = T; if (Net != null && !Quiet) Net.Add(f);
    }
    public int Near4(int f, double r, double x, double y, double z) // Felder rund um einen Punkt, Ergebnis in Bf
    {
        int n = 1; var b = bf; b[0] = f; double r2 = (r + 0.72) * (r + 0.72);
        for (int i = 0; i < n && i < 14; i++) for (int k = 0; k < 4; k++)
        {
            int g = W.Nb[b[i] * 4 + k]; if (g < 0 || n > 60) continue; int c = g * 3; double dx = W.C[c] - x, dy = W.C[c + 1] - y, dz = W.C[c + 2] - z; if (dx * dx + dy * dy + dz * dz > r2) continue;
            int j = 0; while (j < n && b[j] != g) j++; if (j == n) b[n++] = g;
        }
        return n;
    }
    /// <summary>Pinselabdruck genau unter der Schnecke; gibt die verbrauchte Farbe zurück.</summary>
    public virtual double Brush(Snail s)
    {
        if (Heat || (s.Skip && OnOwn(s))) return 0;
        int t = s.Team; var (u, v) = W.Uv(s.Face, s.P); Span<double> o = stackalloc double[6]; W.Surf(s.Face, u, v, o); double x = o[0], y = o[1], z = o[2]; var ro = s.R;
        double r = BR * ro.Wid * (0.93 + 0.14 * M.Noise3(x * 2.2, y * 2.2, z * 2.2)), far = (r + 0.08) * (r + 0.08); int n = Near4(s.Face, r, x, y, z), add = ro.Key == "mason" ? 2 : 1, now = (int)(T * 10); bool over = s.Cutting; double c = 0, cut = 0; var sp = W.Sp;
        for (int i = 0; i < n; i++)
        {
            int f = bf[i]; if (W.BaseOf[f] >= 0 || Wet(f)) continue;
            for (int j = 0, q = f * SS; j < SS; j++, q++)
            {
                double dx = sp[q * 3] - x, dy = sp[q * 3 + 1] - y, dz = sp[q * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > far) continue;
                int a = (int)M.Clamp(((r - Math.Sqrt(d2)) / 0.16 + 0.5) * 255, 0, 255); if (a == 0) continue; int ca = Amt[q], co = Own[q]; double w = WGT[j], left = s.Tank - c;
                if (ca >= 128 && co != t)
                {
                    if (!over) continue;
                    if (a >= 128) { double k = w * INKCOST * R.Over[Lev[q]]; if (left < k) continue; c += k; cut += w; Put(q, f, t, a, ro.Lev); tch[q] = (ushort)now; } else Put(q, f, co, Math.Min(ca, 255 - a), Lev[q]);
                }
                else if (co != t || a > ca)
                {
                    if (a >= 128 && !(co == t && ca >= 128)) { int l = s.Thick && left > 1 ? Math.Min(3, ro.Lev + add) : ro.Lev; double k = w * INKCOST * (add > 1 ? Math.Min(2, l) : l); if (left < k) continue; c += k; Put(q, f, t, a, l); tch[q] = (ushort)now; }
                    else if (a > ca) Put(q, f, t, a, Lev[q]);
                }
                if (s.Thick && Own[q] == t && Amt[q] >= 128 && Lev[q] < 3 && now - tch[q] > 15 && s.Tank - c > 0.5) { c += w * INKCOST; Put(q, f, t, Amt[q], Math.Min(3, Lev[q] + add)); tch[q] = (ushort)now; }
            }
        }
        s.Tank = Math.Max(0, s.Tank - c); if (cut > 0) { StCut += cut; s.Slow = 0.25; } return c;
    }
    /// <summary>Farbklecks rund um ein fertiges Ziel, breitet sich weich aus; fremde Farbe bleibt, außer eine Bombe färbt alles um.</summary>
    public void StartBurst(Goal g, int t, double r, int l, bool all = false)
    {
        var L = new List<(double d, int q)>(); var near = new List<int>();
        for (int f = 0; f < W.NF; f++) { if (W.BaseOf[f] >= 0) continue; double dx = W.C[f * 3] - g.X, dy = W.C[f * 3 + 1] - g.Y, dz = W.C[f * 3 + 2] - g.Z; if (dx * dx + dy * dy + dz * dz <= (r + 2) * (r + 2)) near.Add(f); }
        var D = new double[near.Count * SS]; double gx = g.X, gy = g.Y, gz = g.Z; // Rauschen ist teuer: auf alle Kerne verteilen und weit Entferntes auslassen
        Parallel.For(0, near.Count, i =>
        {
            for (int j = 0; j < SS; j++)
            {
                int q = near[i] * SS + j; double x = W.Sp[q * 3], y = W.Sp[q * 3 + 1], z = W.Sp[q * 3 + 2], d = M.Hypot(x - gx, y - gy, z - gz);
                D[i * SS + j] = d > r + 1.85 ? 1e9 : d + (M.Noise3(x * 1.1, y * 1.1, z * 1.1) - 0.5) * 2.6 + (M.Noise3(x * 3, y * 3, z * 3) - 0.5) * 0.8;
            }
        });
        for (int i = 0; i < D.Length; i++) if (D[i] < r + 0.1) L.Add((D[i], near[i / SS] * SS + i % SS));
        var A = L.ToArray(); Array.Sort(A); bursts.Add(new Burst { L = A, T = t, R = r, Lev = l, All = all }); Emit(new Ev { Type = "burst", G = g, Team = t, R = r, L = l });
    }
    public void Animate(double dt)
    {
        Quiet = true;
        foreach (var b in bursts)
        {
            b.K += dt / 0.9; double e = 1 - Math.Min(1, b.K), Rr = b.R * (1 - e * e);
            for (; b.I < b.L.Length && b.L[b.I].d <= Rr + 0.1; b.I++)
            {
                var (d, q) = b.L[b.I]; int f = q / SS, a = (int)M.Clamp((b.R - d) * 1275 + 128, 0, 255); if (Wet(f)) continue; int ca = Amt[q], co = Own[q];
                if (b.All && ca >= 128 && (co != b.T || Lev[q] < b.Lev)) { if (a >= 128) Put(q, f, b.T, co == b.T ? Math.Max(a, ca) : a, b.Lev); else if (co != b.T) Put(q, f, co, Math.Min(ca, 255 - a), Lev[q]); }
                else if (ca < 128 && a > ca) Put(q, f, b.T, a, b.Lev);
            }
        }
        bursts.RemoveAll(b => !(b.I < b.L.Length && b.K < 1.2)); Quiet = false; Relink();
    }
    protected void Relink() // welche Teams haben an welcher Feldkante durchgehende Farbe
    {
        foreach (int f in Fresh.L)
        {
            int b = f * SS; for (int k = 0; k < 4; k++) { int m = 0; foreach (int e in EDGE[k]) if (Amt[b + e] >= 128) m |= 1 << Own[b + e]; Link[f * 4 + k] = (byte)m; }
            Array.Clear(lab); Array.Clear(Thru, f * NT, NT);
            for (int i = 0; i < SS; i++) if (lab[i] == 0 && Amt[b + i] >= 128) { int m = Flood(f, i), x = 0; for (int k = 0; k < 4; k++) if ((m >> k & 1) != 0) x |= m << (k * 4); Thru[f * NT + Own[b + i]] |= (ushort)x; }
        }
        Fresh.Clear();
    }
    int Flood(int f, int i0) // zusammenhängender Farbfleck innerhalb eines Feldes; liefert die berührten Kanten
    {
        int b = f * SS, t = Own[b + i0], n = 0, m = 0; stk[n++] = (byte)i0; lab[i0] = 1;
        while (n > 0)
        {
            int i = stk[--n], x = i % S, y = i / S; if (x == S - 1) m |= 1; if (x == 0) m |= 2; if (y == S - 1) m |= 4; if (y == 0) m |= 8;
            if (x < S - 1) n = Fl(b, i + 1, t, n); if (x > 0) n = Fl(b, i - 1, t, n); if (y < S - 1) n = Fl(b, i + S, t, n); if (y > 0) n = Fl(b, i - S, t, n);
        }
        return m;
    }
    int Fl(int b, int i, int t, int n) { if (lab[i] == 0 && Amt[b + i] >= 128 && Own[b + i] == t) { lab[i] = 1; stk[n++] = (byte)i; } return n; }
    int Patch(Snail s) { Array.Clear(lab); if (W.BaseOf[s.Face] == s.Team) return 15; return At(s.Face, s.P) == s.Team ? Flood(s.Face, lq - s.Face * SS) : 0; }
    int lq;
    public int At(int f, double[] p) { var (u, v) = W.Uv(f, p); int q = lq = f * SS + (int)M.Round((v + 0.5) * (S - 1)) * S + (int)M.Round((u + 0.5) * (S - 1)); return Amt[q] >= 128 ? Own[q] : -1; }
    public bool Hugs(int f, double[] p, int t, double r) // eigene Farbe höchstens r entfernt?
    {
        var (u, v) = W.Uv(f, p); Span<double> o = stackalloc double[6]; W.Surf(f, u, v, o); var sp = W.Sp;
        for (int i = Near4(f, r, o[0], o[1], o[2]) - 1; i >= 0; i--) for (int q = bf[i] * SS, e = q + SS; q < e; q++) if (Amt[q] >= 128 && Own[q] == t && M.Hypot(sp[q * 3] - o[0], sp[q * 3 + 1] - o[1], sp[q * 3 + 2] - o[2]) < r) return true;
        return false;
    }
    public bool Open(int team, int f) { if (f < 0) return false; int b = W.BaseOf[f]; return W.Walk[f] && !Wet(f) && (b < 0 || b == team); }
    public bool OnOwn(Snail s) => W.BaseOf[s.Face] == s.Team || At(s.Face, s.P) == s.Team;

    // ---------- Kriechen: läuft über jede Kante weiter, auch an Wand und Decke ----------
    void Move(Snail s, double dist)
    {
        var h = s.H; var p = s.P; var C = W.C;
        for (int it = 0; it < 6 && dist > 1e-5; it++)
        {
            int f = s.Face; var T = TANG[W.Dir[f]]; double best = dist; int bk = -1;
            for (int k = 0; k < 4; k++)
            {
                var d = DIRS[T[k]]; double vk = h[0] * d[0] + h[1] * d[1] + h[2] * d[2]; if (vk < 1e-6) continue;
                double q = (p[0] - C[f * 3]) * d[0] + (p[1] - C[f * 3 + 1]) * d[1] + (p[2] - C[f * 3 + 2]) * d[2], m = Math.Max(0, (0.5 - q) / vk); if (m < best) { best = m; bk = k; }
            }
            for (int i = 0; i < 3; i++) p[i] += h[i] * best; dist -= best;
            if (bk < 0) break;
            int g = W.Nb[f * 4 + bk]; var t = DIRS[T[bk]]; var n = DIRS[W.Dir[f]]; double v = h[0] * t[0] + h[1] * t[1] + h[2] * t[2];
            if (!Open(s.Team, g))
            {
                for (int i = 0; i < 3; i++) { p[i] -= t[i] * 0.002; h[i] -= v * t[i]; } // am Rand entlanggleiten
                double l = M.Hypot(h[0], h[1], h[2]); if (l < 0.25) { for (int i = 0; i < 3; i++) h[i] = h[i] / (l == 0 ? 1 : l); if (l < 1e-6) for (int i = 0; i < 3; i++) h[i] = t[i]; break; }
                for (int i = 0; i < 3; i++) h[i] /= l; dist *= l; continue;
            }
            int kind = W.Kind[f * 4 + bk];
            for (int i = 0; i < 3; i++) { double to = kind == 0 ? t[i] : kind == 1 ? n[i] : -n[i]; h[i] += v * (to - t[i]); p[i] += to * 0.001; }
            s.Face = g;
        }
        // auf der Fläche halten
        var nn = DIRS[W.Dir[s.Face]]; double e = 0; for (int i = 0; i < 3; i++) e += (p[i] - C[s.Face * 3 + i]) * nn[i]; for (int i = 0; i < 3; i++) p[i] -= e * nn[i];
    }
    Snail Ghost(Snail s, double[] h) { var g = ghost; g.Team = s.Team; g.Face = s.Face; for (int i = 0; i < 3; i++) { g.P[i] = s.P[i]; g.H[i] = h[i]; } return g; }
    // Darf die Schnecke ein Stück in Richtung h? Fremde Farbe sperrt, ohne Farbe geht es nur auf der eigenen Spur.
    string Test(Snail s, double[] h, double d)
    {
        s.Cutting = false; var g = Ghost(s, h);
        Move(g, d + 0.02); int o = W.BaseOf[g.Face] == s.Team ? s.Team : At(g.Face, g.P); if (Heat) return o == s.Team ? "" : "dry"; if (s.Tank < (s.Track ? 0.35 : 0.06) && o < 0) return "empty"; // Track: vorausberechnete Schnecke, daher etwas Reserve
        if (o >= 0 && o != s.Team) { s.WallLev = Lev[lq]; return Pass(s) ? "" : "foreign"; }
        Move(g, 0.12); o = W.BaseOf[g.Face] == s.Team ? s.Team : At(g.Face, g.P);
        if (o >= 0 && o != s.Team) { s.WallLev = Lev[lq]; return Pass(s) ? "" : "foreign"; }
        return "";
    }
    static bool Pass(Snail s) => s.Cutting = s.Tank > (s.Track ? 0.6 : 0.3); // übermalen kostet viel und bremst
    bool Ahead(Snail s) // Liegt die eigene Spur schon vor der Schnecke? Dann kriecht sie gratis und malt nicht nach
    {
        if (!OnOwn(s)) return false; var g = Ghost(s, s.H); Move(g, BR * s.R.Wid * 1.1 + 0.06); return OnOwn(g);
    }
    static readonly double[] TURNS = { 0, 0.5, -0.5, 0.95, -0.95, 1.3, -1.3 };
    readonly double[] hq = new double[3];
    string Go(Snail s, double dist)
    {
        var n = DIRS[W.Dir[s.Face]]; var h = s.H; double c0 = n[1] * h[2] - n[2] * h[1], c1 = n[2] * h[0] - n[0] * h[2], c2 = n[0] * h[1] - n[1] * h[0]; string why = "";
        foreach (double a in TURNS) // sonst an der Farbkante entlanggleiten
        {
            double cs = Math.Cos(a), sn = Math.Sin(a); if (a == 0) { hq[0] = h[0]; hq[1] = h[1]; hq[2] = h[2]; } else { hq[0] = h[0] * cs + c0 * sn; hq[1] = h[1] * cs + c1 * sn; hq[2] = h[2] * cs + c2 * sn; }
            string w = Test(s, hq, dist); if (a == 0) why = w; if (w != "") continue;
            h[0] = hq[0]; h[1] = hq[1]; h[2] = hq[2]; Move(s, dist * cs); s.Skip = !s.Thick && !s.Cutting && Ahead(s); double used = Brush(s); if (s.Track) s.OnTrack(dist * cs, used); return Math.Abs(a) > 1 ? why : "";
        }
        return why;
    }

    // ---------- Schritt ----------
    public void Mark() { foreach (var s in Snails) { s.LastFace = s.Face; for (int i = 0; i < 3; i++) s.LastP[i] = s.P[i]; } }
    public virtual void Step(double dt)
    {
        if (Over) return;
        T += dt; if (Phase.Id != "final") Left -= dt; // das Finale hat keine Uhr
        if (Phase.Kind == "rain") Rain();
        Tide(); Bombs(dt);
        if (!Warned && Left < (Alarm != null ? Data.Warn : 10) && Pi + 1 < PH.Length && Phase.Kind != "rain") { Warned = true; Emit(new Ev { Type = "soon", Phase = PH[Pi + 1] }); }
        if (Left <= 0 || (Phase.Id == "final" && W.Goals[0].Owner >= 0)) { NextPhase(); if (Over) return; }
        ConnT -= dt; if (ConnT <= 0) { ConnT = 0.4; Connect(); }
        foreach (var s in Snails) { StepSnail(s, dt); if (Phase.Id == "final" && W.Goals[0].Owner >= 0) break; }
        Animate(dt);
    }
    public void Connect()
    {
        var q = connQ;
        for (int t = 0; t < NT; t++)
        {
            var c = Conn[t]; var E = ConnE[t]; int n = 0; Array.Clear(c); Array.Clear(E); void Add(int f, int k) { int e = f * 4 + k; if (!E[e]) { E[e] = true; c[f] = true; q[n++] = e; } }
            foreach (int f in W.Bases[t].Faces) for (int k = 0; k < 4; k++) Add(f, k);
            for (int i = 0; i < n; i++) { int e = q[i], f = e >> 2, k = e & 3, g = W.Nb[e], m = Thru[f * NT + t] >> (k * 4) & 15; for (int j = 0; j < 4; j++) if ((m >> j & 1) != 0) Add(f, j); if (g >= 0 && W.Walk[g] && (Link[e] >> t & 1) != 0) Add(g, W.Rev[e]); }
        }
        foreach (var s in Snails) { int m = Patch(s); s.Lk = W.BaseOf[s.Face] == s.Team; for (int k = 0; k < 4 && !s.Lk; k++) s.Lk = (m >> k & 1) != 0 && ConnE[s.Team][s.Face * 4 + k]; }
    }
    static double Dist(Snail a, Snail b) => M.Hypot(a.P[0] - b.P[0], a.P[1] - b.P[1], a.P[2] - b.P[2]);
    public static bool Near(Snail a, Snail b, double r) => Dist(a, b) < r;
    protected void StepSnail(Snail s, double dt)
    {
        s.Giving = 0; s.Slow = Math.Max(0, s.Slow - dt); s.Blocked = Math.Max(0, s.Blocked - dt);
        if (W.BaseOf[s.Face] == s.Team && s.Tank < s.Cap) { s.Tank = Math.Min(s.Cap, s.Tank + s.Cap * 0.75 * dt); if (s.Tank >= s.Cap) Emit(new Ev { Type = "full", S = s }); }
        if (s.Distress) { s.DistressT += dt; if (W.BaseOf[s.Face] == s.Team || (s.Tank >= 6 && s.DistressT > 1) || (s.Human && s.Lk)) s.Distress = false; }
        if (!s.Human) Think(s, dt);
        if (!s.Gull && Level > 1 && s.P[1] < Level - 0.1 && W.Low[s.Face] != 0) Sweep(s);
        if (s.Port > 0) // Rückteleport: immer langsamer als zu Fuß
        {
            if (!s.Gull && (s.Wish != null || (s.Drive != null && s.Q.Count > 0))) { s.Port = 0; Emit(new Ev { Type = "portStop", S = s }); }
            else
            {
                s.Port -= dt; s.Moving = false;
                if (s.Port <= 0)
                {
                    var b = W.Bases[s.Team]; int f = b.Spawn[Rand.Below(b.Spawn.Length)]; s.Face = f; for (int i = 0; i < 3; i++) s.P[i] = W.C[f * 3 + i]; s.H[0] = 1; s.H[1] = s.H[2] = 0; s.Port = 0; if (s.Gull) s.Tank = 0; else StPort++;
                    s.Gull = false; s.Path = null; s.Mode = "idle"; s.Distress = false; Emit(new Ev { Type = "ported", S = s });
                }
                return;
            }
        }
        s.Moving = false;
        if (s.Drive != null) s.Drive(dt); else Crawl(s, dt);
        if (s.Act) ActOn(s, dt);
    }
    static readonly double[] BRAKE = { 1, 0.6, 0.45, 0.32 };
    public void Crawl(Snail s, double dt)
    {
        if (s.Wish == null || M.Hypot(s.Wish[0], s.Wish[1], s.Wish[2]) <= 0.01) return;
        var n = DIRS[W.Dir[s.Face]]; double d = s.Wish[0] * n[0] + s.Wish[1] * n[1] + s.Wish[2] * n[2], x = s.Wish[0] - d * n[0], y = s.Wish[1] - d * n[1], z = s.Wish[2] - d * n[2], m = M.Hypot(x, y, z);
        if (m <= 0.01) return;
        s.H[0] = x / m; s.H[1] = y / m; s.H[2] = z / m;
        bool mine = OnOwn(s); double v = R.Speed * s.Spd * (mine ? 1.25 : 1) * (s.Slow > 0 ? BRAKE[s.WallLev == 0 ? 1 : s.WallLev] : 1);
        if (!s.Human && !HasHuman(s.Team)) v *= R.EnemySpeed;
        s.Why = ""; double way = v * dt; while (way > 1e-4 && s.Why == "") { double e = Math.Min(way, 0.12); s.Why = Go(s, e); way -= e; }
        if (s.Why != "") { if (s.Blocked <= 0) Emit(new Ev { Type = s.Why == "empty" ? "empty" : "wall", S = s }); s.Blocked = 0.5; s.BWhy = s.Why; }
        if (s.Human || Rand.Next() < 0.2) Emit(new Ev { Type = "paint", S = s, Over = s.Slow > 0, Thick = s.Thick, Mine = mine });
        s.Moving = true;
    }
    int PadHere(Snail s) { int i = W.PadOf[s.Face]; return i >= 0 && Accepts(W.Goals[i], s.Team) > 0 ? i : -1; }
    // Farbe abgeben: an ein Ziel oder an eine Mitspielerin
    protected virtual void ActOn(Snail s, double dt)
    {
        if (s.Tank <= 0) return; Snail m = null;
        foreach (var o in Snails) if (o != s && o.Team == s.Team && o.Tank < o.Cap - 1 && Near(s, o, 2.2) && (o.Distress || PadHere(s) < 0) && (m == null || (o.Distress && !m.Distress))) m = o;
        if (m != null)
        {
            double q = Math.Min(Math.Min(s.Tank, 22 * dt), m.Cap - m.Tank); s.Tank -= q; m.Tank += q; s.Giving = 2;
            if (m.Distress && m.Tank >= 6) { m.Distress = false; StRescue++; AddScore(s.Team, 5, "Rettung", (double[])m.P.Clone()); Emit(new Ev { Type = "rescued", S = s, M = m }); }
            return;
        }
        int gi = W.PadOf[s.Face]; if (gi < 0) return;
        var g = W.Goals[gi]; double room = Accepts(g, s.Team); if (room <= 0) return; int t = s.Team;
        if (Heat) { double q = Math.Min(s.Tank, 18 * dt); s.Tank -= q; s.Giving = 1; Hot[t] += q; double per = 10 * R.Need; if (Hot[t] >= per) { Hot[t] -= per; AddScore(t, 4, "Lieferung", Pos(g)); } return; }
        double v = Math.Min(Math.Min(s.Tank, 18 * dt), room); s.Tank -= v; g.Amt[t] += v; s.Giving = 1;
        double need = Need(g); bool full = g.Amt[t] >= need - 0.01; string id = Phase.Id; var done = new Ev { Type = "done", G = g };
        if (g.Type == "bomb") { if (Accepts(g, t) < 0.01) { StBomb++; StartBurst(g.At(g.X, g.Y, g.Z), t, Data.BombR, 2, true); SetBomb(g, -1); } }
        else if (g.Perm && full) { g.Owner = t; g.Empty(); AddScore(t, g.Team >= 0 ? (g.Far ? 45 : 30) + 10 * g.Stage : g.Type == "shell" ? 40 : g.Type == "spring" ? 60 : 25, g.Name, Pos(g)); g.Stage++; StartBurst(g, t, g.Type == "spring" ? 7 : 4, 2); Emit(done); }
        else if (id == "final" && full) { g.Owner = t; Emit(done); }
        else if (g.Type == "boat" && full) { g.Owner = t; g.Done = true; AddScore(t, 45, "Boot", Pos(g)); StartBurst(g, t, 3, 2); Emit(done); if (AllDone("boat")) Left = Math.Min(Left, Data.Warn); }
        else if (id == "mix" && g.Type == "amph" && !g.Done && g.Pair.All(k => g.Amt[k] >= need - 0.01)) { g.Done = true; foreach (int k in g.Pair) AddScore(k, 40, g.Name, Pos(g)); Emit(done); if (AllDone("amph")) Left = Math.Min(Left, 4); }
        else if (id == "light" && g.Type == "light" && !g.Done && g.Amt.All(a => a >= need - 0.01)) { g.Done = true; Emit(done); Left = Math.Min(Left, 3); }
    }
    bool AllDone(string type) => W.Goals.All(o => o.Type != type || o.Done);
    public virtual void CallHelp(Snail s) { if (!s.Distress && !s.Gull && W.BaseOf[s.Face] != s.Team) { s.Distress = true; s.DistressT = 0; StStuck++; Emit(new Ev { Type = "distress", S = s }); } }
    public double PortTime(Snail s) => 6 + 1.6 * Math.Max(0, (int)W.Dist[s.Team][s.Face]) / (R.Speed * s.Spd);
    public virtual void StartPort(Snail s) { if (s.Port > 0 || W.BaseOf[s.Face] == s.Team) return; s.Port = s.PortDur = PortTime(s); s.Wish = null; Emit(new Ev { Type = "port", S = s }); }
}
