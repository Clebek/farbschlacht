// Farbschlacht: Einführungskampagne, kleine Kletterlevel für eine einzelne Schnecke. Entspricht ../../kampagne.js Schritt für Schritt,
// die Level selbst stehen für beide Fassungen in ../../level.js (dort ist auch beschrieben, was die Angaben bedeuten). Regeln immer in beiden ändern.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Farbschlacht.Sim;

public sealed class Level
{
    const string DN = "ewudsn";
    public string Id, Title, Role, Learn, Text, Star; public double Max, Tank = 1; public bool Heat;
    public List<(char k, int[] v)> Blocks = new(); public int[] Base, Start, Rain; public int Head; public double[] Flood;
    public List<(string type, int[] at, double need, string name)> Goals = new(); public List<(int[] at, double need, double r)> Bombs = new();
    public List<(int[] at, double v)> Pots = new(); public List<int[]> Pearls = new(); public List<Coat> Paint = new(); public List<(double[] v, string text)> Tips = new();
    /// <summary>Vorbemalte Fläche: Kasten (Way leer) oder Linie.</summary>
    public sealed record Coat(double[] V, string Dirs, int[] At, int Head, string Way, int Color, int Lev);

    static int Dir(JsonElement e) => DN.IndexOf(e.GetString()[0]);
    static int[] Spot(JsonElement e) => new[] { e[0].GetInt32() + World.MID, e[1].GetInt32(), e[2].GetInt32() + World.MID, Dir(e[3]) };
    static double[] Nums(JsonElement e, int from, int n) => Enumerable.Range(from, n).Select(i => e[i].GetDouble()).ToArray();
    static IEnumerable<JsonElement> Each(JsonElement e, string k) => e.TryGetProperty(k, out var v) ? v.EnumerateArray() : Enumerable.Empty<JsonElement>();
    Level(JsonElement e)
    {
        string S(string k) => e.GetProperty(k).GetString(); Id = S("id"); Title = S("title"); Role = S("role"); Learn = S("learn"); Text = S("text"); Star = e.GetProperty("star")[0].GetString(); Max = e.GetProperty("star")[1].GetDouble();
        Heat = e.TryGetProperty("heat", out _); if (e.TryGetProperty("tank", out var t)) Tank = t.GetDouble(); if (e.TryGetProperty("flood", out var fl)) Flood = Nums(fl, 0, 3); if (e.TryGetProperty("rain", out var ra)) Rain = new[] { ra[0].GetInt32(), ra[1].GetInt32() };
        Start = Spot(e.GetProperty("start")); Head = Dir(e.GetProperty("start")[4]); if (e.TryGetProperty("base", out var b)) Base = new[] { b[0].GetInt32() + World.MID, b[1].GetInt32(), b[2].GetInt32() + World.MID };
        foreach (var x in Each(e, "blocks")) Blocks.Add((x[0].GetString()[0], Enumerable.Range(1, 6).Select(i => x[i].GetInt32()).ToArray()));
        foreach (var x in Each(e, "goals")) { var a = x.GetProperty("at"); Goals.Add((x.GetProperty("type").GetString(), new[] { a[0].GetInt32() + World.MID, a[1].GetInt32(), a[2].GetInt32() + World.MID }, x.GetProperty("need").GetDouble(), x.GetProperty("name").GetString())); }
        foreach (var x in Each(e, "bombs")) Bombs.Add((Spot(x), x[4].GetDouble(), x[5].GetDouble())); foreach (var x in Each(e, "pots")) Pots.Add((Spot(x), x[4].GetDouble())); foreach (var x in Each(e, "pearls")) Pearls.Add(Spot(x));
        foreach (var x in Each(e, "paint")) Paint.Add(x[0].GetString() == "b" ? new Coat(Nums(x, 1, 6), x[7].GetString(), null, 0, null, x[8].GetInt32(), x[9].GetInt32()) : new Coat(null, null, new[] { x[1].GetInt32() + World.MID, x[2].GetInt32(), x[3].GetInt32() + World.MID, Dir(x[4]) }, Dir(x[5]), x[6].GetString(), x[7].GetInt32(), x[8].GetInt32()));
        foreach (var x in Each(e, "tips")) Tips.Add((Nums(x, 0, 4), x[4].GetString()));
    }
    static Level[] all;
    public static Level[] All
    {
        get
        {
            if (all != null) return all; using var r = new StreamReader(typeof(Level).Assembly.GetManifestResourceStream("level.js")); string s = r.ReadToEnd().Replace("\r", ""); int a = s.IndexOf("\n[\n") + 1, b = s.LastIndexOf("\n]\n") + 2;
            using var d = JsonDocument.Parse(s[a..b]); return all = d.RootElement.EnumerateArray().Select(e => new Level(e)).ToArray();
        }
    }
    public string Goal => Star == "ink" ? $"Höchstens {Max:0} Farbe vermalen" : $"In höchstens {Clock(Max)} Minuten schaffen";
    public static string Clock(double s) => $"{(int)(s / 60)}:{(int)(s % 60):00}";
}

