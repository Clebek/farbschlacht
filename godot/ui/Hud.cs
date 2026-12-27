// Farbschlacht: Anzeige während der Partie
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Net;
using Farbschlacht.Sim;
using Farbschlacht.View;

namespace Farbschlacht.Ui;

public sealed partial class Hud : Control
{
    static readonly Dictionary<string, (string name, Color col)> KIND = new() { ["calm"] = ("Aufbau", new("0b78b8")), ["coop"] = ("Gemeinsam", new("1c9a55")), ["comp"] = ("Wettkampf", new("e0284a")), ["rain"] = ("Regen", new("52688c")), ["heat"] = ("Hitze", new("d96a00")) };
    static readonly Dictionary<string, (string name, string text)> ALARM = new()
    {
        ["heat"] = ("Mittagshitze", "Neue Farbe hält dann nicht. Bleibt auf eurer Spur!"), ["rain"] = ("Regenguss", "Dünne Wege werden weggewaschen, dicke halten."),
        ["tide"] = ("Flut", ""), ["storm"] = ("Unwetter", "Trifft auch starke Wege. Nur ein voller Leuchtturm hilft."),
    };
    static readonly Dictionary<string, string> MODE = new() { ["go"] = "liefert", ["home"] = "tankt nach", ["rescue"] = "rettet", ["stuck"] = "sitzt fest", ["port"] = "teleportiert", ["cut"] = "kappt Wege", ["idle"] = "wartet" };

    readonly Scene view; readonly Sound snd; public Game Game; public Match Match; public SocketLink Link; public bool Map; public int Tut; double tutT, slow; int lastTick = -1; float time;
    sealed class Mark { public PanelContainer Box; public Label Text; public string T = "", K = ""; public bool Live; } readonly Dictionary<string, Mark> marks = new(); Control markBox; VBoxContainer scores, mates, toasts;
    RichTextLabel keysT; Label campA, campB; HBoxContainer campRow; Campaign Camp => Game as Campaign; PanelContainer ev, evKind, alarm, hint, net, line; Label evKindT, evTitle, evTime, evText, alHead, alText, alYou, netT, lineT, tankName; PanelContainer alYouBox; Bar evBar; HBoxContainer evGoals; VBoxContainer evCol; bool slim; Jar jar; RichTextLabel hintT; string hintTxt; ColorRect glow; ShaderMaterial glowMat;
    readonly List<(PanelContainer box, Label val)> sc = new(); sealed class Mate { public Snail S; public PanelContainer Box; public Label Name, Do; public Bar Bar; public bool? Sos; } readonly List<Mate> mt = new(); sealed class EvGoal { public Label L; public Bar[] B; public VBoxContainer Box; } EvGoal[] eg = Array.Empty<EvGoal>(); string egFor;
    public Hud() { } public Hud(Scene v, Sound s) { view = v; snd = s; }

