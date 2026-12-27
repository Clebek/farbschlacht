// Farbschlacht: gemeinsamer Spielstand für mehrere Rechner. Entspricht ../net.js und spricht dieselbe Sprache:
// Browser und Godot können im selben Raum spielen. Änderungen am Protokoll immer in beiden Fassungen machen.
//
// Ein Mitspieler leitet die Partie ("host") und rechnet alle Regeln. Die anderen steuern ihre eigene Schnecke
// sofort selbst, schicken die gekrochenen Punkte und bekommen Positionen, Punktestand und geänderte Farbfelder zurück.
// Weil jeder die ganze Stadt kennt, kann jederzeit ein anderer die Leitung übernehmen.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using Farbschlacht.Sim;

namespace Farbschlacht.Net;

public sealed class Peer // letzter Stand eines anderen, Empfangszeit in ms, Zähler
{
    public JsonObject Data; public double At; public long Rx;
    public List<JsonObject> Q = new(); // alle seit dem letzten Abholen eingetroffenen Pakete der Leitung: Nach einer Stockung kommen sie gebündelt
    public Peer(Peer old, JsonObject data, double at, long rx) { Data = data; At = at; Rx = rx; if (old != null) Q = old.Q; if (data["h"] is JsonObject h) { Q.Add(h); if (Q.Count > 40) Q.RemoveAt(0); } }
}
public interface ILink
{
    string Id { get; }
    Dictionary<string, Peer> Peers { get; }
    void Set(JsonObject data); // eigenen Stand an alle schicken; einzelne Sendungen dürfen verloren gehen
}
public sealed class Solo : ILink { public string Id => "ich"; public Dictionary<string, Peer> Peers { get; } = new(); public void Set(JsonObject data) { } }
public sealed class Me { public string Name = "", Role = "all", Map = "insel"; public int Team = 3; }
public sealed record Player(string Id, bool Me, string Name, int Team, int Role, bool Away, bool Playing);

/// <summary>Nachsichtiges Lesen: Was andere schicken, kann fehlen oder Unsinn sein.</summary>
static class J
{
    public static double Num(JsonNode n, double a, double b, double d) => n is JsonValue v && v.TryGetValue(out double x) && double.IsFinite(x) ? M.Clamp(x, a, b) : d;
    public static double D(JsonNode n, double d = 0) => Num(n, -1e15, 1e15, d);
    public static int I(JsonNode n, int d = 0) => (int)Num(n, -2e9, 2e9, d);
    public static string S(JsonNode n) => n is JsonValue v && v.TryGetValue(out string s) ? s : null;
    public static bool B(JsonNode n) => D(n) != 0;
    public static bool IsNum(JsonNode n) => n is JsonValue v && v.TryGetValue(out double _);
    public static JsonNode At(JsonArray a, int i) => a != null && i >= 0 && i < a.Count ? a[i] : null;
    public static JsonArray A(JsonNode n) => n as JsonArray;
}

public sealed partial class Match
{
    const double SEND = 0.05, STEP = 0.22, LOST = 2.5; const int CHUNK = 1500, HASHES = 12, NT = World.NT;
    static readonly string[] MODES = { "idle", "go", "home", "rescue", "stuck", "port", "cut", "wait", "flee" };
    static readonly Phase[] PHASES = Data.Phases;
    public static double R2(double v) => M.Round(v * 100) / 100;

    public readonly ILink Link; public readonly Me Me; readonly Func<double> now; public Game Game; public string Role; public bool Visible = true; public Rules Rules;
    public Snail Snail; public double Acc, Rtt, LastPk, SendT; public (string id, JsonObject h)? Moved; public int G; public int Warps, Repairs;
    public Action<Snail, bool> OnSeat = (_, _) => { }; public bool Watch;
    double maxE, e, t0, warnedAt = -1e9; int run; readonly Dictionary<string, (double k, double g, double at)> seen = new(); (JsonObject h, double until)? farewell;