public sealed partial class World
{
    public World(Level L, int team)
    {
        Map = new MapInfo("level-" + L.Id, L.Title, "", new[] { 1f, 1, 1 }, "", ""); Vox = new byte[N * N * H]; Rel = new sbyte[N * N * H]; Array.Fill(Rel, (sbyte)-1);
        foreach (var (k, v) in L.Blocks) for (int y = v[1]; y < v[1] + v[4]; y++) for (int z = v[2]; z < v[2] + v[5]; z++) for (int x = v[0]; x < v[0] + v[3]; x++)
        {
            int i = Id(x + MID, y, z + MID); if (k == '-') Vox[i] = 0; else if (Vox[i] == 0) { Vox[i] = (byte)(k == 'B' ? 2 : 1); if (k == 'B') Rel[i] = (sbyte)(y - v[1]); }
        }
        foreach (var g in L.Goals) Goals.Add(new Goal { Id = Goals.Count, Type = g.type, Name = g.name, X = g.at[0], Y = g.at[1], Z = g.at[2], Fix = g.need, R = g.type == "spring" ? 2 : 1, Team = g.type == "dome" ? team : -1 });
        foreach (var b in L.Bombs) Goals.Add(new Goal { Id = Goals.Count, Type = "bomb", Name = "Farbbombe", Spot = b.at, Fix = b.need, Reach = b.r });
        for (int t = 0; t < NT; t++) Bases.Add(L.Base != null && t == team ? new Base { Team = t, X = L.Base[0], Y = L.Base[1], Z = L.Base[2] } : new Base { Team = t, X = L.Start[0], Y = L.Start[1] + 1, Z = L.Start[2], Start = L.Start });
        BuildFaces(new Rng(7)); BuildPads(); BuildWays(); BuildRounding(); BuildWash();
        Array.Clear(Low); Lows = Array.Empty<int>(); if (L.Flood == null) return; var low = new List<int>(); for (int f = 0; f < NF; f++) if (C[f * 3 + 1] < L.Flood[2]) { Low[f] = 1; low.Add(f); } Lows = low.OrderBy(f => C[f * 3 + 1]).ToArray();
    }
}

public sealed class Find { public int Face; public double V; public bool Used; }

public sealed class Campaign : Game
{
    static readonly int[] SOFT = { 255, 255, 255, 205, 60 }; const double GIVE = 18;
    public readonly Level L; public double Time, Ink; public int Falls; public bool Won; public Find[] Pots, Pearls;
    Phase ph; double endT, wave, tipT; int tipAt = -1; (int face, double tank, double[] h) stop;

    public Campaign(Level l, int team, string role) : base(7, 0, team, l.Role != "" ? l.Role : role, new Rules { TeamSize = 1 }, new[] { new string[0], new string[0], new string[0], new string[0] }, new World(l, team), l)
    {
        L = l; var h = Human; int f = Spot(l.Start); wave = l.Flood != null ? -l.Flood[0] : 0; double scale = l.Role != "" ? 1 : h.Cap / 52;
        Pots = l.Pots.Select(p => new Find { Face = Spot(p.at), V = M.Round(p.v * scale) }).ToArray(); Pearls = l.Pearls.Select(p => new Find { Face = Spot(p) }).ToArray();
        foreach (var c in l.Paint) if (c.Way == null) Box(c); else Line(c); Relink();
        h.Tank = M.Round(h.Cap * l.Tank); var d = World.DIRS[l.Head]; Place(h, f, new double[] { d[0], d[1], d[2] }); Save(h);
        foreach (var g in W.Goals) if (g.Spot != null) SetBomb(g, Spot(g.Spot)); Events.Clear();
    }
    int Spot(int[] p) { int f = W.At(p[0], p[1], p[2], p[3]); if (f < 0) throw new InvalidOperationException($"{L.Id}: Feld liegt nicht frei"); return f; }

