// Farbschlacht: der Teil des gemeinsamen Spielstands für alle, die gerade nicht leiten
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using Farbschlacht.Sim;

namespace Farbschlacht.Net;

public sealed partial class Match
{
    struct Mark { public int Sq, F, Fl; public double U, V, C, At; }
    struct Seg { public double D, C; public bool Cut, Paint; }
    sealed class Pack { public JsonObject H; public double T; public bool Used; }
    List<Mark> mine = new(); int sq, warpW = -1; Seg seg; readonly double[] act = new double[2];
    List<Pack> buf = new(); double? off, rt; double jit; int gotK = -1, lastE; int? lastN; bool fresh; JsonObject pk; string hostId; readonly Dictionary<int, double> want = new(); List<(int n, int left)> miss = new();
    public int Pending { get; private set; } public int Wanted => want.Count;

    void Follow(string id, double epoch)
    {
        bool same = hostId == id && Role == "client"; Role = "client"; hostId = id; e = epoch; maxE = Math.Max(maxE, epoch); if (same) return; if (host != null) { lastE = host.Id; host = null; }
        buf.Clear(); off = rt = null; jit = 0.03; LastPk = now(); gotK = -1; lastN = null; want.Clear(); miss.Clear(); Game.Net = null; foreach (var s in Game.Snails) { s.Drive = null; if (s != Snail) s.Wish = null; } warpW = -1;
    }
    (string id, double e, JsonObject h)? Pick() // wer leitet gerade? Höchste Nummer gewinnt, bei Gleichstand die kleinere Kennung
    {
        (string id, double e, JsonObject h)? b = Role == "host" ? (Id, e, null) : null;
        foreach (var (id, p) in Link.Peers)
        {
            if (p.Data?["h"] is not JsonObject h || !J.IsNum(h["e"]) || !J.IsNum(h["g"])) continue; double x = J.D(h["e"]); maxE = Math.Max(maxE, x); string y = J.S(h["y"]); if (y != null && y != id && Role == "host") continue;
            if (b is not { } c || x > c.e || (x == c.e && string.CompareOrdinal(id, c.id) < 0)) b = (id, x, h);
        }
        return b;
    }
    void Receive()
    {
        if (Pick() is not { } b || b.id == Id) return; var h = b.h;
        if (J.I(h["g"]) != G) { if ((Role == "host" || b.e > e) && !Game.Over && J.S(h["y"]) == null) Moved = (b.id, h); return; } // andere Partie hat gewonnen
        if (Role == "host" && Game.Over) return;
        if (Role != "client" || hostId != b.id) Follow(b.id, b.e);
        e = b.e; var q = Link.Peers[b.id].Q; foreach (var x in q) if (x != h && J.I(x["g"]) == G && J.D(x["e"]) == e) Intake(x); q.Clear(); Intake(h);
    }
    void Intake(JsonObject h) // ein Paket der Leitung einordnen
    {
        int k = J.I(h["k"]); if (k <= gotK) return; bool first = gotK < 0; gotK = k; pk = h; double ms = now(); LastPk = ms;
        try
        {
            double t = J.D(h["t"]), d = ms / 1000 - t; off ??= d; jit = Math.Max(jit * 0.998, Math.Min(0.35, d - off.Value)); // so viel Vorrat, dass die letzten Stockungen unsichtbar geblieben wären; sinkt über etwa 20 Sekunden wieder
            if (d < off) off = d; else off += (d - off) * 0.02;
            int n = J.I(h["n"]); if (lastN is { } ln) for (int i = Math.Max(ln + 1, n - 20); i < n; i++) miss.Add((i, 6));
            if (lastN == null || n >= lastN) { if (h["d"] != null && lastN != null && n == lastN) h["d"] = null; lastN = n; }
            buf.Add(new Pack { H = h, T = t }); if (buf.Count > 60) buf.RemoveAt(0); var E = J.A(h["E"]); if (first) lastE = lastE > 0 && !fresh ? lastE : E.Count > 0 ? J.I(E[^1][0]) : 0;
            fresh = false; int nB = (Game.W.NF + Tiles.BLOCK - 1) / Tiles.BLOCK; var hs = J.A(h["hs"]);
            for (int i = 1; i < hs.Count; i++) { int c = (J.I(hs[0]) + i - 1) % nB, v = J.I(hs[i]); if (c < 0 || v < 0 || Game.T - Game.Chg[c] < 0.8) continue; if (Tiles.Hash(Game, c) == v) want.Remove(c); else want[c] = ms; }
            if (h["f"] is JsonArray f && Film != null && f.Count == 4) Film.Receive(J.I(f[0]), J.I(f[1]), J.I(f[2]), J.S(f[3]));
            Own(h);
        }
        catch (Exception x) { Warn(x); }
    }
    void Warn(Exception x) { if (now() - warnedAt < 10000) return; warnedAt = now(); Console.Error.WriteLine("Paket verworfen: " + x.Message); }
    int Fc(JsonNode n) => (int)J.Num(n, 0, Game.W.NF - 1, 0);
    void Own(JsonObject h) // Bestätigungen für die eigene Schnecke sofort übernehmen
    {
        var all = J.A(h["S"]["s"]); int i = -1; for (int j = 0; j < all.Count && j < Game.Snails.Length; j++) if (J.S(all[j][14]) == Id) i = j; var s = i < 0 ? null : Game.Snails[i]; if (s != Snail) Claim(s); if (s == null) return; var a = J.A(all[i]);
        int role = J.I(a[9]); if (role >= 0 && role < 4 && s.Role != role) { Game.SetRole(s, role); OnSeat(s, false); }
        int fl = J.I(a[7]), ack = J.I(a[13]), w = J.I(a[12]); if ((fl & 4) == 0) return; // Computer steuert noch
        if (w != warpW) { bool jump = warpW >= 0; warpW = s.W = w; mine.Clear(); sq = ack; seg = default; s.Face = Fc(a[0]); Point(s.Face, J.D(a[1]) / 500, J.D(a[2]) / 500).CopyTo(s.P, 0); for (int j = 0; j < 3; j++) s.H[j] = J.D(a[3 + j]) / 50; if (jump) Warps++; }
        s.Track = true; s.OnTrack ??= (d, c) => { seg.D += d; seg.C += c; if (s.Cutting) seg.Cut = true; if (!s.Skip) seg.Paint = true; if (seg.D >= STEP) SetMark(s); };
        double open = seg.C; Pending = 0; double at = -1; foreach (var m in mine) if (m.Sq > ack) { open += m.C; Pending++; } else at = m.At; if (at >= 0) Rtt = (Rtt == 0 ? 60 : Rtt) * 0.9 + (now() - at) * 0.1; s.Ack = ack;
        s.Tank = M.Clamp(J.D(a[6]) / 10 - open, 0, s.Cap); s.Port = J.D(a[8]); s.Gull = (fl & 256) != 0; s.Distress = (fl & 2) != 0; s.Giving = fl >> 4 & 3; s.Lk = (fl & 64) != 0;
    }
    void SetMark(Snail s) { var (u, v) = Game.W.Uv(s.Face, s.P); mine.Add(new Mark { Sq = ++sq, F = s.Face, U = M.Round(u * 1000), V = M.Round(v * 1000), Fl = (s.Thick ? 1 : 0) | (seg.Cut ? 2 : 0) | (seg.Paint ? 0 : 4), C = seg.C, At = now() }); seg = default; }
    void Apply(JsonObject h) // ein Paket wird sichtbar
    {
        var G0 = Game; var S = h["S"]; int p = J.I(S["p"]); if (p != G0.Pi && p >= 0 && p < PHASES.Length) { G0.Pi = p; G0.Warned = false; G0.Dur = J.D(S["u"]); G0.Left = J.D(S["l"]); if (G0.Phase.Kind == "rain") G0.StartRain(G0.Phase); }
        G0.Dur = J.D(S["u"]); G0.LightOk = J.B(S["L"]); G0.StCoop = J.I(S["x"]); G0.StRescue = J.I(S["y"]); G0.StWashed = J.D(S["z"]); for (int t = 0; t < NT; t++) G0.Score[t] = J.I(S["c"][t]);
        var ga = J.A(S["a"]); for (int i = 0; i < ga.Count && i < G0.W.Goals.Count; i++) { var a = J.A(ga[i]); var g = G0.W.Goals[i]; if (g.Type == "bomb" && J.IsNum(J.At(a, NT + 2))) { int f = J.I(a[NT + 2]); if (f < G0.W.NF && (f < 0 || G0.W.Dir[f] == 2)) G0.SetBomb(g, f < 0 ? -1 : f); } for (int t = 0; t < NT; t++) g.Amt[t] = J.D(a[t]) / 10; g.Owner = (int)J.Num(a[NT], -1, NT - 1, -1); g.Done = J.B(a[NT + 1]); }
        var ss = J.A(S["s"]); var me = Snail == null ? null : J.A(J.At(ss, Si(Snail))); bool isMe = me != null && J.S(me[14]) == Id;
        if (J.S(h["d"]) is { } d) { Tiles.Read(G0, d); if (isMe && J.I(me[12]) == warpW) foreach (var m in mine) if (m.Sq > J.I(me[13])) Stamp(Snail, m); }
        if (isMe) { int ack = J.I(me[13]); mine.RemoveAll(m => m.Sq <= ack); }
        foreach (var n in J.A(h["E"]))
        {
            var x = J.A(n); int id = J.I(x[0]); if (id <= lastE) continue; lastE = id; string type = J.S(x[2]); JsonNode A(int i) => J.At(x, i + 3); int a = J.I(A(0), -1), b = J.I(A(1), -1); Snail Sn(int i) => i >= 0 && i < G0.Snails.Length ? G0.Snails[i] : null; Goal Go(int i) => i >= 0 && i < G0.W.Goals.Count ? G0.W.Goals[i] : null;
            if (type == "score" && a is >= 0 and < NT) G0.Emit(new Ev { Type = type, Team = a, V = J.D(A(1)), Why = J.S(A(2)) ?? "", At = A(3) is JsonArray at && at.Count == 3 ? at.Select(v => J.D(v)).ToArray() : null });
            if (type == "done" && Go(a) != null) G0.Emit(new Ev { Type = type, G = Go(a) }); if (type is "phase" or "soon" && a >= 0 && a < PHASES.Length) G0.Emit(new Ev { Type = type, Phase = PHASES[a] }); if (type == "result") G0.Emit(new Ev { Type = type, Ok = a > 0, Text = J.S(A(1)) ?? "" });
            if (type is "distress" or "ported" or "swept" && Sn(a) != null) G0.Emit(new Ev { Type = type, S = Sn(a) }); if (type == "rescued" && Sn(a) != null && Sn(b) != null) G0.Emit(new Ev { Type = type, S = Sn(a), M = Sn(b) });
            if (type == "burst" && Go(a) is { } g && b is >= 0 and < NT) { bool bomb = g.Type == "bomb"; G0.StartBurst(bomb ? g.At(J.Num(A(4), 0, 99, 0), J.Num(A(5), 0, 99, 0), J.Num(A(6), 0, 99, 0)) : g, b, J.Num(A(2), 0, 12, 3), (int)J.Num(A(3), 1, 3, 2), bomb); }
        }
        for (int i = 0; i < ss.Count && i < G0.Snails.Length; i++)
        {
            var a = J.A(ss[i]); var s = G0.Snails[i]; s.Peer = J.S(a[14]) ?? ""; s.W = J.I(a[12]); int mode = J.I(a[10]), mate = J.I(a[11], -1), role = J.I(a[9]), fl = J.I(a[7]); s.Mode = mode >= 0 && mode < MODES.Length ? MODES[mode] : "idle"; s.Mate = mate >= 0 && mate < G0.Snails.Length ? G0.Snails[mate] : null; if (s == Snail) continue;
            if (role is >= 0 and < 4 && s.Role != role) { G0.SetRole(s, role); OnSeat(s, false); }
            s.Ack = J.I(a[13]); s.Human = (fl & 4) != 0; s.Tank = J.D(a[6]) / 10; s.Distress = (fl & 2) != 0; s.Thick = (fl & 8) != 0; s.Giving = fl >> 4 & 3; s.Lk = (fl & 64) != 0; s.Slow = (fl & 128) != 0 ? 0.2 : 0; s.Port = J.D(a[8]); s.Gull = (fl & 256) != 0; s.Moving = (fl & 1) != 0;
        }
        if (J.B(S["o"]) && !G0.Over) { for (int t = 0; t < NT; t++) G0.Total[t] = S["T"] is JsonArray T ? J.D(J.At(T, t)) : M.Round(G0.Count[t]); G0.Over = true; }
    }
    void Stamp(Snail s, Mark m) => Game.Brush(new Snail { Team = s.Team, Role = s.Role, Face = m.F, P = Point(m.F, m.U / 1000, m.V / 1000), Tank = 1e6, Cutting = (m.Fl & 2) != 0, Thick = (m.Fl & 1) != 0, Skip = (m.Fl & 4) != 0 });
    void Show(Pack p) { if (p.Used) return; p.Used = true; try { Apply(p.H); } catch (Exception x) { Warn(x); } }
    void Play(double dt) // Bildzeitpunkt nachführen, zwischen zwei Paketen überblenden, eigene Schnecke direkt bewegen
    {
        var G0 = Game; var B = buf; var me = Snail; if (B.Count == 0 || off == null) return;
        double goal = now() / 1000 - off.Value - (0.075 + jit), last = B[^1].T, r; if (rt == null) r = Math.Min(goal, last); else { r = rt.Value; r += dt * (1 + M.Clamp((goal - r - dt) * 2, -0.15, 0.15)); if (goal - r > 1) r = goal; } rt = r = Math.Min(r, last);
        while (B.Count > 1 && B[1].T <= r) { Show(B[0]); B.RemoveAt(0); } if (B[0].T <= r || B.Count == 1) Show(B[0]);
        try
        {
            var a = B[0]; var b = B.Count > 1 ? B[1] : a; double k = b.T > a.T ? M.Clamp((r - a.T) / (b.T - a.T), 0, 1) : 0; G0.T = r; JsonNode sa = a.H["S"], sb = b.H["S"]; double la = J.D(sa["l"]); G0.Left = J.I(sb["p"]) == J.I(sa["p"]) ? la + (J.D(sb["l"]) - la) * k : la; JsonArray As = J.A(sa["s"]), Bs = J.A(sb["s"]);
            for (int i = 0; i < G0.Snails.Length; i++)
            {
                var s = G0.Snails[i]; if (s == me && warpW >= 0) continue; if (J.At(As, i) is not JsonArray A || J.At(Bs, i) is not JsonArray Z) continue; int fa = Fc(A[0]), fz = Fc(Z[0]); var p = Point(fa, J.D(A[1]) / 500, J.D(A[2]) / 500); var q = Point(fz, J.D(Z[1]) / 500, J.D(Z[2]) / 500);
                bool jump = M.Hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 2, near = k < 0.5 || jump; s.Face = near ? fa : fz; for (int j = 0; j < 3; j++) s.P[j] = jump ? p[j] : p[j] + (q[j] - p[j]) * k; double h0 = 0; for (int j = 0; j < 3; j++) { double x = J.D(A[3 + j]) / 50; x += (J.D(Z[3 + j]) / 50 - x) * k; s.H[j] = x; h0 += x * x; } if (h0 <= 0.01) for (int j = 0; j < 3; j++) s.H[j] = J.D(Z[3 + j]) / 50;
            }
        }
        catch (Exception x) { Warn(x); }
        if (G0.Over) return;
        if (G0.Phase.Kind == "rain") G0.Rain(); G0.Tide();
        if (me != null && me.Human && warpW >= 0)
        {
            me.Slow = Math.Max(0, me.Slow - dt); me.Blocked = Math.Max(0, me.Blocked - dt); me.Moving = false; if (mine.Count > 100) me.Wish = null; // Verbindung hängt: nicht zu weit vorauslaufen
            if (me.Gull) me.Wish = null; if (me.Wish != null && me.Port > 0) me.Port = 0; var was = me.Full; G0.Crawl(me, dt); if (!me.Moving && seg.D > 0.02) SetMark(me);
            me.Full = G0.W.BaseOf[me.Face] == me.Team && me.Tank >= me.Cap - 0.1; if (me.Full == true && was == false) G0.Emit(new Ev { Type = "full", S = me });
        }
        G0.ConnT -= dt; if (G0.ConnT <= 0) { G0.ConnT = 0.4; var lk = G0.Snails.Select(s => s.Lk).ToArray(); G0.Connect(); for (int i = 0; i < lk.Length; i++) if (G0.Snails[i] != me) G0.Snails[i].Lk = lk[i]; }
        G0.Animate(dt);
    }
    void WatchHost() // Leitung weg? Dann übernimmt der Nächste in der Reihe
    {
        if (Game.Over || !Visible || pk == null || gotK < 0) return; if (J.S(pk["y"]) == Id) { Take(); return; } double ms = now(); var c = new List<string> { Id };
        foreach (var (id, p) in Link.Peers) if (id != hostId && p.Data != null && J.B(p.Data["v"]) && J.I(p.Data["j"]) == G && ms - p.At < 1500) c.Add(id); c.Sort(StringComparer.Ordinal);
        if (ms - LastPk > ((Link.Peers.ContainsKey(hostId) ? LOST : 0.3) + c.IndexOf(Id) * 1.2) * 1000) Take();
    }
    void Take() { foreach (var p in buf.ToArray()) Show(p); buf.Clear(); Lead(maxE + 1); hostId = null; }

