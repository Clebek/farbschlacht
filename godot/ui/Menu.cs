// Farbschlacht: Startmenü mit Raum, Team, Schnecke, Grafik und Regeln
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Net;
using Farbschlacht.Sim;
using Farbschlacht.View;

namespace Farbschlacht.Ui;

public sealed class Settings
{
    const string FILE = "user://einstellungen.cfg"; static readonly string[] NAMES = { "Mira", "Theo", "Nikos", "Lola", "Pelle", "Juno" };
    public string Name = NAMES[Random.Shared.Next(6)], Role = "all", Gfx = "auto", Song = "mix", Map = "insel"; public int Team = 3, Volume = 50; public bool Full;
    public static readonly (string key, string name, double a, double b, double step, double std)[] Sliders = { ("teamSize", "Schnecken pro Team", 2, 4, 1, 3), ("tank", "Farbspeicher", 20, 200, 5, 40), ("speed", "Tempo", 3, 8, 0.5, 5), ("enemySpeed", "Tempo der Gegner", 0.5, 1.3, 0.05, 0.95), ("time", "Dauer der Events", 0.5, 2, 0.1, 1), ("need", "Farbbedarf der Ziele", 0.5, 10, 0.25, 1), ("o1", "Dünne Spur übermalen", 1, 10, 1, 3), ("o2", "Mittlere Spur übermalen", 1, 12, 1, 6), ("o3", "Dicke Spur übermalen", 1, 25, 1, 9) };
    public readonly Dictionary<string, double> V = Sliders.ToDictionary(s => s.key, s => s.std);
    public Rules Rules() => new() { TeamSize = (int)V["teamSize"], Tank = V["tank"], Speed = V["speed"], EnemySpeed = V["enemySpeed"], Time = V["time"], Need = V["need"], Map = Map, Over = new[] { 0, V["o1"], V["o2"], V["o3"] } };
    public void Load()
    {
        var c = new ConfigFile(); if (c.Load(FILE) != Error.Ok) { Save(); return; } Name = Match.CleanName((string)c.GetValue("ich", "name", Name)); Team = Math.Clamp((int)c.GetValue("ich", "team", Team), 0, 3); Role = (string)c.GetValue("ich", "rolle", Role); if (Data.RoleIndex(Role) < 0) Role = "all"; Gfx = (string)c.GetValue("bild", "grafik", Gfx); Full = (bool)c.GetValue("bild", "vollbild", Full); Song = (string)c.GetValue("ton", "musik", Song); if (Music.Title(Song) == null) Song = "mix"; Volume = Math.Clamp((int)c.GetValue("ton", "lautstaerke", Volume), 0, 100);
        Map = MapInfo.Get((string)c.GetValue("regeln", "karte", Map)).Id; foreach (var s in Sliders) V[s.key] = Math.Clamp((double)c.GetValue("regeln", s.key, s.std), s.a, s.b);
    }
    public void Save() { var c = new ConfigFile(); c.SetValue("ich", "name", Name); c.SetValue("ich", "team", Team); c.SetValue("ich", "rolle", Role); c.SetValue("bild", "grafik", Gfx); c.SetValue("bild", "vollbild", Full); c.SetValue("ton", "musik", Song); c.SetValue("ton", "lautstaerke", Volume); c.SetValue("regeln", "karte", Map); foreach (var s in Sliders) c.SetValue("regeln", s.key, V[s.key]); c.Save(FILE); }
}

public sealed partial class Menu : Control
{
    readonly Settings set; public Action OnStart, OnOpen, OnLeave, OnCopy, OnQuit, OnMusic, OnCamp; public Action<string> OnJoin, OnGfx, OnMap;
    Button start, song, camp; Label campNote; Control roomOff, roomOn; Label msg, code, mapNote; HFlowContainer who; readonly List<Button> teams = new(), roles = new(), maps = new(); readonly List<GfxRow> gfx = new(); Label cost; readonly Dictionary<string, (HSlider s, Label l)> sl = new();
    public Menu() { } public Menu(Settings s) { set = s; }