    // ---------- Vorbemalte Flächen ----------
    void Dab(int q, int f, int t, int l, int a) { if (l > 0) { if (a >= 128 || (Amt[q] < 128 && a > Amt[q])) Put(q, f, t, a, l); } else if (Amt[q] > 255 - a) Put(q, f, 255 - a != 0 ? Own[q] : -1, 255 - a, Lev[q]); }
    void Box(Level.Coat c)
    {
        var v = c.V; int MID = World.MID, SS = World.SS, t = (Human.Team + c.Color) % World.NT; double[] lo = { v[0] + MID, v[1], v[2] + MID }, hi = { v[3] + MID, v[4], v[5] + MID };
        for (int f = 0; f < W.NF; f++)
        {
            int d = W.Dir[f], n = d >> 1; if (W.BaseOf[f] >= 0 || (c.Dirs != "*" && !c.Dirs.Contains("ewudsn"[d]))) continue; double e = W.C[f * 3 + n]; if (e < lo[n] || e > hi[n]) continue;
            bool far = false; for (int i = 0; i < 3; i++) if (i != n && (W.C[f * 3 + i] + 0.7 < lo[i] || W.C[f * 3 + i] - 0.7 > hi[i])) far = true; if (far) continue;
            for (int q = f * SS; q < f * SS + SS; q++)
            {
                double m = 9; for (int i = 0; i < 3; i++) if (i != n) m = Math.Min(m, Math.Min(W.Sp[q * 3 + i] - lo[i], hi[i] - W.Sp[q * 3 + i]));
                m += (M.Noise3(W.Sp[q * 3] * 1.7, W.Sp[q * 3 + 1] * 1.7, W.Sp[q * 3 + 2] * 1.7) - 0.5) * 0.3; int a = (int)Math.Max(0, Math.Min(255, (m / 0.16 + 0.5) * 255)); if (a != 0) Dab(q, f, t, c.Lev, a);
            }
        }
    }
    void Line(Level.Coat c)
    {
        int t = (Human.Team + c.Color) % World.NT, S = World.S, SS = World.SS; var stack = new Stack<(int, int)>(); int f = Spot(c.At), e = Array.IndexOf(World.TANG[W.Dir[f]], c.Head);
        void Half(int f, int e) { if (W.BaseOf[f] >= 0) return; for (int i = 0; i <= 4; i++) for (int j = -4; j <= 4; j++) { int u = e < 2 ? 4 + (e == 1 ? -i : i) : 4 + j, v = e < 2 ? 4 + j : 4 + (e == 3 ? -i : i); Dab(f * SS + v * S + u, f, t, c.Lev, SOFT[Math.Abs(j)]); } }
        foreach (Match m in Regex.Matches(c.Way, @"([FLR[\]])(\d*)"))
        {
            char k = m.Value[0]; if (k == '[') stack.Push((f, e)); else if (k == ']') (f, e) = stack.Pop();
            else if (k != 'F')
            {
                int D = W.Dir[f]; var a = World.DIRS[World.TANG[D][e]]; var b = World.DIRS[D]; int s = k == 'R' ? 1 : -1; int[] r = { (a[1] * b[2] - a[2] * b[1]) * s, (a[2] * b[0] - a[0] * b[2]) * s, (a[0] * b[1] - a[1] * b[0]) * s };
                e = Array.FindIndex(World.TANG[D], q => World.DIRS[q].SequenceEqual(r)); Half(f, e); Half(f, e ^ 1);
            }
            else for (int i = m.Groups[2].Length > 0 ? int.Parse(m.Groups[2].Value) : 1; i > 0; i--) { int g = W.Nb[f * 4 + e]; if (g < 0) throw new InvalidOperationException($"{L.Id}: Linie endet im Wasser"); Half(f, e); int n = W.Rev[f * 4 + e]; Half(g, n); f = g; e = n ^ 1; }
        }
    }

