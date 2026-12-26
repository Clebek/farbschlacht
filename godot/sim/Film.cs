// Farbschlacht: Zeitraffer. Jeder Rechner zeichnet die Partie selbst auf; wer später kommt, bekommt den Anfang
// grob (ein Eintrag je Feld) in kleinen Häppchen von der Leitung nachgereicht. Entspricht ../film.js.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Farbschlacht.Sim;

public sealed class Film
{
    const int SS = World.SS, NT = World.NT, PIECE = 1400, VOID = 32767;
    public sealed class Shot { public double T; public int A, B, Pi; public int[] Own; public double[] C; }
    readonly Game g; readonly byte[] last, coarse; readonly List<int> q = new(); readonly List<byte> v = new(); readonly List<Shot> shots = new(); double? t0; double next;
    List<(double t, int f, int m)> log = new(); (List<(double t, int f, int m)> log, List<Shot> shots)? pre;
    sealed class Wanted { public int Id; public Dictionary<int, string> Parts = new(); } Wanted get;
    (int id, double at, string s)? snap;

    public Film(Game game, bool late = false) { g = game; int n = g.W.NF; g.Film = new FaceSet(n); last = new byte[n * SS]; coarse = new byte[n]; if (late) get = new Wanted(); }
    public void Tick(bool force = false)
    {
        if (t0 == null) { t0 = next = g.T; for (int f = 0; f < g.W.NF; f++) g.Film.Add(f); }
        if (g.T < next && !force) return; next = g.T + 1; int a = q.Count; double t = g.T; // ein Bild je Sekunde Spielzeit
        foreach (int f in g.Film.L)
        {
            for (int i = f * SS, e = i + SS; i < e; i++) { byte x = (byte)(g.Amt[i] >= 128 ? g.Own[i] + 1 << 2 | g.Lev[i] : 0); if (x != last[i]) { last[i] = x; q.Add(i); v.Add(x); } }
            int m = 0; for (int k = 0; k < NT; k++) if (g.Area[f * NT + k] > 0.3 && (m == 0 || g.Area[f * NT + k] > g.Area[f * NT + m - 1])) m = k + 1; if (m != coarse[f]) { coarse[f] = (byte)m; log.Add((t, f, m)); }
        }
        g.Film.Clear(); shots.Add(new Shot { T = t, A = a, B = q.Count, Pi = g.Over ? 99 : g.Pi, Own = g.W.Goals.Select(x => x.Owner).ToArray(), C = g.Count.Select(M.Round).ToArray() });
    }
    // ---------- Anfang nachreichen ----------
    string Pack() // grobe Aufzeichnung als Text
    {
        var L = pre is { } p ? p.log.Concat(log.Where(e => e.t > t0 + 0.01)) : log; var b = new List<byte>(); int s = 0; void Put(int x, int d) { b.Add((byte)(x >> 10)); b.Add((byte)(x >> 2)); b.Add((byte)((x & 3) << 6 | d)); }
        foreach (var (t, f, m) in L) { int d = Math.Max(0, (int)M.Round(t) - s); s += d; while (d > 63) { Put(VOID << 3, 63); d -= 63; } Put(f << 3 | m, d); }
        var marks = new JsonArray(); string k = ""; foreach (var o in (pre?.shots ?? new()).Concat(shots)) { string y = o.Pi + "|" + string.Join(",", o.Own); if (y == k) continue; k = y; marks.Add(new JsonArray((int)M.Round(o.T), o.Pi, new JsonArray(o.Own.Select(i => (JsonNode)i).ToArray()))); }
        return marks.ToJsonString() + "#" + Convert.ToBase64String(b.ToArray());
    }
    public JsonArray Serve(int id, int i, double now) // ein Häppchen für eine Anfrage
    {
        if (snap is not { } p || (id != p.id && now - p.at > 15000)) snap = p = (Random.Shared.Next(1, 1000000), now, Pack());
        int n = (p.s.Length + PIECE - 1) / PIECE, k = id == p.id && i >= 0 && i < n ? i : 0; return new JsonArray(p.id, k, n, p.s.Substring(k * PIECE, Math.Min(PIECE, p.s.Length - k * PIECE)));
    }
    public JsonArray Want() { if (get == null) return null; int i = 0; while (get.Parts.ContainsKey(i)) i++; return new JsonArray(get.Id, i); }
    public void Receive(int id, int k, int n, string s)
    {
        if (get == null || s == null || n <= 0 || n >= 1000 || k < 0 || k >= n) return; if (id != get.Id) { get.Id = id; get.Parts.Clear(); }
        get.Parts[k] = s; for (int i = 0; i < n; i++) if (!get.Parts.ContainsKey(i)) return; var b = new StringBuilder(); for (int i = 0; i < n; i++) b.Append(get.Parts[i]); get = null; try { Unpack(b.ToString()); } catch (Exception) { pre = null; }
    }
    void Unpack(string s)
    {
        int k = s.IndexOf('#'), n = g.W.NF, nG = g.W.Goals.Count, t = 0; var Ms = JsonNode.Parse(s[..k]).AsArray(); var b = Convert.FromBase64String(s[(k + 1)..]); var L = new List<(double t, int f, int m)>(); double end = t0 ?? double.PositiveInfinity;
        for (int i = 0; i + 2 < b.Length; i += 3) { t += b[i + 2] & 63; int x = b[i] << 10 | b[i + 1] << 2 | b[i + 2] >> 6, f = x >> 3; if (f < n && (x & 7) <= NT && t < end) L.Add((t, f, x & 7)); }
        var res = new List<Shot>(); var c = new double[NT]; var cur = new byte[n]; int a = 0, j = 0, pi = 0; var own = Enumerable.Repeat(-1, nG).ToArray();
        for (int u = 0; a < L.Count && u < 7200; u++)
        {
            int from = a; for (; a < L.Count && L[a].t <= u; a++) { var (_, f, m) = L[a]; if (cur[f] != 0) c[cur[f] - 1]--; cur[f] = (byte)m; if (m != 0) c[m - 1]++; }
            for (; j < Ms.Count && (double)Ms[j][0] <= u; j++) { var o = Ms[j][2].AsArray(); if (o.Count == nG) { pi = (int)Ms[j][1]; own = o.Select(x => Math.Clamp((int)x, -1, NT - 1)).ToArray(); } }
            res.Add(new Shot { T = u, A = from, B = a, Pi = pi, Own = own, C = (double[])c.Clone() });
        }
        pre = (L, res);
    }
    // ---------- Abspielen ----------
    public Player Play() => new(this);
    public sealed class Player
    {
        readonly Film F; readonly List<(Shot s, bool pre)> all = new(); int i; public readonly sbyte[] Own; public readonly byte[] Amt, Lev; public Shot Now; public int Length => all.Count;
        internal Player(Film f) { F = f; int n = f.g.W.NF * SS; Own = new sbyte[n]; Array.Fill(Own, (sbyte)-1); Amt = new byte[n]; Lev = new byte[n]; if (f.pre is { } p) all.AddRange(p.shots.Select(s => (s, true))); all.AddRange(f.shots.Select(s => (s, false))); }
        void Set(int q, int v) { Own[q] = (sbyte)(v != 0 ? (v >> 2) - 1 : -1); Amt[q] = (byte)(v != 0 ? 255 : 0); Lev[q] = (byte)(v & 3); }
        public Shot Seek(int to, Action<int> dirty) // spielt bis Bild to vor und meldet geänderte Felder
        {
            for (; i < Math.Min(to, all.Count); i++)
            {
                var (s, early) = all[i]; if (!early && i > 0 && all[i - 1].pre) { Array.Fill(Own, (sbyte)-1); Array.Clear(Amt); Array.Clear(Lev); for (int f = 0; f < F.g.W.NF; f++) dirty(f); }
                if (early) for (int k = s.A; k < s.B; k++) { var (_, f, m) = F.pre.Value.log[k]; for (int q = f * SS; q < f * SS + SS; q++) Set(q, m != 0 ? m << 2 | 2 : 0); dirty(f); }
                else for (int k = s.A; k < s.B; k++) { Set(F.q[k], F.v[k]); dirty(F.q[k] / SS); }
            }
            return Now = all.Count > 0 ? all[Math.Max(0, i - 1)].s : null;
        }
    }
}