    static T Set<T>(T l, string t) where T : Label { if (l.Text != t) l.Text = t; return l; }
    static void Skin(PanelContainer p, StyleBox s) => p.AddThemeStyleboxOverride("panel", s);
    public override void _Ready()
    {
        Kit.Full(this); MouseFilter = MouseFilterEnum.Ignore; var W = Colors.White;
        glowMat = new ShaderMaterial { Shader = new Shader { Code = "shader_type canvas_item; uniform vec4 col : source_color; uniform vec2 size; void fragment(){ vec2 p = UV * size; float d = min(min(p.x, size.x - p.x), min(p.y, size.y - p.y)); float k = 1.0 - smoothstep(0.0, 105.0, d); COLOR = vec4(col.rgb, col.a * k * k); }" } };
        glow = Kit.Full(new ColorRect { Material = glowMat, MouseFilter = MouseFilterEnum.Ignore, Visible = false }); AddChild(glow); markBox = Kit.Full(new Control { MouseFilter = MouseFilterEnum.Ignore }); AddChild(markBox);
        scores = Kit.Pin(Kit.V(6), 0, 0, 16, 16); AddChild(scores); mates = Kit.Pin(Kit.V(6), 1, 0, -16, 16); AddChild(mates); toasts = Kit.Pin(Kit.V(6), 0, 0, 16, 206); AddChild(toasts);
        evKindT = Kit.Label("", 14, W, Kit.Black); evKind = Kit.Panel(Kit.Box(Kit.Sea, 0, 8, 9, 2), evKindT); evKind.SizeFlagsVertical = SizeFlags.ShrinkCenter; evTitle = Kit.Wide(Kit.Label("", 22, null, Kit.Big)); evTime = Kit.Label("", 24, null, Kit.Big); evText = Kit.Label("", 15, null, Kit.Text, true); evBar = new Bar(9, 0, 4); evGoals = Kit.H(10); campRow = Kit.H(8, Kit.Panel(Kit.Box(Kit.Soft, 0, 8, 10, 2), campA = Kit.Label("", 15)), Kit.Panel(Kit.Box(Kit.Soft, 0, 8, 10, 2), campB = Kit.Label("", 15))); campRow.Visible = false;
        alHead = Kit.Wide(Kit.Label("", 22, null, Kit.Big)); alText = Kit.Label("", 15, null, null, true); alYou = Kit.Label("", 16, null, Kit.Black); alYouBox = Kit.Panel(new StyleBoxEmpty(), alYou); alYouBox.SizeFlagsVertical = SizeFlags.ShrinkCenter; alarm = Kit.Panel(Kit.Box(Kit.Red, 0, 12, 12, 5), Kit.V(0, Kit.H(10, alHead, alYouBox), alText)); alarm.Visible = false;
        ev = Kit.Pin(Kit.Panel(EvBox(false), evCol = Kit.V(6, Kit.H(10, evKind, evTitle, evTime), evText, evBar, evGoals, campRow, alarm)), 0.5f, 0, 0, 16); ev.GrowVertical = GrowDirection.End; ev.CustomMinimumSize = new(520, 0); AddChild(ev);
        jar = new Jar(); tankName = Kit.Label("", 16); lineT = Kit.Label("", 15); line = Kit.Panel(Kit.Box(W, 0, 9, 10, 2), lineT); var side = Kit.V(4, Kit.Panel(Kit.Box(W, 0, 9, 10, 2), tankName), line); side.SizeFlagsVertical = SizeFlags.ShrinkEnd; foreach (var c in side.GetChildren()) ((Control)c).SizeFlagsHorizontal = SizeFlags.ShrinkBegin; AddChild(Kit.Pin(Kit.H(12, jar, side), 0, 1, 16, -16));
        netT = Kit.Label("", 14); net = Kit.Pin(Kit.Panel(Kit.Box(W, 3, 12, 10, 2), netT), 0, 1, 16, -156); AddChild(net);
        hintT = Kit.Rich("", 18, W, false, true); hintT.AddThemeFontOverride("normal_font", Kit.Bold); hint = Kit.Pin(Kit.Panel(Kit.Box(Kit.Ink, 0, 14, 18, 9), hintT), 0.5f, 1, 0, -74); hint.GrowVertical = GrowDirection.Begin; hint.Visible = false; AddChild(hint);
        AddChild(Kit.Pin(Kit.Panel(Kit.Box(new Color(1, 1, 1, 0.85f), 0, 12, 12, 6), keysT = Kit.Rich("", 14, Kit.Ink, false)), 1, 1, -16, -16));
    }

