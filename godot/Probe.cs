#if DEBUG
// Nur zum Prüfen (nicht in der fertigen Fassung): spielt selbst, springt in der Zeit und speichert Bilder.
// Beispiel: godot --path godot -- --probe=menu,spiel@20,karte --ziel=/tmp/bilder --karte=atoll
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Sim;

namespace Farbschlacht;

public sealed partial class Probe : Node
{
    readonly Main main; readonly Queue<string> plan; readonly string dir; int wait = 3; string name; double until;
    string cost; readonly List<double> frames = new(), all = new();
    public Probe() { } public Probe(Main m, string p, Dictionary<string, string> a) { main = m; plan = new(p.Split(',')); dir = a.GetValueOrDefault("ziel", "/tmp/bilder"); System.IO.Directory.CreateDirectory(dir); }
    public override void _Process(double dt)
    {
        if (Time.GetTicksMsec() < until || wait-- > 0) return; if (name != null) { GetViewport().GetTexture().GetImage().SavePng($"{dir}/{name}.png"); GD.Print("Bild ", name); name = null; }
        if (cost != null) { double g = RenderingServer.ViewportGetMeasuredRenderTimeGpu(GetViewport().GetViewportRid()); frames.Add(g); all.Add(dt * 1000); if (frames.Count < 16) return; GD.Print($"KOSTEN {cost}: Grafik {frames.Skip(6).Order().ElementAt(5):0.0} ms, {Performance.GetMonitor(Performance.Monitor.RenderTotalPrimitivesInFrame) / 1000:0} Tsd. Dreiecke, {Performance.GetMonitor(Performance.Monitor.RenderTotalDrawCallsInFrame)} Aufrufe, Bild {all.Skip(6).Order().ElementAt(5):0.0} ms"); if (dir != "") GetViewport().GetTexture().GetImage().SavePng($"{dir}/k_{cost.Replace(':', '_')}.png"); cost = null; }
        if (plan.Count == 0) { GetTree().Quit(); return; } name = plan.Dequeue(); wait = 3; if (name == "messlauf") { main.StartBench(); until = Time.GetTicksMsec() + 45000; return; } if (name == "zahlen") { main.Count(); name = null; return; } if (name.StartsWith("kosten:")) { cost = name[7..]; name = null; wait = 0; frames.Clear(); all.Clear(); main.Quality(cost); return; } if (name.StartsWith("warte@")) { until = Time.GetTicksMsec() + 1000.0 * name[6..].ToInt(); main.Walk(); } else main.Do(name);
    }
}
public sealed partial class Main
{
    public void Quality(string k) => view.Try(k);
    public void StartBench() => ToggleBench();
    public void Count() => view.Count();
    public void Walk() { keys.Add(Key.W); GD.Print($"{state} {match?.Role} Raum {link?.Code} {link?.Peers.Count} Fehler {link?.Error}, Zeit {game.T:0}, Farbe {string.Join(' ', game.Count.Select(c => Math.Round(c)))}, Punkte {string.Join(' ', game.Score)}, Sprünge {match?.Warps}, Reparaturen {match?.Repairs}, Rechnen {(js.Count > 0 ? js.Average() : 0):0.0} ms, langsamste {(js.Count > 0 ? js.Max() : 0):0.0} ms"); meterBox.Visible = true; js.Clear(); ms.Clear(); }
    /// <summary>Schritte wie „spiel@60“: Partie starten, wenn nötig, und bis Sekunde 60 vorspulen; die eigene Schnecke läuft von selbst.</summary>
    public void Do(string what)
    {
        var p = what.Split('@'); double t = p.Length > 1 ? double.Parse(p[1], System.Globalization.CultureInfo.InvariantCulture) : 0; if (p[0] == "menu") return;
        if (p[0] == "kampagne") { Levels(0); return; } if (p[0].StartsWith("level:")) // „level:5“ oder „level:5:-1:9:-1:3@2“: Level starten, Schnecke auf ein Feld setzen (Richtung 0 bis 5), so viele Sekunden geradeaus kriechen; „level:1:sieg“ zeigt das Ergebnis
        {
            var o = p[0].Split(':'); Level(int.Parse(o[1]) - 1, "all"); if (hud.Map) { hud.Map = false; }
            if (o.Length > 2 && o[2] == "sieg") { camp.Pearls[0].Used = true; camp.Human.Tank = 99; foreach (var x in game.W.Goals) if (x.Type != "bomb") { x.Amt[game.Human.Team] = x.Fix - 1; camp.Place(game.Human, x.Pad[0], null); } keys.Add(Key.Space); for (int i = 0; i < 90; i++) Frame(0.05, 0.05); keys.Clear(); return; }
            if (o.Length > 2) { var q = o.Skip(2).Select(int.Parse).ToArray(); camp.Place(game.Human, game.W.At(q[0] + World.MID, q[1], q[2] + World.MID, q[3]), new double[] { q[3] < 2 ? 0 : 1, q[3] < 2 ? 1 : 0, 0 }); game.Human.LastFace = -1; view.Snap = true; keys.Add(Key.W); for (int i = 0; i < t * 20; i++) Frame(0.05, 0.05); keys.Clear(); for (int i = 0; i < 20; i++) Frame(0.05, 0.05); } return;
        }
        if (p[0].StartsWith("von_oben")) { hud.Map = true; view.Mode = "map"; view.Orbit = -0.9f + Mathf.Pi; return; } if (p[0] == "menumusik") { Songs(true); return; } Songs(false); if (state == "menu") Start();
        if (p[0] == "musik") { Songs(true); return; } if (p[0] == "pause") { Pause(true); return; } if (state == "pause") Pause(false); bool map = p[0] == "karte"; if (hud.Map != map) { hud.Map = map; view.Mode = map ? "map" : "play"; view.Snap = !map; }
        if (p[0].StartsWith("ort:")) // „ort:7:6:3“: eigene Schnecke auf den Boden an dieser Stelle setzen (von der Mitte aus gezählt, Höhe des Bodens), Blick zur Mitte
        {
            var o = p[0].Split(':').Skip(1).Select(int.Parse).ToArray(); var W = game.W; var h = game.Human; int f = W.At(o[0] + World.MID, o[1] - 1, o[2] + World.MID, 2); if (f < 0) { GD.Print("Kein Feld: ", what); return; }
            h.Face = f; for (int i = 0; i < 3; i++) h.P[i] = W.C[f * 3 + i]; h.LastFace = -1; view.Up = Vector3.Up; view.Fwd = new Vector3(-o[0], 0, -o[2]).Normalized(); view.Pitch = 0.3f; view.Snap = true; keys.Clear(); return;
        }
        double angle = 0; int n = 0; var w = System.Diagnostics.Stopwatch.StartNew(); int steps = 0;
        while (state == "play" && !game.Over && game.T < t) { if (n++ % 25 == 0) angle += Random.Shared.NextDouble() * 1.6 - 0.7; keys.Clear(); keys.Add(Key.W); if (n % 400 > 330) keys.Add(Key.Space); view.Fwd = view.Fwd.Rotated(view.Up, (float)angle * 0.01f).Normalized(); Frame(0.05, 0.05); steps++; }
        if (p[0] == "ende") while (state == "play") { if (!game.Over) { var L = game.W.Goals[0]; L.Amt[game.Human.Team] = game.Need(L); } Frame(0.05, 0.05); if (steps++ > 30000) break; }
        if (p[0] == "endstand") // alle vier Fälle der Beschriftung auf einmal; t: Sekunden nach dem Erscheinen
        {
            game.Over = true; var L = game.W.Goals[0]; int[] pts = { 412, 40, 540, 20 }; double[] all = { 0.62, 0.75, 1, 0.4 }; for (int i = 0; i < 4; i++) game.Score[i] = pts[i]; double need = game.Need(L); for (int i = 0; i < 4; i++) L.Amt[i] = all[i] * need; L.Owner = 2;
            Finish(); Results(); keys.Clear(); return;
        }
        if (p[0] is "ende" or "film") for (double q = 0; q < t; q += 0.05) Frame(0.05, 0.05);
        if (state == "play") { var h = game.Human; GD.Print("LAGE ", new System.Text.Json.Nodes.JsonObject { ["n"] = what, ["f"] = h.Face, ["p"] = new System.Text.Json.Nodes.JsonArray(h.P[0], h.P[1], h.P[2]), ["h"] = new System.Text.Json.Nodes.JsonArray(h.H[0], h.H[1], h.H[2]), ["u"] = new System.Text.Json.Nodes.JsonArray(view.Up.X, view.Up.Y, view.Up.Z), ["w"] = new System.Text.Json.Nodes.JsonArray(view.Fwd.X, view.Fwd.Y, view.Fwd.Z) }.ToJsonString()); }
        keys.Clear(); if (steps > 0) GD.Print($"{what}: {steps} Bilder, je {w.Elapsed.TotalMilliseconds / steps:0.00} ms Rechenzeit, Phase {game.Phase?.Id}, Zeit {game.T:0}, {Performance.GetMonitor(Performance.Monitor.RenderTotalDrawCallsInFrame)} Aufrufe, {Performance.GetMonitor(Performance.Monitor.RenderTotalPrimitivesInFrame)} Dreiecke");
    }
}
#endif