    // ---------- je Bild ----------
    public bool Step(double dt) // liefert false, wenn gerade keine Partie läuft
    {
        Moved = null;
        if (Game != null)
        {
            Receive(); if (Moved != null) return true;
            if (Role == "host") { Hear(); if (!Game.Over) { Seats(); Acc = Math.Min(Acc + dt, 0.1); while (Acc >= 1 / 60.0 && !Game.Over) { Acc -= 1 / 60.0; Game.Mark(); Game.Step(1 / 60.0); } Collect(); } }
            else { Play(dt); if (Role == "client") WatchHost(); }
            foreach (var s in Game.Snails) { string n = s.Peer == Id ? CleanName(Me.Name) : s.Peer != "" && Link.Peers.TryGetValue(s.Peer, out var p) && p.Data != null ? CleanName(J.S(p.Data["n"])) : ""; if (n == "") n = s.Peer != "" ? "Gast" : s.Bot; if (s.Name != n) { s.Name = n; OnSeat(s, true); } }
        }
        SendT -= dt; if (SendT <= 0) { SendT = Game != null ? Math.Max(SendT + SEND, 0) : 0.25; Push(); } return Game != null;
    }
    public void Help() { if (Snail == null) return; if (Role == "host") Game.CallHelp(Snail); else if (!Snail.Distress) act[0]++; }
    public void Port() { var s = Snail; if (s == null) return; if (Role != "host") act[1]++; else if (!s.Gull) { if (s.Port > 0) s.Port = 0; else Game.StartPort(s); } }
    public void Push(bool force = false)
    {
        if (Link is Solo) return; var d = new JsonObject { ["n"] = CleanName(Me.Name), ["w"] = new JsonArray(Me.Team, Me.Role), ["k"] = new JsonArray(Me.Map, MapN), ["v"] = Visible ? 1 : 0, ["j"] = Game != null ? G : 0 };
        if (Game != null && Role == "host" && (Visible || force)) d["h"] = Packet(); else if (farewell is { } fw) { if (now() < fw.until) d["h"] = fw.h.DeepClone(); else farewell = null; }
        if (Game != null && Role == "client")
        {
            var a = Arr(act); var s = Snail;
            if (s != null && warpW >= 0) { var P = mine.Where(m => m.Sq > s.Ack).Take(110).ToArray(); var p = new JsonArray(); foreach (var m in P) { p.Add(m.F); p.Add(m.U); p.Add(m.V); p.Add(m.Fl); } d["i"] = new JsonObject { ["w"] = warpW, ["n"] = P.Length > 0 ? P[^1].Sq : sq, ["p"] = p, ["h"] = Arr(s.H.Select(v => M.Round(v * 100))), ["f"] = s.Act ? 1 : 0, ["a"] = a }; }
            else d["i"] = new JsonObject { ["w"] = -1, ["a"] = a };
            if (miss.Count > 0) { d["m"] = Arr(miss.Take(40).Select(m => (double)m.n)); miss = miss.Select(m => (m.n, m.left - 1)).Where(m => m.Item2 > 0).ToList(); }
            if (want.Count < 6 && Film?.Want() is { } f) d["f"] = f; if (want.Count > 0) d["q"] = Arr(want.Keys.Take(60).Select(k => (double)k));
        }
        Link.Set(d);
    }
    public bool Synced => Role == "host" || (Snail != null && warpW >= 0 && want.Count < 25 && now() - t0 > 700);
}