    public void Begin() { Tut = 0; tutT = 0; Map = false; lastTick = -1; foreach (var c in toasts.GetChildren()) c.QueueFree(); Build(); }
    const string KEYS = "[k]Leertaste[/k] abgeben   [k]Umschalt[/k] dick malen   {0}   [k]M[/k] Überblick   [k]J[/k] Musik   [k]Esc[/k] Pause";
    public void Build()
    {
        bool solo = Camp != null; scores.Visible = mates.Visible = !solo; campRow.Visible = solo; toasts.OffsetTop = toasts.OffsetBottom = solo ? 16 : 206; keysT.Text = Kit.Keys(string.Format(KEYS, solo ? "[k]R[/k] zurück" : "[k]Q[/k] Hilfe   [k]R[/k] Rückteleport"), false);
        var h = Game?.Human; if (h == null) return; foreach (var m in marks.Values) m.Box.QueueFree(); marks.Clear(); foreach (var c in scores.GetChildren()) c.QueueFree(); foreach (var c in mates.GetChildren()) c.QueueFree(); sc.Clear(); mt.Clear(); egFor = null;
        for (int i = 0; i < 4; i++) { var v = Kit.Label("0", 22, null, Kit.Big); v.HorizontalAlignment = HorizontalAlignment.Right; var b = Kit.Box(Mats.Col[i], 3, 14, 12, 2); if (i == h.Team) { b.ShadowColor = Colors.White; b.ShadowSize = 4; } var p = Kit.Panel(b, Kit.H(10, Kit.Wide(Kit.Label(Data.Teams[i], 14)), v)); p.CustomMinimumSize = new(124, 0); scores.AddChild(p); sc.Add((p, v)); }
        foreach (var s in Game.Snails.Where(s => s.Team == h.Team && s != h)) { var m = new Mate { S = s, Name = Kit.Label(s.Name, 14, null, Kit.Black), Do = Kit.Label("", 14, null, Kit.Text), Bar = new Bar(7, 0, 3) }; m.Box = Kit.Panel(Kit.Box(Colors.White, 3, 12, 10, 4), Kit.V(1, Kit.H(6, m.Name, m.Do), m.Bar)); m.Box.CustomMinimumSize = new(184, 0); mates.AddChild(m.Box); mt.Add(m); }
        tankName.Text = h.R.Name;
    }
    public void Toast(string t, Color c, double sec = 4.2)
    {
        var s = Kit.Box(Colors.White, 0, 9, 12, 4, c); s.BorderWidthLeft = 10; s.ContentMarginLeft = 20; bool wrap = Kit.Bold.GetStringSize(t, HorizontalAlignment.Left, -1, 15).X > 270; var l = Kit.Label(t, 15, null, null, wrap); if (wrap) l.CustomMinimumSize = new(270, 0);
        var p = Kit.Panel(s, l); p.SizeFlagsHorizontal = SizeFlags.ShrinkBegin; toasts.AddChild(p); toasts.MoveChild(p, 0); p.Modulate = new(1, 1, 1, 0); p.CreateTween().TweenProperty(p, "modulate:a", 1f, 0.2); var end = p.CreateTween(); end.TweenInterval(sec); end.TweenCallback(Callable.From(p.QueueFree));
        var all = toasts.GetChildren().Where(x => !x.IsQueuedForDeletion()).ToArray(); for (int i = 4; i < all.Length; i++) all[i].QueueFree();
    }
    public void Points(double v, double[] at, int team)
    {
        var (x, y, b) = view.Screen(at[0], at[1] + 3, at[2]); if (b || Math.Abs(x) >= 1 || Math.Abs(y) >= 1) return; var l = Kit.Label((v > 0 ? "+" : "") + v, 26, Mats.Col[team], Kit.Big); l.AddThemeConstantOverride("outline_size", 8); l.AddThemeColorOverride("font_outline_color", Kit.Ink); AddChild(l); l.Position = new((x + 1) / 2 * Size.X, (1 - y) / 2 * Size.Y);
        var t = l.CreateTween(); t.TweenProperty(l, "position:y", l.Position.Y - 70, 1.5); t.Parallel().TweenProperty(l, "modulate:a", 0f, 1.5).SetEase(Tween.EaseType.In).SetTrans(Tween.TransitionType.Cubic); t.TweenCallback(Callable.From(l.QueueFree));
    }
    public void PopScore(int t) { if (t < sc.Count) Kit.Pop(sc[t].box); }
    public void PopEvent() => Kit.Pop(ev, 1.1f);