    public override void _Ready()
    {
        Kit.Full(this); MouseFilter = MouseFilterEnum.Ignore; var white = Colors.White;
        Label Head(string t) => Kit.Label(t, 18, white, Kit.Big);
        // Raum
        var name = Kit.Edit(14, "", 170); name.Text = set.Name; name.TextChanged += t => { set.Name = Match.CleanName(t); set.Save(); };
        var join = Kit.Edit(60, "Code oder Link", 160); join.TextSubmitted += t => OnJoin(t); roomOff = Kit.H(8, Kit.Button("Raum öffnen", () => OnOpen()), join, Kit.Button("Beitreten", () => OnJoin(join.Text)));
        code = Kit.Label("", 28, white, Kit.Big); who = new HFlowContainer(); who.AddThemeConstantOverride("h_separation", 6); roomOn = Kit.V(8, Kit.H(8, Kit.Label("Raum", 16, white), code, Kit.Button("Einladungslink kopieren", () => OnCopy(), 14), Kit.Button("Verlassen", () => OnLeave(), 14)), who); roomOn.Visible = false;
        msg = Kit.Label("", 15, white, null, true); msg.Visible = false;
        // Team und Schnecke
        var tr = Kit.H(8); for (int i = 0; i < 4; i++) { int k = i; var b = Kit.Wide(Kit.Button(Data.Teams[i], () => { set.Team = k; set.Save(); Repaint(); })); teams.Add(b); tr.AddChild(b); }
        var rr = new GridContainer { Columns = 2 }; rr.AddThemeConstantOverride("h_separation", 8); rr.AddThemeConstantOverride("v_separation", 8);
        foreach (var r in Data.Roles) { var b = Kit.Wide(Kit.Button("", () => { set.Role = r.Key; set.Save(); Repaint(); })); b.CustomMinimumSize = new(0, 78); var box = Kit.V(-2, Kit.Label(r.Name, 16, null, Kit.Black), Kit.Label(r.Info, 13, null, Kit.Text, true)); b.AddChild(Kit.Full(Kit.Pad(box, 12, 6))); roles.Add(b); rr.AddChild(b); }
        // Karte
        var mr = new GridContainer { Columns = 2 }; mr.AddThemeConstantOverride("h_separation", 8); mr.AddThemeConstantOverride("v_separation", 8);
        foreach (var m in MapInfo.All) { var b = Kit.Wide(Kit.Button("", () => { if (set.Map != m.Id) OnMap(m.Id); })); b.CustomMinimumSize = new(0, 78); var box = Kit.V(-2, Kit.Label(m.Name, 16, null, Kit.Black), Kit.Label(m.Info, 13, null, Kit.Text, true)); b.AddChild(Kit.Full(Kit.Pad(box, 12, 6))); maps.Add(b); mr.AddChild(b); }
        mapNote = Kit.Label("Die Karte gilt für alle im Raum. Jeder kann sie ändern.", 14, white, Kit.Text, true); mapNote.Visible = false;
        // Regeln
        var list = Kit.V(4); foreach (var s in Settings.Sliders)
        {
            var h = Kit.Wide(new HSlider { MinValue = s.a, MaxValue = s.b, Step = s.step, Value = set.V[s.key], SizeFlagsVertical = SizeFlags.ShrinkCenter }); var l = Kit.Label("", 15, white); l.CustomMinimumSize = new(44, 0); l.HorizontalAlignment = HorizontalAlignment.Right; h.ValueChanged += v => { set.V[s.key] = Math.Round(v, 2); set.Save(); Repaint(); };
            sl[s.key] = (h, l); var n = Kit.Label(s.name, 15, white); n.CustomMinimumSize = new(210, 0); list.AddChild(Kit.H(10, n, h, l));
        }
        list.AddChild(Kit.Button("Standardwerte", () => { foreach (var s in Settings.Sliders) sl[s.key].s.Value = s.std; }, 14)); list.Visible = false; Button fold = null; fold = Kit.Button("Regeln einstellen", () => { list.Visible = !list.Visible; fold.Text = list.Visible ? "Regeln zuklappen" : "Regeln einstellen"; }, 14);
        var g = new GfxRow(set, k => OnGfx(k)); gfx.Add(g);
        song = Kit.Button("", () => OnMusic()); song.SizeFlagsHorizontal = SizeFlags.ShrinkBegin; var title = Kit.Label("Farbschlacht", 60, white, Kit.Big); title.AddThemeColorOverride("font_shadow_color", Kit.Ink); title.AddThemeConstantOverride("shadow_offset_x", 0); title.AddThemeConstantOverride("shadow_offset_y", 5);
        camp = Kit.Button("", () => OnCamp()); camp.CustomMinimumSize = new(0, 70); campNote = Kit.Label("", 14); var cb = Kit.V(0, Kit.Label("Einführungskampagne", 21, null, Kit.Big), campNote); cb.Alignment = BoxContainer.AlignmentMode.Center; camp.AddChild(Kit.Full(Kit.Pad(cb, 16, 4))); Kit.Paint(camp, new("ffc414"), Kit.Ink);
        var all = Kit.V(14, title, Kit.Label("Deine Spur ist Straße, Vorrat und Schwachstelle zugleich. Bring Farbe in die weiße Stadt und lass dir den Rückweg nicht abschneiden.", 16, white, Kit.Text, true), camp,
            Kit.V(6, Head("Mit Freunden spielen"), Kit.H(10, Kit.Label("Dein Name", 16, white), name), roomOff, roomOn, msg), Kit.V(6, Head("Karte"), mr, mapNote), Kit.V(6, Head("Dein Team"), tr), Kit.V(6, Head("Deine Schnecke"), rr), Kit.V(6, Head("Grafik"), g), Kit.V(6, Head("Musik"), song), fold, list);
        var scroll = new ScrollContainer { HorizontalScrollMode = ScrollContainer.ScrollMode.Disabled, SizeFlagsVertical = SizeFlags.ExpandFill }; scroll.AddChild(Kit.Wide(Kit.Pad(all, 6, 4)));
        start = Kit.Button("Allein spielen", () => OnStart(), 22, true); var left = Kit.V(12, scroll, Kit.H(12, Kit.Wide(start), Kit.Button("Spiel beenden", () => OnQuit())));
        var p = Kit.Panel(Kit.Box(Kit.Sea, 0, 0, 30, 22), left); p.MouseFilter = MouseFilterEnum.Stop; p.AnchorBottom = 1; p.OffsetRight = 580; AddChild(p);
        // Anleitung
        var how = Kit.V(7, Kit.Label("So geht’s", 24, null, Kit.Big)); foreach (string s in new[] {
            "[k]W[/k] [k]A[/k] [k]S[/k] [k]D[/k] kriechen, auch Wände hoch und kopfüber. Die Maus dreht die Kamera.", "[k]Leertaste[/k] halten, um am Ziel oder bei Mitspielerinnen Farbe abzugeben.", "[k]Umschalt[/k] halten malt den Weg dicker. Blasse Wege sind schwach, kräftige halten mehr aus, dunkle am meisten.",
            "Eure drei Kuppeln tragen eure Fahne und stehen bei den anderen Teams. Türme und Brücken führen über deren Wege hinweg.", "Ganz unten liegen Perlmuscheln an Tunneln, Grotten und Sandbänken. Die Flut überspült alles dort: Wer unten bleibt, verliert seine Farbe und fliegt mit der Möwe heim.", "Farbbomben tauchen immer wieder woanders auf. Wer den letzten Rest einfüllt, färbt den ganzen Umkreis.",
            "[k]Q[/k] ruft Hilfe, wenn du festsitzt. [k]R[/k] bringt dich langsam zur Basis zurück.", "Im Finale füllen eure Punkte den Leuchtturm vor. Dann zählt nur noch: Wer ihn zuerst voll hat, gewinnt.", "[k]M[/k] Stadt von oben, [k]J[/k] Musik, [k]N[/k] Ton aus und an, [k]F[/k] Messanzeige, [k]F11[/k] Vollbild." }) how.AddChild(Kit.Rich(s, 15, Kit.Ink, true));
        cost = Kit.Label("", 15, null, null, true); how.AddChild(new HSeparator()); how.AddChild(cost); var hp = Kit.Pin(Kit.Panel(Kit.Box(white, 3, 20, 20, 14), how), 1, 1, -20, -20); hp.CustomMinimumSize = new(470, 0); AddChild(hp); Repaint();
    }
    void Repaint()
    {
        for (int i = 0; i < 4; i++) { Kit.Paint(teams[i], Mats.Col[i], Kit.Ink, set.Team == i); bool on = Data.Roles[i].Key == set.Role; Kit.Paint(roles[i], on ? Kit.Ink : Colors.White, Kit.Ink, on); foreach (var l in roles[i].FindChildren("*", "Label", true, false)) ((Label)l).AddThemeColorOverride("font_color", on ? Colors.White : Kit.Ink); }
        for (int i = 0; i < maps.Count; i++) { bool on = MapInfo.All[i].Id == set.Map; Kit.Paint(maps[i], on ? Kit.Ink : Colors.White, Kit.Ink, on); foreach (var l in maps[i].FindChildren("*", "Label", true, false)) ((Label)l).AddThemeColorOverride("font_color", on ? Colors.White : Kit.Ink); }
        foreach (var s in Settings.Sliders) sl[s.key].l.Text = set.V[s.key].ToString("0.##", System.Globalization.CultureInfo.GetCultureInfo("de-DE")); foreach (var g in gfx) g.Repaint();
        cost.Text = $"Eigene Spur: gratis und schnell. Weißer Boden: 1 Farbe pro Schritt. Fremde Farbe sperrt den Weg: Durch kommst du nur, wenn du sie übermalst, je nach Dicke für {set.V["o1"]}, {set.V["o2"]} oder {set.V["o3"]} Farbe pro Schritt.";
    }
    public void Refresh() => Repaint();
    public void CampText(string t, bool on) { campNote.Text = t; camp.Disabled = !on; }
    public void SongText(string t) => song.Text = t;
    public void Say(string t) { msg.Text = t; msg.Visible = t != ""; }
    public void StartText(string t) { if (start.Text != t) start.Text = t; }
    public void Room(string c, bool busy) { roomOff.Visible = c == null && !busy; roomOn.Visible = mapNote.Visible = c != null; code.Text = c ?? ""; if (c == null) shown = null; }
    string shown;
    public void Who(List<Player> l)
    {
        string k = string.Join("|", l); if (k == shown) return; shown = k; foreach (var c in who.GetChildren()) c.QueueFree();
        foreach (var p in l) { var b = Kit.Panel(Kit.Box(Mats.Col[p.Team], 3, 12, 10, 2), Kit.Label($"{p.Name}{(p.Me ? " (du)" : "")}, {Data.Roles[p.Role].Name}{(p.Away ? ", abwesend" : p.Playing ? ", spielt" : "")}", 15)); if (p.Away) b.Modulate = new(1, 1, 1, 0.55f); who.AddChild(b); }
    }
}

public sealed partial class GfxRow : HBoxContainer
{
    static readonly (string k, string n)[] L = { ("auto", "Automatisch"), ("hoch", "Hoch"), ("mittel", "Mittel"), ("niedrig", "Niedrig"), ("sparsam", "Sparsam") }; readonly List<Button> b = new(); readonly Settings set;
    public GfxRow() { } public GfxRow(Settings s, Action<string> pick) { set = s; AddThemeConstantOverride("separation", 8); foreach (var (k, n) in L) { var x = Kit.Wide(Kit.Button(n, () => { s.Gfx = k; s.Save(); pick(k); Repaint(); }, 14)); b.Add(x); AddChild(x); } Repaint(); }
    public void Repaint() { for (int i = 0; i < b.Count; i++) { bool on = set.Gfx == L[i].k; Kit.Paint(b[i], on ? Kit.Ink : Colors.White, on ? Colors.White : Kit.Ink, on); } }
}