    public Match(ILink link, Me me, Func<double> clock) { Link = link; Me = me; now = clock; }
    public string Id => Link.Id;
    public static string CleanName(string n) { n = new string((n ?? "").Where(c => char.IsLetter(c) || char.IsDigit(c) || c is ' ' or '_' or '.' or '-').ToArray()).Trim(); return n.Length > 14 ? n[..14] : n; }
    static Rules CleanRules(JsonNode r) => new()
    {
        TeamSize = (int)M.Round(J.Num(r?["teamSize"], 2, 4, 3)), Tank = J.Num(r?["tank"], 20, 200, 40), Speed = J.Num(r?["speed"], 3, 8, 5), EnemySpeed = J.Num(r?["enemySpeed"], 0.5, 1.3, 0.95), Time = J.Num(r?["time"], 0.1, 2, 1), Need = J.Num(r?["need"], 0.5, 10, 1),
        Map = MapInfo.Get(J.S(r?["map"])).Id, Over = Enumerable.Range(0, 4).Select(i => i > 0 ? J.Num(J.At(J.A(r?["over"]), i), 1, 25, i * 3) : 0).ToArray(),
    };
    static JsonObject RulesJson(Rules r) => new() { ["teamSize"] = r.TeamSize, ["tank"] = r.Tank, ["speed"] = r.Speed, ["enemySpeed"] = r.EnemySpeed, ["time"] = r.Time, ["need"] = r.Need, ["map"] = r.Map, ["over"] = Arr(r.Over) };
    static JsonArray Arr(IEnumerable<double> v) { var a = new JsonArray(); foreach (double x in v) a.Add(x); return a; }

    // ---------- Lobby ----------
    static (int team, int role) Wants(JsonNode d) { var w = J.A(d?["w"]); int t = J.I(J.At(w, 0), -1), r = Data.RoleIndex(J.S(J.At(w, 1))); return (t is >= 0 and < NT ? t : 0, r >= 0 ? r : 3); }
    public List<Player> Players() // alle im Raum, man selbst zuerst
    {
        string mine = CleanName(Me.Name); var o = new List<Player> { new(Id, true, mine != "" ? mine : "Du", Me.Team, Data.RoleIndex(Me.Role), !Visible, Game != null) };
        foreach (var (id, p) in Link.Peers) { var d = p.Data; if (d == null) continue; var (t, r) = Wants(d); string n = CleanName(J.S(d["n"])); o.Add(new(id, false, n != "" ? n : "Gast", t, r, !J.B(d["v"]) || now() - p.At > 3000, J.B(d["j"]))); }
        return o;
    }
    // Im Raum gilt für alle dieselbe Karte: die zuletzt gewählte (MapN zählt die Wahlen)
    public int MapN; public void PickMap(string id) { Me.Map = id; MapN++; }
    public bool AgreeMap() // übernimmt, was andere später gewählt haben; true, wenn sich etwas geändert hat
    {
        string old = Me.Map;
        foreach (var p in Link.Peers.Values) { var k = J.A(p.Data?["k"]); int i = MapInfo.Index(J.S(J.At(k, 0))); double n = J.D(J.At(k, 1), -1); if (i < 0 || n < 0 || n > 1e9 || n != Math.Floor(n)) continue; if (n > MapN || (n == MapN && i > MapInfo.Index(Me.Map))) { Me.Map = MapInfo.All[i].Id; MapN = (int)n; } }
        return Me.Map != old;
    }
    public (string id, JsonObject h)? Running() // laufende Partie im Raum, in die man einsteigen kann
    {
        (string id, JsonObject h)? best = null;
        foreach (var (id, p) in Link.Peers)
        {
            if (p.Data?["h"] is not JsonObject h || J.S(h["y"]) != null || !J.B(p.Data["v"]) || !J.IsNum(h["g"]) || !J.IsNum(h["e"]) || J.B(h["S"]?["o"])) continue;
            double k = J.D(h["k"]), g = J.D(h["g"]); if (!seen.TryGetValue(id, out var s) || s.k != k || s.g != g) seen[id] = s = (k, g, now()); if (now() - s.at > 3000) continue;
            double he = J.D(h["e"]), be = best is { } b ? J.D(b.h["e"]) : -1; if (best == null || he > be || (he == be && string.CompareOrdinal(id, best.Value.id) < 0)) best = (id, h);
        }
        return best;
    }