    // ---------- Wegweiser ----------
    void Put(string id, double x, double y, double z, string text, string cls, Color col, bool always = false)
    {
        var (sx, sy, back) = view.Screen(x, y, z); bool far = back || Math.Abs(sx) > 0.9f || sy > 0.55f || sy < -0.56f; if (far && !always) return;
        if (!marks.TryGetValue(id, out var m)) { m = new Mark { Text = Kit.Label("", 14, null, Kit.Black) }; m.Box = Kit.Panel(new StyleBoxEmpty(), m.Text); markBox.AddChild(m.Box); marks[id] = m; } m.Live = true;
        string k = cls + col.ToHtml(); if (m.K != k) { m.K = k; var s = cls == "sos" ? Kit.Box(Kit.Ink, 3, 10, 8, 1, col) : cls is "base" or "pl" ? Kit.Box(col, 3, 10, 8, 1) : Kit.Box(Colors.White, 3, 10, 8, 1, col); Skin(m.Box, s); m.Text.AddThemeColorOverride("font_color", cls == "sos" ? Colors.White : Kit.Ink); }
        if (m.T != text) { m.T = text; m.Text.Text = text; m.Box.ResetSize(); }
        if (far) { float q = Math.Min(Math.Min(1, 0.86f / Math.Max(Math.Abs(sx), 0.001f)), Math.Min(1, (sy > 0 ? 0.5f : 0.54f) / Math.Max(Math.Abs(sy), 0.001f))); sx *= q; sy *= q; }
        var b = m.Box.Size; m.Box.Position = new Vector2((sx + 1) / 2 * Size.X - b.X / 2, (1 - sy) / 2 * Size.Y - b.Y * (far ? 0.5f : 1)).Round();
    }
    static double Far(Snail a, Snail b) => M.Hypot(a.P[0] - b.P[0], a.P[1] - b.P[1], a.P[2] - b.P[2]);
    void Marks()
    {
        var G = Game; var h = G.Human; var p = G.Phase; int T = h.Team; if (p == null || h.Gull) return; double D(Goal g) => M.Hypot(g.X - h.P[0], g.Z - h.P[2]);
        var L = Camp; bool heat = G.Heat && L == null; var close = !heat ? null : G.W.Goals.Where(g => g.Pad.Any(f => G.Conn[T][f] && G.Area[f * World.NT + T] > 0.2f) && G.Accepts(g, T) > 0).OrderBy(D).Take(3).ToArray();
        double D3(Goal g) => M.Hypot(g.X - h.P[0], g.Y - h.P[1], g.Z - h.P[2]); var near = L == null ? null : G.W.Goals.Where(g => g.Type == "bomb" && g.Face >= 0).OrderBy(D3).FirstOrDefault(); // in der Kampagne nur die nächste Bombe zeigen
        foreach (var g in G.W.Goals)
        {
            if (near != null && g.Type == "bomb" && g != near) continue;
            double room = G.Accepts(g, T); if (room <= 0) continue; double d = D(g); bool mine = g.Team == T, main = !g.Perm || heat || mine; double y = g.Y + (g.Type == "bomb" && g.Dir == 3 ? -2.2 : view.Goals[g.Id].H); string t, left = ((int)Math.Ceiling(room)).ToString();
            if (heat) { if (!close.Contains(g)) continue; t = g.Type == "amph" ? "Amphore" : g.Name; } else if (mine) t = $"{g.Name}: noch {left}"; else if (main) t = (g.Type == "amph" ? g.Name.Split(' ').ElementAtOrDefault(1) ?? g.Name : g.Name) + (room < 900 ? ": noch " + left : ""); else { if (d > (g.Type == "bomb" ? 30 : 17) && !Map) continue; t = g.Type == "bomb" ? $"Farbbombe: noch {left}" : $"{g.Name} {(int)g.Amt[T]}/{G.Need(g):0}"; }
            Put("g" + g.Id, g.X, y, g.Z, t, "", mine && !heat ? Mats.Col[T] : main ? g.Pair != null && p.Id == "mix" ? Mats.Mix[g.Pair[0]] : KIND[p.Kind].col : g.Owner >= 0 ? Mats.Col[g.Owner] : Mats.Steel, main);
        }
        var b = G.W.Bases[T]; if (b.Start == null && (h.Tank < h.Cap * 0.4 || Map)) Put("base", b.X, b.Y + 4, b.Z, "Basis", "base", Mats.Col[T], true);
        if (L != null) for (int i = 0; i < L.Pots.Length; i++)
        {
            var o = L.Pots[i]; if (o.Used) continue; var C = G.W.C; int f = o.Face * 3; var n = World.DIRS[G.W.Dir[o.Face]]; if (Map || M.Hypot(C[f] - h.P[0], C[f + 1] - h.P[1], C[f + 2] - h.P[2]) < 13) Put("t" + i, C[f] + n[0] * 1.3, C[f + 1] + (n[1] < 0 ? -1.6 : 1.3), C[f + 2] + n[2] * 1.3, $"Farbtopf: {o.V:0}", "base", new("ffc414"));
        }
        foreach (var s in G.Snails)
        {
            if (s == h) continue; double d = Far(s, h);
            if (s.Team == T && s.Distress) Put("s" + s.Id, s.P[0], s.P[1] + 1.3, s.P[2], s.Name + " sitzt fest!", "sos", Mats.Col[T], true);
            else if (s.Peer != "") { if (d < 18 || Map) Put("p" + s.Id, s.P[0], s.P[1] + 1.2, s.P[2], s.Name, "pl", Mats.Col[s.Team]); }
            else if (s.Team != T) foreach (var e in G.Snails) if (e.Team == T && e.R.Key == "scout" && Far(s, e) < (e == h ? 20 : 13)) { Put("e" + s.Id, s.P[0], s.P[1] + 1.2, s.P[2], s.R.Name, "pl", Mats.Col[s.Team]); break; } // Was eine Späherin sieht, sieht das ganze Team
        }
        if (Map) Put("me", h.P[0], h.P[1] + 1.2, h.P[2], "Du", "base", Mats.Col[T], true);
    }