    // ---------- Ablauf ----------
    static readonly Phase RAIN = new("rain", "rain", 0, "", "");
    public override Phase Phase => Over ? null : ph;
    public override double WarnTime => 10;
    public override Phase Alarm => !Over && !Won && ph != null && Lv.Rain != null && ph.Kind == "calm" ? RAIN : null;
    public override double Sea => Lv.Flood is { } F ? World.EBB + Math.Max(0, Math.Min(F[2] - World.EBB, wave * F[1])) : World.EBB;
    public override double TideIn => 999;
    public int Gems => Pearls.Count(p => p.Used);
    protected override void NextPhase()
    {
        bool wet = Lv.Rain != null && ph != null && ph.Kind == "calm"; Pi = 0; ph = new Phase("level", Lv.Heat ? "heat" : wet ? "rain" : "calm", 0, Lv.Title, Lv.Text);
        Left = Dur = Lv.Rain != null ? Lv.Rain[wet ? 1 : 0] : 1e9; Array.Clear(Hot); if (wet) StartRain(ph);
    }
    public override double Need(Goal g) => g.Fix;
    public override double Accepts(Goal g, int t) => Over || Won || t != Human.Team || (g.Type == "bomb" && g.Face < 0) ? 0 : Math.Max(0, g.Fix - g.Amt[t]);
    public override void SetBomb(Goal g, int f) // Bomben kleben hier auch an Wänden und Decken
    {
        if (g.Face == f) return; if (g.Face >= 0) { W.Walk[g.Face] = true; foreach (int p in g.Pad) W.PadOf[p] = -1; } g.Face = f; g.Pad = new(); if (f < 0) return;
        int d = W.Dir[f]; for (int p = 0; p < W.NF; p++) if (p != f && W.Dir[p] == d && W.Walk[p] && W.PadOf[p] < 0)
        {
            double Far(int i) => Math.Abs((double)W.C[p * 3 + i] - W.C[f * 3 + i]); if (Far(d >> 1) < 0.1 && Math.Max(Far(0), Math.Max(Far(1), Far(2))) <= 2.1) g.Pad.Add(p);
        }
        foreach (int p in g.Pad) W.PadOf[p] = (sbyte)g.Id; W.Walk[f] = false; g.Dir = d; g.X = W.C[f * 3]; g.Y = W.C[f * 3 + 1]; g.Z = W.C[f * 3 + 2];
    }
    public override double Brush(Snail s) { double c = base.Brush(s); Ink += c; return c; }
    protected override void ActOn(Snail s, double dt)
    {
        int gi = W.PadOf[s.Face]; if (gi < 0) return; var g = W.Goals[gi]; double room = Accepts(g, s.Team); if (room <= 0 || s.Tank <= 0) return;
        double v = Math.Min(Math.Min(s.Tank, GIVE * dt), room); s.Tank -= v; g.Amt[s.Team] += v; s.Giving = 1; if (g.Amt[s.Team] < g.Fix - 0.01) return;
        if (g.Type == "bomb") { StartBurst(g, s.Team, g.Reach, 2, true); SetBomb(g, -1); return; }
        g.Owner = s.Team; g.Done = true; Emit(new Ev { Type = "done", G = g }); if (W.Goals.All(o => o.Type == "bomb" || o.Done)) { Won = true; endT = 1.6; StartBurst(g, s.Team, 8, 2, true); Emit(new Ev { Type = "won" }); }
    }
    public void Place(Snail s, int f, double[] h)
    {
        var n = World.DIRS[W.Dir[f]]; s.Face = f; for (int i = 0; i < 3; i++) s.P[i] = W.C[f * 3 + i]; bool ok = h != null; for (int i = 0; ok && i < 3; i++) if (n[i] * h[i] != 0) ok = false;
        var t = World.DIRS[World.TANG[W.Dir[f]][0]]; for (int i = 0; i < 3; i++) s.H[i] = ok ? h[i] : t[i];
    }
    void Save(Snail s) => stop = (s.Face, s.Tank, (double[])s.H.Clone());
    /// <summary>Zurück zum letzten Farbtopf, bei Flut mit etwas Vorsprung.</summary>
    public void Back(bool flood)
    {
        var s = Human; if (Over || Won) return; Falls++; Emit(new Ev { Type = flood ? "swept" : "port", S = s });
        if (L.Flood is { } F) { double y = W.C[stop.face * 3 + 1] - 3.5 - World.EBB; wave = Math.Min(wave, y > 0 ? y / F[1] : -F[0]); Level = Sea; }
        s.Port = 0; s.Wish = null; s.Act = false; s.Slow = s.Blocked = 0; s.Tank = stop.tank; Place(s, stop.face, stop.h); Emit(new Ev { Type = "ported", S = s });
    }
    public override void StartPort(Snail s) { if (L.Base != null) base.StartPort(s); else Back(false); } // mit Basis wie im großen Spiel: Der Rückteleport dauert länger als der Weg
    public override void CallHelp(Snail s) { }
    protected override void Sweep(Snail s) => Back(true);
    bool Touch(Snail s, int f, double r) => M.Hypot(W.C[f * 3] - s.P[0], W.C[f * 3 + 1] - s.P[1], W.C[f * 3 + 2] - s.P[2]) < r;
    public override void Step(double dt)
    {
        if (Over) return; var s = Human; T += dt;
        if (Won) { if ((endT -= dt) <= 0) { Over = true; for (int t = 0; t < World.NT; t++) Total[t] = M.Round(Count[t]); Emit(new Ev { Type = "over" }); return; } s.Wish = null; s.Act = false; }
        else if (Time > 0 || s.Moving) { Time += dt; if (L.Flood != null) wave += dt; if (L.Rain != null) Left -= dt; }
        if (ph.Kind == "rain") Rain(); Tide(); if (Left <= 0) NextPhase();
        ConnT -= dt; if (ConnT <= 0) { ConnT = 0.4; Connect(); }
        StepSnail(s, dt);
        foreach (var p in Pearls) if (!p.Used && Touch(s, p.Face, 1.1)) { p.Used = true; Emit(new Ev { Type = "pearl", S = s, L = p.Face }); }
        foreach (var p in Pots) if (!p.Used && s.Tank < s.Cap - 0.5 && Touch(s, p.Face, 1.1)) { p.Used = true; s.Tank = Math.Min(s.Cap, s.Tank + p.V); Save(s); Emit(new Ev { Type = "pot", S = s, L = p.Face, V = p.V }); }
        Animate(dt); tipT -= dt; for (int i = 0; i < L.Tips.Count; i++) { var v = L.Tips[i].v; if (i != tipAt && M.Hypot(v[0] + World.MID - s.P[0], v[1] - s.P[1], v[2] + World.MID - s.P[2]) < v[3] && i > tipAt) { tipAt = i; tipT = 14; } }
    }