    // ---------- Partie beginnen, einsteigen, verlassen ----------
    void Create(Rules r, int runNo)
    {
        Rules = r; run = runNo; Game = new Game(7, run, -1, "all", r); foreach (var s in Game.Snails) { s.Peer = ""; s.W = s.Ack = 0; s.Bot = s.Name; }
        lastE = 0; fresh = true; host = null; pk = null; lastN = null; t0 = now(); mine.Clear(); sq = 0; seg = default; act[0] = act[1] = 0; warpW = -1; Snail = null; hostId = null; Role = null;
    }
    public Game Start(Rules r)
    {
        farewell = null; foreach (var p in Link.Peers.Values) if (p.Data?["h"] is JsonObject h) maxE = Math.Max(maxE, J.D(h["e"]));
        G = 1 + Random.Shared.Next(999999999); Create(r, (int)(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() % 1000000)); Lead(maxE + 1); Seats(); return Game;
    }
    public Game Join((string id, JsonObject h) r) { farewell = null; G = J.I(r.h["g"]); Create(CleanRules(r.h["R"]), (int)J.Num(r.h["r"], 0, 1e6, 0)); Game.Net = null; Follow(r.id, J.D(r.h["e"])); return Game; }
    public void Leave()
    {
        if (Role == "host" && !Game.Over && Heir() is { } y) { host.Y = y; farewell = (Packet(), now() + 3000); }
        Game = null; Role = null; Push(true);
    }
    string Heir() => Link.Peers.Where(p => p.Value.Data != null && J.B(p.Value.Data["v"]) && J.I(p.Value.Data["j"]) == G && now() - p.Value.At < 1500).Select(p => p.Key).OrderBy(k => k, StringComparer.Ordinal).FirstOrDefault();
    void Claim(Snail s) // eigene Schnecke festlegen
    {
        var old = Snail; if (old == s) return; if (old != null) { old.Track = false; old.OnTrack = null; } Snail = Game.Human = s; if (s != null) { s.Human = true; s.Drive = null; } if (old != null) OnSeat(old, false); if (s != null) OnSeat(s, false);
    }