    string Hint()
    {
        if (Camp is { } L) return System.Text.RegularExpressions.Regex.Replace(L.Hint(), @"\[(.+?)\]", "[k]$1[/k]");
        var G = Game; var h = G.Human; var W = G.W; bool home = W.BaseOf[h.Face] == h.Team; int gi = W.PadOf[h.Face]; var g = gi >= 0 ? W.Goals[gi] : null;
        if (h.Gull) return $"Die Flut hat dich erwischt! Eine Möwe bringt dich in {Math.Ceiling(h.Port)} s zur Basis. Deine Farbe ist weg."; if (W.Low[h.Face] != 0 && G.Level > 0.8 && G.Level <= World.FLOOD && G.Phase.Tide) return "Das Wasser steigt! Kriech an der Wand nach oben.";
        if (h.Port > 0) return $"Rückteleport: noch {Math.Ceiling(h.Port)} s. Bewegen bricht ab."; var m = G.Snails.FirstOrDefault(s => s.Team == h.Team && s != h && s.Distress && Game.Near(s, h, 2.4)); if (m != null && h.Tank > 1) return $"[k]Leertaste[/k] halten: {m.Name} Farbe geben";
        if (G.Heat && !h.Lk && !home) return "Du stehst abseits eurer Wege. Warte die Hitze ab oder nimm [k]R[/k]."; if (h.Distress) return G.Snails.Any(s => s.Mate == h && s.Mode == "rescue") ? "Hilfe ist unterwegs. Halte durch!" : "Hilferuf läuft … Notfalls [k]R[/k] für den Rückteleport";
        if (g != null && G.Accepts(g, h.Team) > 0) return h.Tank <= 0.5 ? "Speicher leer. Auf deiner Spur kommst du gratis zurück." : g.Type == "bomb" ? "[k]Leertaste[/k] halten: Wer den letzten Rest einfüllt, färbt den ganzen Umkreis!" : $"[k]Leertaste[/k] halten: {g.Name} füllen";
        if (h.Tank < 1 && !h.Lk && !home) return "Abgeschnitten! [k]Q[/k] ruft dein Team, [k]R[/k] teleportiert dich langsam zurück"; int lv = Math.Clamp(h.WallLev, 1, 3);
        if (h.Blocked > 0) return h.BWhy == "dry" ? "Zu trocken! In der Mittagshitze geht es nur auf eurer eigenen Spur weiter." : h.BWhy == "foreign" ? "Gesperrt! Zum Übermalen fehlt dir Farbe." : "Zu wenig Farbe für neue Wege. Hol Nachschub an der Basis.";
        if (h.Slow > 0) return $"Du übermalst eine {new[] { "dünne", "mittlere", "dicke" }[lv - 1]} fremde Spur. Das kostet {G.R.Over[lv]}-mal so viel Farbe.";
        return Tut switch { 0 => "[k]W[/k] [k]A[/k] [k]S[/k] [k]D[/k] zum Kriechen, Maus zum Umsehen", 1 => G.W.Map.Tip, 2 => "Bring Farbe zu einer Kuppel mit eurer Fahne. Sie stehen drüben bei den anderen.", 3 => "Tipp: Fremde Farbe sperrt. Mit [k]Umschalt[/k] wird deine Spur dicker und schwerer zu übermalen.", _ => "" };
    }

