// Mehrspieler ohne Netz: Leitung und Gast in einem Programm, Pakete stauen sich zwischendurch und kommen dann gebündelt an, wie bei TCP.
using System; using System.Collections.Generic; using System.Linq; using System.Diagnostics; using System.Text.Json.Nodes; using Farbschlacht.Net; using Farbschlacht.Sim;
static class Stau
{
    sealed class Leitung : ILink
    {
        public string Id { get; init; } public Dictionary<string, Peer> Peers { get; } = new(); public Leitung Zu; public Func<double> Uhr; public Func<double, double> Ankunft; readonly Queue<(double at, string s)> rx = new(); double letzte; long sq; public int Max;
        public void Set(JsonObject d) { var s = new JsonObject { ["s"] = ++sq, ["d"] = d.DeepClone() }.ToJsonString(); Max = Math.Max(Max, s.Length); letzte = Math.Max(letzte, Ankunft(Uhr())); Zu.rx.Enqueue((letzte, s)); }
        public void Hole() { while (rx.Count > 0 && rx.Peek().at <= Uhr()) { var o = JsonNode.Parse(rx.Dequeue().s); Peers.TryGetValue(Zu.Id, out var p); Peers[Zu.Id] = new Peer(p, o["d"].AsObject(), Uhr(), (long)o["s"]); } }
    }
    /// <summary>nurLetztes: wie früher von gebündelten Paketen nur das letzte auswerten, zum Vergleich.</summary>
    public static void Lauf(double sekunden, bool nurLetztes)
    {
        double t = 0; var r = new Random(4); double stauAb = 3000, stauBis = 3000; double An(double x) { if (x > stauBis) { stauAb = x + 500 + r.NextDouble() * 1500; stauBis = stauAb + 120 + r.NextDouble() * 230; } return x >= stauAb && x <= stauBis ? stauBis : x + 35 + r.NextDouble() * 10; }
        var a = new Leitung { Id = "a", Uhr = () => t, Ankunft = An }; var b = new Leitung { Id = "b", Uhr = () => t, Ankunft = An, Zu = a }; a.Zu = b; var A = new Match(a, new Me { Name = "A", Team = 0 }, () => t); var B = new Match(b, new Me { Name = "B", Team = 2 }, () => t);
        A.Push(); B.Push(); A.Start(new Rules()); A.Film = new Film(A.Game); var zeit = new[] { new List<(double ms, double t, string was)>(), new List<(double ms, double t, string was)>() }; int haenger = 0, spruenge = 0; var steht = new double[32]; var alt = new Dictionary<int, double[]>(); var vor = new Dictionary<int, double[]>(); var weg = new double[32]; int gc0 = GC.CollectionCount(0), gc2 = GC.CollectionCount(2); long mem = GC.GetTotalAllocatedBytes();
        void Lenk(Match m, int f) { var s = m.Snail; if (s == null || m.Game.Over) return; double w = f / 90 * 2.1 + m.Id[0]; var T = World.TANG[m.Game.W.Dir[s.Face]]; s.Wish = Enumerable.Range(0, 3).Select(i => World.DIRS[T[0]][i] * Math.Cos(w) + World.DIRS[T[2]][i] * Math.Sin(w)).ToArray(); s.Act = f % 200 < 60; }
        for (int f = 0; t < sekunden * 1000 && !A.Game.Over; f++)
        {
            t += 1000 / 60.0; for (int i = 0; i < 2; i++)
            {
                var m = i == 0 ? A : B; var l = i == 0 ? a : b; long s0 = Stopwatch.GetTimestamp(); l.Hole(); if (nurLetztes) foreach (var p in l.Peers.Values) p.Q.Clear();
                if (m.Game == null) { if (m.Running() is { } x) { m.Join(x); m.Film = new Film(m.Game, true); } } else { Lenk(m, f); m.Film?.Tick(); } m.Step(1 / 60.0); double ms = (Stopwatch.GetTimestamp() - s0) * 1000.0 / Stopwatch.Frequency; if (m.Game == null) continue; if (t > 4000) zeit[i].Add((ms, t / 1000, m.Game.Phase?.Id + " " + string.Join(",", m.Game.Events.Where(e => e.Type is "burst" or "phase" or "over").Select(e => e.Type)))); m.Game.Events.Clear(); m.Game.Dirty.Clear();
            }
            if (B.Game == null || t < 4000) continue;
            for (int i = 0; i < B.Game.Snails.Length; i++) // steht beim Gast eine Schnecke über 100 ms still, die bei der Leitung die ganze Zeit läuft?
            {
                var h = A.Game.Snails[i]; var g = B.Game.Snails[i]; if (g == B.Snail) continue; double d = alt.TryGetValue(i, out var o) ? M.Hypot(g.P[0] - o[0], g.P[1] - o[1], g.P[2] - o[2]) : 1; alt[i] = g.P.ToArray(); var hp = vor.TryGetValue(i, out var q) ? q : h.P; double dh = M.Hypot(h.P[0] - hp[0], h.P[1] - hp[1], h.P[2] - hp[2]); vor[i] = h.P.ToArray(); weg[i] = dh > 1e-3 ? weg[i] + 1000 / 60.0 : 0;
                if (d > 0.5 && d < 5) spruenge++; if (d < 1e-6 && weg[i] > 600) { if (steht[i] < 100 && steht[i] + 1000 / 60.0 >= 100) haenger++; steht[i] += 1000 / 60.0; } else steht[i] = 0;
            }
        }
        double min = (t - 4000) / 60000; Console.WriteLine($"{(nurLetztes ? "nur letztes Paket" : "alle Pakete")}: Hänger {haenger / min:F0}, Sprünge {spruenge / min:F0} je Minute, eigene Rücksprünge {B.Warps}, Reparaturen {A.Repairs}, größtes Paket {a.Max}; GC {GC.CollectionCount(0) - gc0}/{GC.CollectionCount(2) - gc2}, {(GC.GetTotalAllocatedBytes() - mem) / 1048576.0 / (t / 1000):F1} MB/s");
        for (int i = 0; i < 2; i++) { var z = zeit[i].Select(x => x.ms).Order().ToArray(); Console.WriteLine($"  {(i == 0 ? "Leitung" : "Gast")}: Mittel {z.Average():F2} ms, 99 % {z[z.Length * 99 / 100]:F2} ms, über 8 ms {z.Count(x => x > 8)}, am längsten " + string.Join("; ", zeit[i].OrderByDescending(x => x.ms).Take(5).Select(x => $"{x.ms:F1} ({x.t:F0}s {x.was})"))); }
    }
}
