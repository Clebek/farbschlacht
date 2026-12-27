// Prüft die Spielregeln ohne Godot. KARTE=atoll nimmt eine andere Karte (Maps.cs). Aufruf aus godot/test: dotnet run -c Release -- <Befehl>
//   welt            Prüfsummen der Insel, zum Vergleich mit vergleich.js
//   kampagne        jedes Level der Kampagne mit einer festen Zufallsfolge, zum Vergleich mit vergleich.js
//   partie [run]    spielt Partien aus und gibt den Stand alle 10 s aus, zum Vergleich mit vergleich.js
using System; using System.Diagnostics; using System.Globalization; using System.Linq; using Farbschlacht.Sim;
CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
static uint Hash(System.Collections.Generic.IEnumerable<double> v) { uint h = 2166136261; foreach (double x in v) h = (h ^ (uint)(int)M.Round(x * 1000)) * 16777619; return h; }
static string Line(Game g) => $"{g.T:F2} {g.Pi} {string.Join(",", g.Score)} {string.Join(",", g.Count.Select(c => M.Round(c)))} {Hash(g.Snails.SelectMany(s => new[] { s.P[0], s.P[1], s.P[2], s.Tank }))} {string.Join("/", g.Snails.Select(s => s.Mode))}";
string karte = Environment.GetEnvironmentVariable("KARTE") ?? "insel", cmd = args.Length > 0 ? args[0] : "partie";
if (cmd == "welt")
{
    var W = World.For(7, karte); Console.WriteLine($"{W.NF} F {Hash(W.F.Select(x => (double)x))} C {Hash(W.C.Select(x => (double)x))} Nb {Hash(W.Nb.Select(x => (double)x))} Kind {Hash(W.Kind.Select(x => (double)x))} Walk {Hash(W.Walk.Select(x => x ? 1.0 : 0))} Deco {Hash(W.Deco.Select(x => (double)x))} Sky {Hash(W.Sky.Select(x => (double)x))} Rad {Hash(W.Rad.Select(x => (double)x))} Pad {Hash(W.PadOf.Select(x => (double)x))} Dist {Hash(W.Dist.SelectMany(d => d).Select(x => (double)x))} Spots {Hash(W.Spots.Select(x => (double)x))} Lows {Hash(W.Lows.Select(x => (double)x))} Wash {Hash(W.Wash.SelectMany(d => d).Select(x => (double)x))} Sp {Hash(W.Sp.Select(x => (double)x))}");
}
else if (cmd == "partie")
{
    int run = args.Length > 1 ? int.Parse(args[1]) : 0; var g = new Game(7, run, rules: new Rules { Map = karte }); var sw = Stopwatch.StartNew(); long n = 0, top = 0; double next = 0;
    while (!g.Over && g.T < 1500) { long a = Stopwatch.GetTimestamp(); g.Mark(); g.Step(1 / 60.0); top = Math.Max(top, Stopwatch.GetTimestamp() - a); n++; g.Events.Clear(); g.Dirty.Clear(); if (g.T >= next) { next += 10; Console.WriteLine(Line(g)); } }
    Console.WriteLine("Ende " + Line(g) + " Sieger " + g.Ranking()[0]); Console.Error.WriteLine($"{n} Schritte, {sw.Elapsed.TotalMilliseconds / n:F3} ms je Schritt, längster {top * 1000.0 / Stopwatch.Frequency:F1} ms");
}
else if (cmd == "kampagne")
{
    foreach (var L in Level.All) foreach (string role in L.Role != "" ? new[] { L.Role } : Data.Roles.Select(r => r.Key).ToArray())
    {
        var g = new Campaign(L, 3, role); var h = g.Human; var z = new Rng(5); void Say() => Console.WriteLine($"{L.Id} {role} {g.T:F2} {string.Join(",", g.Count.Select(c => M.Round(c)))} {Hash(new[] { h.P[0], h.P[1], h.P[2], h.Tank, g.Ink, g.Time, g.Level })} {Hash(g.Amt.Select(x => (double)x))} Funde {g.Pots.Count(p => p.Used)} {g.Gems} Sprünge {g.Falls} Bomben {g.W.Goals.Count(o => o.Type == "bomb" && o.Face < 0)} {(g.Won ? "true" : "false")} {Hash(System.Text.Encoding.Unicode.GetBytes(g.Hint()).Select(x => (double)x))}"); Say();
        for (int i = 1; i <= 5400; i++)
        {
            if (i % 30 == 1) { var T = World.TANG[g.W.Dir[h.Face]]; double a = z.Next() * 6.283, c = Math.Cos(a), s = Math.Sin(a); h.Wish = Enumerable.Range(0, 3).Select(k => World.DIRS[T[0]][k] * c + World.DIRS[T[2]][k] * s).ToArray(); h.Thick = z.Next() < 0.2; h.Act = z.Next() < 0.7; if (z.Next() < 0.02) g.StartPort(h); }
            if (i % 900 == 0) { var f = g.Pots.Select(p => p.Face).Concat(g.W.Goals.Where(o => o.Pad.Count > 0).Select(o => o.Pad[0])).ToArray(); g.Place(h, f[i / 900 % f.Length], null); }
            g.Mark(); g.Step(1 / 60.0); g.Events.Clear(); if (i % 600 == 0) Say();
        }
    }
}
else if (cmd == "stau") Stau.Lauf(args.Length > 1 ? double.Parse(args[1]) : 600, args.Length > 2); // stau [Sekunden] [alt]: Hänger und Rechenzeit bei stockendem Netz
else if (cmd == "zeiten")
{
    var g = new Game(7, 1, rules: new Rules { Map = karte }); while (!g.Over && g.T < 600) { long a = Stopwatch.GetTimestamp(); int p = g.Pi; g.Mark(); g.Step(1 / 60.0); double ms = (Stopwatch.GetTimestamp() - a) * 1000.0 / Stopwatch.Frequency; if (ms > 6) Console.WriteLine($"{g.T:F2} Phase {p}->{g.Pi} {ms:F1} ms {string.Join(",", g.Events.Select(e => e.Type + (e.G?.Type)))}"); g.Events.Clear(); }
}
else if (cmd == "netz") // netz Server Code Kennung Team Rolle neu|- Sekunden: spielt als Zufallsspieler in einem Raum mit
{
    var sw = Stopwatch.StartNew(); double clock() => sw.Elapsed.TotalMilliseconds; var L = new Funk(args[3], clock); await L.Open(args[1], args[2], args[6] == "neu"); var rnd = new Random(args[3].Length + args[3][0]);
    var m = new Farbschlacht.Net.Match(L, new Farbschlacht.Net.Me { Name = "C-" + args[3], Team = int.Parse(args[4]), Role = args[5] }, clock); double last = 0, end = double.Parse(args[7]) * 1000, turn = 0, ang = 0, say = 5000, startAt = args[6] == "neu" ? 2000 : 1e9; bool act = false, thick = false; m.Push();
    void Say(string t) { var g = m.Game; Console.WriteLine($"{t} C# {args[3]} {m.Role} t={g?.T:F1} Phase={g?.Phase?.Id} Punkte={(g == null ? "" : string.Join(",", g.Score))} Farbe={(g == null ? "" : string.Join(",", g.Count.Select(c => M.Round(c))))} warps={m.Warps} rep={m.Repairs} want={m.Wanted} rtt={m.Rtt:F0} pend={m.Pending} max={L.MaxOut} Tank={m.Snail?.Tank:F1}"); }
    while (clock() < end)
    {
        double t = clock(), dt = Math.Min(0.1, (t - last) / 1000); last = t; L.Pump();
        if (m.Game == null) { if (t > startAt) { m.Start(new Rules { Map = karte }); m.Film = new Film(m.Game); } else if (args[6] != "neu" && m.Running() is { } r) { m.Join(r); m.Film = new Film(m.Game, true); } }
        else
        {
            var g = m.Game; var s = m.Snail;
            if (s != null && !g.Over) { turn -= dt; if (turn <= 0 || s.Blocked > 0.3) { turn = 0.6 + rnd.NextDouble() * 1.5; ang = rnd.NextDouble() * 6.28; act = rnd.NextDouble() < 0.3; thick = rnd.NextDouble() < 0.25; if (s.Tank < 3 && !s.Lk && rnd.NextDouble() < 0.4) { if (rnd.NextDouble() < 0.5) m.Help(); else m.Port(); } }
                var T = World.TANG[g.W.Dir[s.Face]]; var a = World.DIRS[T[0]]; var b = World.DIRS[T[2]]; var w = new double[3]; for (int i = 0; i < 3; i++) w[i] = a[i] * Math.Cos(ang) + b[i] * Math.Sin(ang); s.Wish = s.Tank < 1 && !s.Lk ? null : w; s.Act = act; s.Thick = thick; }
            g.Events.Clear(); g.Dirty.Clear(); if (!g.Over) m.Film.Tick();
        }
        m.Step(dt); if (m.Moved is { } mv) m.Join(mv); if (m.Game != null) m.Game.Events.Clear(); if (t > say) { say += 5000; Say($"{t / 1000:F0}s"); } System.Threading.Thread.Sleep(12);
    }
    if (m.Game != null) { m.Leave(); L.Pump(); m.Push(); System.Threading.Thread.Sleep(600); }
}