    public void Update(double dt)
    {
        time += (float)dt; var G = Game; var h = G.Human; if (h == null || sc.Count == 0) return; foreach (var m in marks.Values) m.Live = false; Marks(); foreach (var (k, m) in marks.Where(x => !x.Value.Live).ToArray()) { m.Box.QueueFree(); marks.Remove(k); }
        var p = G.Phase; if (p == null) return; var W = G.W; double f = h.Tank / h.Cap; jar.Set(f, h.Tank, Mats.Col[h.Team]); jar.PivotOffset = jar.Size / 2; jar.Scale = Vector2.One * (f < 0.12 ? 1.025f + 0.025f * Mathf.Sin(time * 8) : 1);
        if (Tut == 0 && h.Moving) { if ((tutT += dt) > 2.5) Tut = 1; } else if (Tut == 1 && W.Dir[h.Face] != 2) { if ((tutT += dt) > 3.2) Tut = 2; } else if (Tut == 2 && h.Giving == 1) { Tut = 3; tutT = 0; } else if (Tut == 3 && (tutT += dt) > 14) Tut = 4;
        if (glow.Visible) glowMat.SetShaderParameter("col", new Color(warn, 0.62f + 0.27f * Mathf.Sin(time * Mathf.Pi))); foreach (var m in mt) if (m.Sos == true) { m.Box.PivotOffset = m.Box.Size / 2; m.Box.Scale = Vector2.One * (1.025f + 0.025f * Mathf.Sin(time * 6)); }
        if ((slow -= dt) > 0) return; slow = 0.12;
        bool home = W.BaseOf[h.Face] == h.Team, cut = !h.Lk && !home && Camp?.L.Base is not null | Camp == null; Set(lineT, cut ? "Von der Basis abgeschnitten" : Camp is { L.Base: null } ? G.Heat ? "Neue Farbe hält nicht" : "Farbtöpfe füllen dich auf" : home ? f < 1 ? "Tankt auf …" : "Voll" : h.Lk ? "Weg zur Basis frei" : "Von der Basis abgeschnitten"); if (cut != wasCut) { wasCut = cut; Skin(line, Kit.Box(cut ? Kit.Ink : Colors.White, 0, 9, 10, 2)); lineT.AddThemeColorOverride("font_color", cut ? Colors.White : Kit.Ink); }
        string x = Hint(); if (x != hintTxt) { hintTxt = x; hintT.Text = Kit.Keys(x, true); hint.Visible = x != ""; hint.ResetSize(); }
        if (Camp is { } L) { CampInfo(L, h, p, home, f); return; }
        var (kn, kc) = KIND[p.Kind]; bool fin = p.Id == "final"; if (evKindT.Text != kn) { evKindT.Text = kn; Skin(evKind, Kit.Box(kc, 0, 8, 9, 2)); } Set(evTitle, p.Title); Set(evText, p.Text); Set(evTime, fin ? "" : Math.Max(0, Math.Ceiling(G.Left)).ToString()); evTime.Modulate = Colors.White; evTime.AddThemeColorOverride("font_color", !fin && G.Left < 10 && p.Kind != "rain" ? Kit.Red : Kit.Ink); evBar.Visible = !fin; evBar.One(G.Left / Math.Max(0.01, G.Dur), kc);
        Alarm(G, h); EvGoals(G, p); ev.ResetSize();
        net.Visible = Link != null; if (Link != null) { bool bad = Match.Role == "client" && Time.GetTicksUsec() / 1000.0 - Match.LastPk > 1000; Set(netT, Link.Peers.Count == 0 ? "Allein im Raum " + Link.Code : bad ? "Verbindung hakt …" : Match.Role == "host" ? $"Raum {Link.Code}, du leitest" : $"Raum {Link.Code}, {Math.Round(Match.Rtt / 10) * 10} ms"); if (bad != wasBad) { wasBad = bad; Skin(net, Kit.Box(bad ? Kit.Ink : Colors.White, 3, 12, 10, 2)); netT.AddThemeColorOverride("font_color", bad ? Colors.White : Kit.Ink); } net.ResetSize(); }
        for (int i = 0; i < 4; i++) Set(sc[i].val, fin ? Math.Floor(W.Goals[0].Amt[i] / G.Need(W.Goals[0]) * 100) + " %" : G.Score[i].ToString());
        foreach (var m in mt)
        {
            var s = m.S; Set(m.Name, s.Name); Set(m.Do, s.Human ? s.Distress ? "sitzt fest" : "spielt mit" : s.Mate == h && s.Mode == "rescue" ? "kommt zu dir" : MODE.GetValueOrDefault(s.Mode, "")); m.Bar.One(s.Tank / s.Cap, Mats.Col[s.Team]);
            if (m.Sos != s.Distress) { m.Sos = s.Distress; m.Box.Scale = Vector2.One; Skin(m.Box, Kit.Box(s.Distress ? Kit.Ink : Colors.White, 3, 12, 10, 4)); var c = s.Distress ? Colors.White : Kit.Ink; m.Name.AddThemeColorOverride("font_color", c); m.Do.AddThemeColorOverride("font_color", c); }
        }
    }
    bool wasCut, wasBad; Color warn;
    void CampInfo(Campaign G, Snail h, Phase p, bool home, double f)
    {
        var L = G.L; bool wet = p.Kind == "rain"; string kn = wet ? "Regen" : "Level " + (Array.IndexOf(Level.All, L) + 1); if (evKindT.Text != kn) { evKindT.Text = kn; Skin(evKind, Kit.Box(KIND[wet ? "rain" : "calm"].col, 0, 8, 9, 2)); } Set(evTitle, L.Title); Set(evText, L.Text); Set(evTime, L.Rain != null ? Math.Max(0, Math.Ceiling(G.Left)).ToString() : ""); evTime.AddThemeColorOverride("font_color", Kit.Ink); evGoals.Visible = false;
        Set(campA, $"Perlen {G.Gems} von {G.Pearls.Length}"); Set(campB, L.Star == "ink" ? $"Farbe {G.Best:0}, Stern bis {L.Max:0}" : $"Zeit {Level.Clock(G.Best)}, Stern bis {Level.Clock(L.Max)}").AddThemeColorOverride("font_color", G.Best > L.Max ? new("7a869f") : Kit.Ink);
        Alarm(G, h); if (G.Time > 12) Slim(true); evBar.Visible = net.Visible = false; ev.ResetSize();
    }