    // ---------- Texte ----------
    public string Tip => tipAt >= 0 && tipT > 0 ? L.Tips[tipAt].text : "";
    public string Hint() // Tasten stehen in eckigen Klammern
    {
        var h = Human; int gi = W.PadOf[h.Face]; var g = gi >= 0 ? W.Goals[gi] : null; bool home = W.BaseOf[h.Face] == h.Team; string refill = L.Base != null ? h.Lk ? "Auf deiner Spur kommst du gratis zurück zur Basis." : "[R] bringt dich langsam zurück zur Basis." : "[R] bringt dich zurück zum letzten Farbtopf.";
        if (Won) return ""; if (h.Port > 0) return $"Rückteleport: noch {Math.Ceiling(h.Port)} s. Bewegen bricht ab."; if (L.Flood != null && Level > 1 && h.P[1] < Level + 1.6) return "Das Wasser hat dich gleich! Nach oben!";
        if (g != null && Accepts(g, h.Team) > 0 && h.Blocked <= 0) return h.Tank > 0.5 ? g.Type == "bomb" ? "[Leertaste] halten: Farbbombe füllen und zünden" : $"[Leertaste] halten: {g.Name} füllen" : "Speicher leer. " + refill;
        if (h.Blocked > 0) return h.BWhy == "dry" ? "Zu trocken! Hier geht es nur auf deiner eigenen Spur weiter." : h.BWhy == "foreign" ? "Gesperrt! Zum Übermalen fehlt dir Farbe. " + refill : "Zu wenig Farbe für neue Wege. " + refill;
        if (h.Slow > 0) { int l = Math.Clamp(h.WallLev, 1, 3); return $"Du übermalst eine {new[] { "dünne", "mittlere", "dicke" }[l - 1]} fremde Spur. Das kostet {R.Over[l]}-mal so viel Farbe."; }
        if (h.Tank < 1 && !h.Lk && !home) return "Speicher leer. " + refill; return Tip;
    }
    public bool[] Stars => new[] { true, Gems == Pearls.Length, Best <= L.Max };
    public double Best => L.Star == "ink" ? Ink : Time;
}