    // ---------- Leitung ----------
    sealed class Host { public int K, N, Hb, Id; public string Y; public Dictionary<int, List<int>> Log = new(); public List<(int id, double t, JsonArray a)> Ev = new(); public Dictionary<string, long> Seen = new(); public FaceSet Fix; public Dictionary<int, double> FixAt = new(); public Dictionary<string, (int, int)> Film = new(); }
    Host host;
    void Lead(double epoch)
    {
        Role = "host"; e = maxE = epoch; host = new Host { K = pk != null ? J.I(pk["k"]) + 1000 : 1, N = (lastN ?? 0) + 1000, Id = lastE + 100, Fix = new FaceSet(Game.W.NF) };
        Game.Net = new FaceSet(Game.W.NF); if (Snail != null) { Snail.Track = false; Snail.OnTrack = null; } mine.Clear();
        foreach (var s in Game.Snails) { s.Inq = s.Ack; s.Q.Clear(); s.Credit = 0; if (s.Peer == Id) { s.Human = true; s.Drive = null; } else if (s.Peer != "") Remote(s); else Game.ToAI(s); }
    }
    void Remote(Snail s) { s.Human = true; s.Q.Clear(); s.Inq = s.Ack; s.Credit = 0; s.Path = null; s.Wish = null; s.Mode = "idle"; s.Drive = dt => Drive(s, dt); }
    static void Warp(Snail s) { s.W++; s.Q.Clear(); s.Inq = s.Ack; }
    double[] Point(int f, double u, double v) { var T = World.TANG[Game.W.Dir[f]]; var a = World.DIRS[T[0]]; var b = World.DIRS[T[2]]; var p = new double[3]; for (int i = 0; i < 3; i++) p[i] = Game.W.C[f * 3 + i] + a[i] * u + b[i] * v; return p; }
    void Drive(Snail s, double dt) // eingegangene Punkte einer Mitspielerin gleichmäßig abarbeiten
    {
        if (s.Gull) { s.Q.Clear(); s.Inq = s.Ack; s.Moving = false; return; }
        var G = Game; var W = G.W; s.Idle += dt; s.Credit = Math.Min(s.Credit + Math.Max(dt * 26, s.Q.Count * dt * 8), 6);
        while (s.Credit >= 1 && s.Q.Count > 0)
        {
            s.Credit--; var q = s.Q[0]; s.Q.RemoveAt(0); int f = q.F, t = s.Team; var p = Point(f, q.U, q.V); int o = W.BaseOf[f] == t ? t : G.At(f, p); bool far = M.Hypot(p[0] - s.P[0], p[1] - s.P[1], p[2] - s.P[2]) > 1.2; s.Port = 0;
            if (W.BaseOf[f] == t) s.Debt = 0; else if (o < 0 && s.Tank < 0.25 && s.Debt < 2) { s.Tank += 0.5; s.Debt += 0.5; } // kleiner Vorschuss, falls der andere Rechner minimal anders gezählt hat
            if (far || !G.Open(t, f) || (G.Heat && o != t) || (o >= 0 && o != t && s.Tank <= 0.05) || (o < 0 && s.Tank <= 0.001 && !G.Hugs(f, p, t, 0.3)))
            {
                s.Ack = q.Sq; foreach (int x in s.Q.Select(a => a.F).Prepend(f)) for (int n = G.Near4(x, 1, W.C[x * 3], W.C[x * 3 + 1], W.C[x * 3 + 2]) - 1; n >= 0; n--) G.Net.Add(G.Bf[n]); Warp(s); Warps++; break;
            }
            s.Face = f; p.CopyTo(s.P, 0); s.Thick = (q.Fl & 1) != 0; s.Cutting = (q.Fl & 2) != 0 && s.Tank > 0.05; s.Skip = (q.Fl & 4) != 0; G.Brush(s); s.Ack = q.Sq; s.Idle = 0;
        }
        if (s.Q.Count == 0) s.Credit = Math.Min(s.Credit, 1); s.Moving = s.Idle < 0.12;
    }
    void Seats()
    {
        var P = Link.Peers;
        foreach (var s in Game.Snails) if (s.Peer != "" && s.Peer != Id)
        {
            if (!P.TryGetValue(s.Peer, out var p) || p.Data == null || J.I(p.Data["j"]) != G) { Free(s); continue; }
            bool here = J.B(p.Data["v"]) && now() - p.At < 1500; if (here && !s.Human) { Remote(s); Warp(s); } else if (!here && s.Human) { s.Drive = null; Game.ToAI(s); }
        }
        if (!Watch) Seat(Id, Me.Team, Data.RoleIndex(Me.Role));
        foreach (var (id, p) in P) if (p.Data != null && J.I(p.Data["j"]) == G && J.B(p.Data["v"])) { var (t, r) = Wants(p.Data); Seat(id, t, r); }
    }
    void Seat(string id, int t, int role)
    {
        if (Game.Snails.Any(s => s.Peer == id)) return; var free = Game.Snails.Where(s => s.Peer == "").ToArray(); if (free.Length == 0) return;
        int team = Data.All.Where(k => k != t).OrderBy(k => Game.Snails.Count(s => s.Team == k && s.Peer != "")).Prepend(t).First(k => free.Any(s => s.Team == k)); var c = free.Where(s => s.Team == team).ToArray(); var x = c.FirstOrDefault(s => s.Role == role) ?? c[0];
        x.Peer = id; x.Distress = false; x.Port = 0; if (x.Role != role) Game.SetRole(x, role); if (id == Id) { Game.ToAI(x); Claim(x); } else { Remote(x); OnSeat(x, false); } Warp(x);
    }
    void Free(Snail s) { s.Peer = ""; s.Drive = null; Game.ToAI(s); s.W++; s.Name = s.Bot; OnSeat(s, false); }
    void Hear() // Eingaben der anderen
    {
        var H = host; int nF = Game.W.NF; var bad = new List<string>();
        foreach (var (id, p) in Link.Peers)
        {
            var d = p.Data; if (d == null || J.I(d["j"]) != G || (H.Seen.TryGetValue(id, out long rx) && rx == p.Rx)) continue; H.Seen[id] = p.Rx;
            if (d["m"] is JsonArray m) foreach (var n in m.Take(40)) if (H.Log.Remove(J.I(n, -1), out var l)) foreach (int f in l) H.Fix.Add(f);
            if (d["q"] is JsonArray q) foreach (var n in q.Take(60)) { int b = J.I(n, -1); if (b < 0 || b * Tiles.BLOCK >= nF || Game.T - H.FixAt.GetValueOrDefault(b, -9) < 1.2) continue; H.FixAt[b] = Game.T; Repairs++; for (int f = b * Tiles.BLOCK; f < Math.Min(nF, (b + 1) * Tiles.BLOCK); f++) H.Fix.Add(f); }
            if (d["f"] is JsonArray w) H.Film[id] = (J.I(J.At(w, 0)), J.I(J.At(w, 1))); // Anfrage nach dem Anfang des Zeitraffers
            var s = Game.Snails.FirstOrDefault(x => x.Peer == id); if (s == null || !s.Human || d["i"] is not JsonObject i) continue;
            if (i["a"] is JsonArray a) { double a0 = J.D(J.At(a, 0)), a1 = J.D(J.At(a, 1)); s.Acts ??= new[] { a0, a1 }; if (a0 > s.Acts[0]) Game.CallHelp(s); if (a1 > s.Acts[1] && !s.Gull) { if (s.Port > 0) s.Port = 0; else Game.StartPort(s); } s.Acts[0] = a0; s.Acts[1] = a1; }
            s.Act = (J.I(i["f"]) & 1) != 0; if (J.I(i["w"], -1) != s.W || i["p"] is not JsonArray pts || !J.IsNum(i["n"]) || J.I(i["n"]) < 0) continue;
            if (i["h"] is JsonArray h && h.Count == 3 && h.All(v => J.IsNum(v) && Math.Abs(J.D(v)) <= 100)) for (int j = 0; j < 3; j++) s.H[j] = J.D(h[j]) / 100;
            int cnt = pts.Count / 4, top = J.I(i["n"]);
            for (int j = 0; j < cnt; j++) { int no = top - cnt + 1 + j, f = J.I(pts[j * 4], -1); double u = J.D(pts[j * 4 + 1], 1e9), v = J.D(pts[j * 4 + 2], 1e9); if (no <= s.Inq || f < 0 || f >= nF || Math.Abs(u) > 500 || Math.Abs(v) > 500) continue; s.Inq = no; if (s.Q.Count < 200) s.Q.Add(new Step { Sq = no, F = f, U = u / 1000, V = v / 1000, Fl = J.I(pts[j * 4 + 3]) }); }
        }
    }
    int Si(Snail s) => Array.IndexOf(Game.Snails, s);
    void Collect() // wichtige Ereignisse für die anderen merken
    {
        foreach (var x in Game.Events)
        {
            if (x.Sent) continue; x.Sent = true; JsonArray d = null;
            switch (x.Type)
            {
                case "score": d = new JsonArray(x.Team, x.V, x.Why, x.At != null ? Arr(x.At.Select(R2)) : (JsonNode)0); break;
                case "done": d = new JsonArray(x.G.Id, x.G.Owner); break;
                case "phase": case "soon": d = new JsonArray(Array.IndexOf(PHASES, x.Phase)); break;
                case "result": d = new JsonArray(x.Ok ? 1 : 0, x.Text); break;
                case "distress": case "swept": d = new JsonArray(Si(x.S)); break;
                case "ported": d = new JsonArray(Si(x.S)); if (x.S.Peer != "" && x.S.Peer != Id) Warp(x.S); break;
                case "rescued": d = new JsonArray(Si(x.S), Si(x.M)); break;
                case "burst": d = new JsonArray(x.G.Id, x.Team, x.R, x.L, R2(x.G.X), R2(x.G.Y), R2(x.G.Z)); break;
                case "over": d = new JsonArray(); break;
            }
            if (d == null) continue; d.Insert(0, x.Type); d.Insert(0, R2(Game.T)); d.Insert(0, ++host.Id); host.Ev.Add((host.Id, Game.T, d));
        }
    }
    JsonObject Packet()
    {
        var G0 = Game; var H = host; int nB = (G0.W.NF + Tiles.BLOCK - 1) / Tiles.BLOCK; var hs = new JsonArray(H.Hb); while (H.Ev.Count > 0 && ((H.Ev[0].t < G0.T - 1.5 && !G0.Over) || H.Ev.Count > 14)) H.Ev.RemoveAt(0);
        for (int i = 0; i < HASHES; i++) { int b = (H.Hb + i) % nB; hs.Add(G0.T - G0.Chg[b] < 1.2 ? -1 : Tiles.Hash(G0, b)); } H.Hb = (H.Hb + HASHES) % nB;
        var (d, fs) = Tiles.Pack(G0, new[] { G0.Net, H.Fix }, CHUNK); var o = new JsonObject { ["g"] = G, ["e"] = e, ["k"] = ++H.K, ["r"] = run, ["R"] = RulesJson(Rules), ["t"] = R2(G0.T * 1000) / 1000, ["hs"] = hs }; if (H.Y != null) o["y"] = H.Y;
        if (fs.Count > 0) { H.Log[++H.N] = fs; H.Log.Remove(H.N - 200); o["d"] = d; } o["n"] = H.N;
        var ss = new JsonArray(); foreach (var s in G0.Snails)
        {
            var (u, v) = G0.W.Uv(s.Face, s.P); int fl = (s.Moving ? 1 : 0) | (s.Distress ? 2 : 0) | (s.Human ? 4 : 0) | (s.Thick ? 8 : 0) | s.Giving << 4 | (s.Lk ? 64 : 0) | (s.Slow > 0 ? 128 : 0) | (s.Gull ? 256 : 0);
            ss.Add(new JsonArray(s.Face, M.Round(u * 500), M.Round(v * 500), M.Round(s.H[0] * 50), M.Round(s.H[1] * 50), M.Round(s.H[2] * 50), M.Round(s.Tank * 10), fl, R2(s.Port), s.Role, Array.IndexOf(MODES, s.Mode), s.Mate != null ? Si(s.Mate) : -1, s.W, s.Ack, s.Peer));
        }
        var ga = new JsonArray(); foreach (var g in G0.W.Goals) { var a = Arr(g.Amt.Select(v => M.Round(v * 10))); a.Add(g.Owner); a.Add(g.Done ? 1 : 0); if (g.Type == "bomb") a.Add(g.Face); ga.Add(a); }
        o["S"] = new JsonObject { ["p"] = G0.Pi, ["l"] = R2(G0.Left), ["u"] = R2(G0.Dur), ["o"] = G0.Over ? 1 : 0, ["L"] = G0.LightOk ? 1 : 0, ["c"] = Arr(G0.Score.Select(x => (double)x)), ["x"] = G0.StCoop, ["y"] = G0.StRescue, ["z"] = M.Round(G0.StWashed), ["T"] = G0.Over ? Arr(G0.Total) : (JsonNode)0, ["s"] = ss, ["a"] = ga };
        var ev = new JsonArray(); foreach (var x in H.Ev) ev.Add(x.a.DeepClone()); o["E"] = ev;
        if (Film != null && H.Film.Count > 0) { var (id, (a, b)) = H.Film.First(); H.Film.Remove(id); o["f"] = Film.Serve(a, b, now()); } return o;
    }
    public Film Film;
}