    void EvGoals(Game G, Phase p)
    {
        string ty = p.Id switch { "mix" or "flip" => "amph", "light" or "final" => "light", "boats" => "boat", _ => null }; var gs = ty == null ? Array.Empty<Goal>() : G.W.Goals.Where(g => g.Type == ty).ToArray(); int bars = p.Id == "mix" ? 2 : ty == "light" ? 4 : 1;
        if (egFor != p.Id) { egFor = p.Id; foreach (var c in evGoals.GetChildren()) c.QueueFree(); eg = gs.Select(_ => { var x = new EvGoal { L = Kit.Label("", 14), B = Enumerable.Range(0, bars).Select(_ => new Bar(13)).ToArray() }; x.Box = Kit.Wide(Kit.V(3, x.L)); foreach (var b in x.B) x.Box.AddChild(b); evGoals.AddChild(x.Box); return x; }).ToArray(); }
        evGoals.Visible = gs.Length > 0;
        for (int i = 0; i < gs.Length; i++)
        {
            var g = gs[i]; var x = eg[i]; double n = G.Need(g), sum = Math.Max(1, g.Sum()); Set(x.L, (g.Type == "amph" ? World.MixName[g.Pair[0]] : g.Type == "boat" ? "Boot " + (i + 1) : g.Name) + (g.Done ? " fertig" : "")); x.Box.Modulate = new(1, 1, 1, g.Done ? 0.6f : 1); x.L.AddThemeFontSizeOverride("font_size", slim ? 13 : 14); foreach (var b in x.B) b.Slim(slim);
            if (p.Id == "mix") for (int k = 0; k < 2; k++) x.B[k].One(g.Amt[g.Pair[k]] / n, Mats.Col[g.Pair[k]]); else if (ty == "light") for (int k = 0; k < 4; k++) x.B[k].One(g.Amt[k] / n, Mats.Col[k]);
            else if (g.Owner >= 0 && g.Done && ty == "boat") x.B[0].One(1, Mats.Col[g.Owner]); else { var b = x.B[0].Begin(); for (int k = 0; k < 4; k++) b.Add(g.Amt[k] / (ty == "boat" ? n * 4 : sum), Mats.Col[k]); b.End(); }
        }
    }
    static StyleBoxFlat EvBox(bool slim) { var s = Kit.Box(Colors.White, 3, 18, slim ? 12 : 16, slim ? 6 : 10); if (slim) s.ContentMarginBottom = 9; s.ShadowColor = new(0.11f, 0.16f, 0.3f, 0.25f); s.ShadowSize = 2; s.ShadowOffset = new(0, 5); return s; }
    // Läuft eine Vorwarnung, schrumpft das laufende Event auf Titel und Füllstände.
    void Slim(bool on)
    {
        evText.Visible = !on; if (on) evBar.Visible = false; if (slim == on) return; slim = on;
        Skin(ev, EvBox(on)); evCol.AddThemeConstantOverride("separation", on ? 4 : 6); evTitle.AddThemeFontSizeOverride("font_size", on ? 18 : 22); evTime.AddThemeFontSizeOverride("font_size", on ? 20 : 24);
    }
    // Vorwarnung mit Countdown: Was kommt, und sitze ich dann fest?
    void Alarm(Game G, Snail h)
    {
        var n = G.Alarm; bool on = n != null && G.Left <= G.WarnTime && !(n.Id == "storm" && G.W.Goals[0].Done); alarm.Visible = glow.Visible = on; Slim(on); if (!on) { lastTick = -1; return; }
        int sec = (int)Math.Max(0, Math.Ceiling(G.Left)); var (name, txt) = ALARM.TryGetValue(n.Id, out var a) ? a : ALARM[n.Kind]; bool tide = n.Kind == "tide", heat = n.Kind == "heat", safe = tide ? G.W.Low[h.Face] == 0 : h.Lk || G.W.BaseOf[h.Face] == h.Team;
        warn = heat ? new("ff8a00") : tide ? new("0a6fae") : new("3d5a8c"); glowMat.SetShaderParameter("size", Size); Skin(alarm, Kit.Box(warn, 0, 12, 12, 5)); var fg = heat ? Kit.Ink : Colors.White; Set(alHead, $"{name} in {sec} s").AddThemeColorOverride("font_color", fg); Set(alText, tide ? G.W.Map.Tide : txt).AddThemeColorOverride("font_color", fg);
        Set(alYou, tide ? safe ? "Du bist hoch genug." : "Du bist zu tief!" : safe ? "Du hast Anschluss." : "Du bist abgeschnitten!").AddThemeColorOverride("font_color", safe ? fg : new("c3122f")); Skin(alYouBox, safe ? new StyleBoxEmpty() : Kit.Box(Colors.White, 0, 8, 10, 1));
        if (sec <= 5 && sec != lastTick) snd.Play(880, 0.1, 0.1, 'q'); lastTick = sec;
    }
}
