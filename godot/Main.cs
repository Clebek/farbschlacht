// Farbschlacht: Spielablauf, Eingabe, Raum und Ende der Partie
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using Godot;
using Farbschlacht.Net;
using Farbschlacht.Sim;
using Farbschlacht.Ui;
using Farbschlacht.View;

namespace Farbschlacht;

public sealed partial class Main : Node
{
    const double REEL = 15; static readonly Color DARK = new("24304f");
    readonly Settings set = new(); Scene view; Sound snd; Music music; MusicSheet songs; Button songBtn; bool resumeAfter; Hud hud; Menu menu; Control load, pause, end, reelBox, songBox; Label loadTxt, pauseH, pauseTxt, endTitle, endNote, winnerT, reelTxt, meter; PanelContainer winner, meterBox; Button quit; VBoxContainer endRows; Bar reelBar; GfxRow gfx;
    Game game; Film film; Match match; SocketLink link; string state = "", server; double acc, blop, boom = -99, loadT, lobbyT, roomT; bool create; readonly HashSet<Key> keys = new(); bool mouse; HashSet<int> skip = new(); readonly List<(SocketLink l, double at)> closing = new();
    Film.Player reelP; double reelWait, reelK; readonly List<EndBar> rows = new();
    static double Now => Time.GetTicksUsec() / 1000.0;

    public override void _Ready()
    {
        var args = OS.GetCmdlineUserArgs().Select(a => a.TrimStart('-').Split('=', 2)).ToDictionary(a => a[0], a => a.Length > 1 ? a[1] : ""); server = args.GetValueOrDefault("server"); set.Load();
#if DEBUG
        if (args.TryGetValue("karte", out var mk)) set.Map = MapInfo.Get(mk).Id;
#endif
        GetTree().AutoAcceptQuit = false;
        AddChild(view = new Scene()); AddChild(snd = new Sound()); AddChild(music = new Music(set.Song, set.Volume) { OnChange = MusicText }); var ui = new CanvasLayer(); AddChild(ui); var root = Kit.Full(new Control { MouseFilter = Control.MouseFilterEnum.Ignore, Theme = Kit.Theme() }); ui.AddChild(root);
        root.AddChild(hud = new Hud(view, snd)); root.AddChild(menu = new Menu(set) { OnStart = Start, OnOpen = () => Room(SocketLink.NewCode(), true), OnJoin = JoinCode, OnLeave = LeaveRoom, OnCopy = () => { DisplayServer.ClipboardSet(SocketLink.PAGE + "#" + link.Code); menu.Say("Link kopiert. Schick ihn an deine Mitspieler. Mit dem Link spielen sie im Browser, mit dem Code auch in diesem Programm."); }, OnQuit = Bye, OnGfx = Gfx, OnMap = k => { if (link != null && match != null) match.PickMap(k); set.Map = me.Map = k; ShowMap(); }, OnMusic = () => Songs(true), OnCamp = () => Levels(progress.Next) }); Sheets(root); MusicText();
        meter = Kit.Label("", 13, Colors.White, Kit.Text); meterBox = Kit.Pin(Kit.Panel(Kit.Box(Kit.Ink, 0, 10, 12, 8), meter), 1, 0, -16, 200); meterBox.Visible = false; root.AddChild(meterBox);
        RenderingServer.ViewportSetMeasureRenderTime(GetViewport().GetViewportRid(), true); if (set.Full) GetWindow().Mode = Window.ModeEnum.Fullscreen; view.SetQuality(set.Gfx); GetWindow().SizeChanged += view.Apply; ToMenu();
        if (args.TryGetValue("raum", out var c)) Room(SocketLink.CleanCode(c), true);
#if DEBUG
        GD.Print($"Bereit nach {Time.GetTicksMsec()} ms"); if (args.TryGetValue("probe", out var pr)) AddChild(new Probe(this, pr, args));
#endif
    }
    void Gfx(string k) { view.SetQuality(k); menu.Refresh(); gfx.Repaint(); }
    void MusicText() { if (songs == null) return; menu.SongText(songBtn.Text = snd.Mute ? "Ton ist aus" : "Musik: " + Music.Title(music.Pick)); songs.Repaint(); }
    void Songs(bool on) // aus dem laufenden Spiel heraus hält die Auswahl die Partie an wie die Pause
    {
        if (on == songBox.Visible) return; songBox.Visible = on; if (on) { resumeAfter = state == "play"; if (resumeAfter) Pause(true); songs.Repaint(); } else { bool r = resumeAfter; resumeAfter = false; if (r) Pause(false); }
    }
    void Sheets(Control root)
    {
        Control Sheet(Control c) { var bg = Kit.Full(new ColorRect { Color = new(0.04f, 0.47f, 0.72f, 0.69f), Visible = false }); var m = Kit.Full(new CenterContainer { MouseFilter = Control.MouseFilterEnum.Ignore }); bg.AddChild(m); m.AddChild(Kit.Panel(Kit.Box(Colors.White, 4, 24, 36, 28), c)); root.AddChild(bg); return bg; }
        Label Mid(string t, int s, Font f = null) { var l = Kit.Label(t, s, null, f); l.HorizontalAlignment = HorizontalAlignment.Center; return l; }
        load = Sheet(Kit.V(14, Mid("Du steigst ein …", 34, Kit.Big), loadTxt = Mid("Die bemalte Stadt wird übertragen.", 16, Kit.Text), Kit.Button("Abbrechen", ToMenu)));
        gfx = new GfxRow(set, Gfx); pause = Sheet(Kit.V(14, pauseH = Mid("Pause", 34, Kit.Big), pauseTxt = Mid("Die Partie läuft für die anderen weiter.", 16, Kit.Text), Mid("Grafik", 16), gfx, songBtn = Kit.Button("", () => Songs(true)), Kit.Button("Weiter", () => Pause(false), 22, true), redo = Kit.Button("Level neu starten", Again), quit = Kit.Button("Partie beenden", () => { if (camp != null) Levels(campAt); else ToMenu(); })));
        endTitle = Mid("", 34, Kit.Big); endRows = Kit.V(6); endNote = Mid("", 16, Kit.Text); var eb = Kit.H(12, Kit.Button("Weiter", ToMenu, 22, true), Kit.Button("Zeitraffer noch einmal", Roll)); eb.Alignment = BoxContainer.AlignmentMode.Center;
        end = Kit.Pin(Kit.Panel(Kit.Box(Colors.White, 4, 24, 26, 18), Kit.V(12, endTitle, endRows, endNote, eb)), 0.5f, 1, 0, -28); end.CustomMinimumSize = new(720, 0); end.Visible = false; root.AddChild(end);
        winnerT = Mid("", 54, Kit.Big); winner = Kit.Pin(Kit.Panel(Kit.Box(Colors.White, 4, 22, 34, 12), winnerT), 0.5f, 0, 0, 100); winner.GrowVertical = Control.GrowDirection.End; winner.Visible = false; root.AddChild(winner);
        reelTxt = Kit.Label("", 16); reelTxt.HorizontalAlignment = HorizontalAlignment.Right; reelBar = new Bar(18, 2, 8); reelBar.SizeFlagsVertical = Control.SizeFlags.ShrinkCenter; reelBox = Kit.Pin(Kit.Panel(Kit.Box(Colors.White, 3, 18, 18, 12), Kit.V(8, Kit.H(16, Kit.Wide(Kit.Label("So wurde die Insel bunt", 22, null, Kit.Big)), reelTxt), Kit.H(16, reelBar, Kit.Button("Überspringen", Results)))), 0.5f, 1, 0, -22); reelBox.CustomMinimumSize = new(640, 0); reelBox.Visible = false; root.AddChild(reelBox);
        CampSheets(Sheet); songBox = Sheet(songs = new MusicSheet(set, music, () => Songs(false)));
    }
    void Show(string s) { state = s; if (s == "play") { resumeAfter = false; songBox.Visible = false; } menu.Visible = s == "menu"; hud.Visible = s is "play" or "pause"; pause.Visible = s == "pause"; load.Visible = s == "load"; if (s != "end") { end.Visible = winner.Visible = reelBox.Visible = false; campEndBox.Visible = false; reelP = null; reelWait = 0; } if (s != "menu") campBox.Visible = false; if (s == "menu") menu.CampText(link == null ? progress.Note : "Allein spielbar, sobald du den Raum verlässt.", link == null); Input.MouseMode = s == "play" ? Input.MouseModeEnum.Captured : Input.MouseModeEnum.Visible; if (s != "play") { keys.Clear(); mouse = false; } GetViewport().GuiReleaseFocus(); }

    // ---------- Start, Pause, Ende ----------
    bool Shared => link != null && link.Peers.Count > 0;
    void Use(Game g) { camp = null; game = g; hud.Game = g; hud.Match = match; hud.Link = link; view.Load(g); }
    readonly Me me = new(); void Mine() { me.Name = set.Name; me.Team = set.Team; me.Role = set.Role; me.Map = set.Map; }
    void ShowMap() { set.Save(); menu.Refresh(); if (state == "menu" && game.W.Map.Id != set.Map) Demo(); } // die gewählte Karte dreht sich hinter dem Menü
    void NewMatch()
    {
        Mine(); var m = match = new Match((ILink)link ?? new Solo(), me, () => Now); m.OnSeat = (s, nameOnly) => { if (m != match || view.Game != m.Game || m.Game == null) return; if (!nameOnly) view.Redo(s); if (s == m.Game.Human) view.Snap = true; if (state != "menu") hud.Build(); };
    }
    void Record(bool late) { film = new Film(game, late); match.Film = film; }
    void Start()
    {
        Mine(); if (link != null && match.Running() is { } r) { Enter(r); return; } if (match == null) NewMatch(); var g = match.Start(set.Rules()); Use(g); Record(false); Begin();
    }
    void Enter((string, JsonObject h) r) { Mine(); Use(match.Join(r)); Record(true); skip.Add(match.G); view.Mode = "orbit"; loadT = 0; Show("load"); }
    void Begin() { boom = -99; blop = 0; if (match != null) skip.Add(match.G); view.Mode = "play"; view.Snap = true; view.Up = Vector3.Up; var h = game.Human.H; view.Fwd = Math.Abs(h[1]) > 0.9 ? Vector3.Right : new((float)h[0], (float)h[1], (float)h[2]); view.Pitch = 0.5f; Show("play"); hud.Begin(); }
    void Pause(bool on) { if (on && state == "play") { bool s = Shared; pauseH.Text = s ? "Menü" : "Pause"; pauseTxt.Visible = s; redo.Visible = camp != null; quit.Text = camp != null ? "Zur Levelauswahl" : s ? "Partie verlassen" : "Partie beenden"; Show("pause"); } else if (!on && state == "pause") Show("play"); }
    void ToMenu() { if (match?.Game != null) match.Leave(); if (link == null) match = null; film = null; Show("menu"); Demo(); lobbyT = 0; }
    void Demo() { acc = 0; Use(new Game(7, (int)(DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() % 1000000), -1, "all", set.Rules())); }
    void Bye() { if (link != null) { if (match?.Game != null) match.Leave(); for (int i = 0; i < 10; i++) { link.Poll(); OS.DelayMsec(10); } link.Close(); } GetTree().Quit(); }

    // ---------- Raum ----------
    static string Why(string e) => e switch { "nobody" => "Diesen Raum gibt es nicht. Stimmt der Code?", "full" => "Der Raum ist voll.", _ => "Der Spielserver ist gerade nicht erreichbar. Versuch es gleich noch einmal." };
    void JoinCode(string t) { string c = SocketLink.CleanCode(t); if (c.Length < 5) menu.Say("Der Code hat fünf Zeichen."); else Room(c, false); }
    void Room(string code, bool make) { campBox.Visible = false; if (link != null) LeaveRoom(); link = new SocketLink(server, code, make); create = make; match = null; skip = new(); roomT = 0; lobbyT = 0; menu.Say("Verbinde …"); menu.Room(null, true); menu.CampText("Allein spielbar, sobald du den Raum verlässt.", false); }
    void LeaveRoom() { if (match?.Game != null) match.Leave(); if (link != null) closing.Add((link, Now + 300)); link = null; match = null; menu.Room(null, false); menu.Say(""); menu.StartText("Allein spielen"); menu.CampText(progress.Note, true); }
    void Lobby(double dt) // Liste der Anwesenden; beginnt jemand eine Partie, geht es für alle los
    {
        if (link == null) return; if (link.Error != null) { string e = link.Error; LeaveRoom(); menu.Say(Why(e)); return; }
        if (match == null) { if (!link.Entered) return; NewMatch(); match.MapN = create ? 1 : 0; match.Push(); menu.Say(""); menu.Room(link.Code, false); }
        Mine(); roomT += dt; if ((lobbyT -= dt) > 0) return; lobbyT = 0.2; if (match.AgreeMap()) { set.Map = me.Map; ShowMap(); } var r = match.Running(); menu.StartText(r == null ? "Partie starten" : "Einsteigen"); if (r is { } q) { int g = J.I(q.h["g"]); if (roomT < 2) skip.Add(g); else if (!skip.Contains(g)) { Enter(q); return; } } menu.Who(match.Players());
    }

    // ---------- Sieg, Zeitraffer, Endstand ----------
    void Finish()
    {
        Show("end"); view.Mode = "end"; view.Over = 0; var o = game.Ranking(); var L = game.W.Goals[0]; double full = game.Need(L); int t = game.Human.Team; endTitle.Text = o[0] == t ? "Gewonnen! Die Stadt leuchtet." : $"Team {Data.Teams[o[0]]} gewinnt.";
        foreach (var c in endRows.GetChildren()) c.QueueFree(); rows.Clear();
        foreach (int i in o) { double all = Math.Min(1, L.Amt[i] / full); var n = Kit.Label(Data.Teams[i], 18, null, Kit.Big); n.CustomMinimumSize = new(70, 0); var b = new EndBar(game.Start(i) / full, all, game.Score[i], Mats.Col[i]); var p = Kit.Label($"{Math.Floor(all * 100 + 0.01)} %", 16); p.CustomMinimumSize = new(56, 0); p.HorizontalAlignment = HorizontalAlignment.Right; endRows.AddChild(Kit.H(12, n, b, p)); rows.Add(b); }
        PanelContainer Dot(Color c, int line) { var x = Kit.Box(c, 0, 4, 0, 0); x.BorderWidthRight = line; var d = Kit.Panel(x); d.CustomMinimumSize = new(18, 14); d.SizeFlagsVertical = Control.SizeFlags.ShrinkCenter; return d; }
        var key = Kit.H(7, Dot(new("cdd3e0"), 4), Kit.Label("Start mit den Punkten", 15, null, Kit.Text), new Control { CustomMinimumSize = new(8, 0) }, Dot(new("5d6a8c"), 0), Kit.Label("Im Finale eingefüllt", 15, null, Kit.Text)); key.Alignment = BoxContainer.AlignmentMode.Center; endRows.AddChild(key);
        endNote.Text = $"Koop-Events geschafft: {game.StCoop} von 2. Rettungen: {game.StRescue}. Vom Regen abgewaschen: {Math.Round(game.StWashed)} Felder."; snd.Tune(0.1, 't', o[0] == t ? new[] { 0, 4, 7, 12, 16 } : new[] { 7, 4, 0 });
        winnerT.Text = endTitle.Text; winner.AddThemeStyleboxOverride("panel", Kit.Box(Mats.Col[o[0]], 4, 22, 34, 12)); winner.Visible = true; winner.ResetSize(); reelWait = 3.2; reelP = null;
    }
    void Roll() { winner.Visible = end.Visible = false; film.Tick(true); reelP = film.Play(); reelK = 0; view.StartFilm(reelP); reelBox.Visible = true; }
    void Results() { reelP = null; reelBox.Visible = winner.Visible = false; view.StopFilm(); view.Mode = "end"; view.Over = 0.6f; end.Visible = true; end.ResetSize(); foreach (var b in rows) b.Grow(); }
    void Reel(double dt)
    {
        if (reelWait > 0) { if ((reelWait -= dt) <= 0) Roll(); return; } if (reelP == null) return;
        reelK += dt; if (view.ShowFilm((int)Math.Ceiling(Math.Min(1, reelK / REEL) * reelP.Length)) is { } s) { reelTxt.Text = $"{(int)s.T / 60}:{(int)s.T % 60:00}   {(s.Pi >= 0 && s.Pi < Data.Phases.Length ? Data.Phases[s.Pi].Title : "Geschafft!")}"; double all = Math.Max(1, s.C.Sum()); reelBar.Begin(); for (int i = 0; i < 4; i++) reelBar.Add(s.C[i] / all, Mats.Col[i]); reelBar.End(); }
        if (reelK > REEL + 2) Results();
    }

    // ---------- Eingabe ----------
    public override void _Input(InputEvent e)
    {
        if (e is InputEventKey k)
        {
            var c = k.PhysicalKeycode != Key.None ? k.PhysicalKeycode : k.Keycode; if (!k.Pressed) { keys.Remove(c); return; } if (k.Echo) { if (state == "play") GetViewport().SetInputAsHandled(); return; }
            if (c == Key.F11) { set.Full = !set.Full; set.Save(); GetWindow().Mode = set.Full ? Window.ModeEnum.Fullscreen : Window.ModeEnum.Windowed; return; } if (GetViewport().GuiGetFocusOwner() is LineEdit) return;
            if (c == Key.F8 && (link == null || benchAt >= 0)) { ToggleBench(); return; } if (benchAt >= 0) return;
            if (c == Key.J && !k.CtrlPressed && !k.AltPressed && !k.MetaPressed) { Songs(!songBox.Visible); GetViewport().SetInputAsHandled(); return; } if (songBox.Visible && c == Key.Escape) { Songs(false); GetViewport().SetInputAsHandled(); return; }
            if (c == Key.N) { snd.Mute = songs.Mute = !snd.Mute; music.SetMute(snd.Mute); MusicText(); if (state != "menu") hud.Toast(snd.Mute ? "Ton aus" : "Ton an", DARK); } if (c == Key.F) { meterBox.Visible = !meterBox.Visible; ms.Clear(); js.Clear(); meterAt = 300; meter.Text = "Misst …"; }
            if (c == Key.Escape && campBox.Visible) { campBox.Visible = false; return; } if (c is Key.Escape or Key.P) { if (state == "play") Pause(true); else if (state == "pause") Pause(false); return; } if (state != "play" || k.CtrlPressed || k.AltPressed || k.MetaPressed) return; GetViewport().SetInputAsHandled(); keys.Add(c); var h = game.Human; if (h == null) return;
            if (c == Key.Q && camp == null) { if (game.W.BaseOf[h.Face] == h.Team) hud.Toast("An der Basis brauchst du keine Hilfe.", DARK); else if (h.Tank >= 6 && h.Lk) hud.Toast("Du kommst noch allein zurück.", DARK); else match.Help(); }
            if (c == Key.R && (h.Port > 0 || game.W.BaseOf[h.Face] != h.Team)) { if (camp != null) CampPort(); else match.Port(); }
            if (c is Key.M or Key.Tab) { hud.Map = !hud.Map; view.Mode = hud.Map ? "map" : "play"; view.Snap = !hud.Map; if (hud.Map) view.Orbit = (float)Math.Atan2(h.P[2] - World.MID, h.P[0] - World.MID); }
        }
        else if (state != "play") return;
        else if (e is InputEventMouseMotion mm) { if (!hud.Map) view.Look(Mathf.Clamp(mm.ScreenRelative.X, -300, 300) * 0.0026f, Mathf.Clamp(mm.ScreenRelative.Y, -300, 300) * 0.0022f); }
        else if (e is InputEventMouseButton mb) { if (mb.ButtonIndex == MouseButton.Left) mouse = mb.Pressed; else if (mb.Pressed && mb.ButtonIndex is MouseButton.WheelUp or MouseButton.WheelDown) view.Dist = Mathf.Clamp(view.Dist + (mb.ButtonIndex == MouseButton.WheelDown ? 0.7f : -0.7f), 4, 12); }
    }
    public override void _Notification(int what)
    {
        if (what == NotificationWMCloseRequest) Bye(); else if (what == NotificationApplicationFocusIn) music?.Hold(false); else if (what == NotificationApplicationFocusOut) { music?.Hold(true); keys.Clear(); mouse = false; if (state == "play") Pause(true); }
    }
    bool K(params Key[] c) => c.Any(keys.Contains);
    void Steer()
    {
        var h = game.Human; if (state != "play") { h.Wish = null; h.Act = h.Thick = false; return; } h.Wish = hud.Map ? null : view.Wish((K(Key.W, Key.Up) ? 1 : 0) - (K(Key.S, Key.Down) ? 1 : 0), (K(Key.D, Key.Right) ? 1 : 0) - (K(Key.A, Key.Left) ? 1 : 0)); h.Thick = K(Key.Shift); h.Act = K(Key.Space, Key.E) || mouse;
    }

    // ---------- Ereignisse der Partie: Töne, Spritzer, Meldungen ----------
    static Vector3 V(double[] p) => new((float)p[0], (float)p[1], (float)p[2]);
    void Events()
    {
        var G = game; var h = G.Human;
        foreach (var e in G.Events)
        {
            var S = e.S; var g = e.G; if (camp != null && CampEvent(e)) continue;
            switch (e.Type)
            {
                case "paint":
                    if (e.Over ? Random.Shared.NextDouble() < 0.35 : S == h && !e.Mine && Random.Shared.NextDouble() < 0.12) { var d = World.DIRS[G.W.Dir[S.Face]]; view.Splash(V(S.P), new(d[0], d[1], d[2]), Mats.Col[S.Team], e.Over ? 2 : 1, e.Over ? 1 : 0.6f); }
                    if (S == h && h != null && G.T - blop > 0.13) { blop = G.T; double f = 260 + 340 * (1 - S.Tank / S.Cap); if (e.Over) snd.Play(180, 0.16, 0.16, 'q', 90); else if (!e.Mine || e.Thick) snd.Play(f * (e.Thick ? 0.7 : 1), 0.09, 0.09, 's', f * 1.6); } break;
                case "score":
                    if (h == null) break; hud.PopScore(e.Team); if (e.At != null) hud.Points(e.V, e.At, e.Team); if (e.Team == h.Team && !G.Over && e.Why != "Lieferung") { hud.Toast($"{(e.V > 0 ? "+" : "")}{e.V} {e.Why}", Mats.Col[e.Team]); if (e.V > 0) snd.Tune(0.07, 't', 7, 12); } break;
                case "done":
                    view.Goals[g.Id].Bounce = 1; var c = g.Type == "amph" && g.Pair != null ? Mats.Mix[g.Pair[0]] : Mats.Col[Math.Max(0, g.Owner)]; for (int i = 0; i < 4; i++) view.Splash(new((float)g.X, (float)g.Y + 1 + i * 0.7f, (float)g.Z), Vector3.Up, g.Type == "light" ? Mats.Col[i] : c, 14, 1.7f); if (h != null && !g.Perm) hud.Toast($"{g.Name}: {(g.Owner >= 0 && g.Type == "boat" ? "geht an Team " + Data.Teams[g.Owner] : "gefüllt!")}", c); break;
            }
            if (h == null) continue;
            switch (e.Type)
            {
                case "phase": snd.Tune(0.08, e.Phase.Kind == "comp" ? 'q' : 't', e.Phase.Kind switch { "coop" => new[] { 0, 4, 7, 11 }, "comp" => new[] { 0, 1, 0, 6 }, "rain" => new[] { 7, 3, 0 }, "heat" => new[] { 12, 11, 7, 11 }, _ => new[] { 0, 7 } }); if (e.Phase.Id is "storm" or "flip") view.Shake = 1; hud.PopEvent(); break;
                case "soon": snd.Tune(0.09, 'q', 12, 7, 12, 7); if (G.Alarm == null) hud.Toast($"Gleich: {e.Phase.Title}", DARK, 6); break;
                case "result": hud.Toast(e.Text, e.Ok ? new("1c9a55") : DARK, 7); break;
                case "distress": if (S == h) { snd.Play(700, 0.25, 0.12, 'q', 1100); snd.Play(700, 0.25, 0.12, 'q', 1100, 0.3); } else if (S.Team == h.Team && G.T - S.Told >= 15) { S.Told = G.T; hud.Toast($"{S.Name} sitzt fest und ruft um Hilfe!", Mats.Col[h.Team]); snd.Play(600, 0.2, 0.07, 'q', 900); } break;
                case "swept": view.Splash(V(S.P), Vector3.Up, new("bfeaff"), 18, 1.5f); if (S == h) { hud.Toast("Weggespült! Deine Farbe ist verloren.", new("0a6fae"), 6); snd.Play(500, 0.7, 0.14, 's', 90); for (int i = 0; i < 3; i++) snd.Play(1250, 0.22, 0.07, 'z', 820, 2.4 + i * 0.3); } else if (S.Team == h.Team) hud.Toast($"{S.Name} wurde weggespült.", Mats.Col[h.Team]); break;
                case "bomb": snd.Play(1100, 0.5, M.Hypot(g.X - h.P[0], g.Z - h.P[2]) < 25 ? 0.07 : 0.03, 's', 240); if (G.T - boom >= 40) { boom = G.T; hud.Toast("Eine Farbbombe ist aufgetaucht!", DARK); } break;
                case "burst": if (g.Type != "bomb") break; double d = M.Hypot(g.X - h.P[0], g.Y - h.P[1], g.Z - h.P[2]), v = Math.Max(0.03, 0.22 * (1 - d / 40)); for (int i = 0; i < 4; i++) view.Splash(new((float)g.X, (float)g.Y + 0.6f + i * 0.4f, (float)g.Z), Vector3.Up, Mats.Col[e.Team], 22, 2.6f); snd.Play(130, 0.7, v, 'q', 30); snd.Play(320, 0.35, v, 'z', 60); if (d < 16) view.Shake = 1.2f; if (d < 25 || e.Team == h.Team) hud.Toast($"Team {Data.Teams[e.Team]} hat eine Farbbombe gezündet!", Mats.Col[e.Team]); break;
                case "rescued": if (e.M == h) hud.Toast($"{S.Name} hat dich gerettet!", Mats.Col[h.Team]); break;
                case "full": if (S == h) snd.Play(500, 0.15, 0.08, 's', 900); break;
                case "empty" or "wall": if (S == h) snd.Play(150, 0.12, 0.1, 'q', 100); break;
                case "ported": view.Splash(V(S.P), Vector3.Up, Mats.Col[S.Team], 16, 1.4f); if (S == h) view.Snap = true; break;
            }
        }
        G.Events.Clear();
    }

    // ---------- Schleife ----------
    public override void _Process(double raw) { if (Bench(raw)) return; double a = Now; Frame(Math.Min(0.05, raw), Math.Min(0.1, raw)); if (raw < 0.4) { double gpu = RenderingServer.ViewportGetMeasuredRenderTimeGpu(GetViewport().GetViewportRid()); view.TuneSpeed((float)raw * 1000, gpu); Meter(raw * 1000, Now - a, gpu); } }
    public void Frame(double dt, double raw)
    {
        link?.Poll(); for (int i = closing.Count - 1; i >= 0; i--) { closing[i].l.Poll(); if (Now > closing[i].at) { closing[i].l.Close(); closing.RemoveAt(i); } }
        if (state == "pause" && !Shared) { if (link != null && (match.SendT -= dt) <= 0) { match.SendT = 0.1; match.Push(); } return; }
        if (state == "menu") { if (!game.Over) { acc = Math.Min(acc + dt, 0.1); while (acc >= 1 / 60.0 && !game.Over) { acc -= 1 / 60.0; game.Mark(); game.Step(1 / 60.0); } } match?.Step(raw); Lobby(dt); if (state != "menu") return; }
        else
        {
            if (game.Human != null && state != "load" && !game.Over) Steer(); if (camp != null) CampStep(raw); else match.Step(raw); if (match?.Moved is { } mv) { Enter(mv); return; }
            if (state == "load") { loadT += dt; if (match.Synced) Begin(); else if (loadT > 15 || game.Over) { ToMenu(); menu.Say("Einsteigen hat nicht geklappt. Vielleicht ist kein Platz mehr frei."); return; } } else if (game.Human == null) { ToMenu(); menu.Say("Dein Platz ist nicht mehr frei."); return; }
        }
        if (state == "load") game.Events.Clear(); else Events(); if (game.Over) { if (state is "play" or "pause") { if (camp != null) CampDone(); else Finish(); } else if (state == "menu") Demo(); }
        if (film != null && reelP == null) film.Tick(); if (state == "end") Reel(dt); view.Mix = game.Over || state == "load" ? 1 : state == "menu" || camp != null ? (float)(acc * 60) : match.Role == "host" ? (float)(match.Acc * 60) : 1; view.Update((float)dt); if (state is "play" or "pause") hud.Update(dt);
    }

    // ---------- Messanzeige (Taste F) ----------
    readonly List<double> ms = new(), js = new(); double meterAt;
    void Meter(double raw, double cpu, double gpu)
    {
        if (!meterBox.Visible) return; ms.Add(raw); js.Add(cpu); if (ms.Count > 300) { ms.RemoveAt(0); js.RemoveAt(0); } if ((meterAt -= raw) > 0) return; meterAt = 500; static double Top(List<double> l) => l.OrderDescending().ElementAt(l.Count / 100); var w = GetWindow().Size; float k = GetViewport().Scaling3DScale;
        meter.Text = string.Create(System.Globalization.CultureInfo.GetCultureInfo("de-DE"), $"{1000 / ms.Average():0} Bilder pro Sekunde\nBildabstand {ms.Average():0.0} ms, langsamste {Top(ms):0.0} ms\nRechnen {js.Average():0.0} ms, langsamste {Top(js):0.0} ms\nGrafikkarte {(gpu > 0 ? gpu.ToString("0.0") + " ms" : "nicht messbar")}\n{w.X * k:0} x {w.Y * k:0}, Grafik {set.Gfx}{(set.Gfx == "auto" ? " " + view.AutoStep : "")}\n{Performance.GetMonitor(Performance.Monitor.RenderTotalDrawCallsInFrame):0} Aufrufe, {Performance.GetMonitor(Performance.Monitor.RenderTotalPrimitivesInFrame) / 1000:0} Tsd. Dreiecke\n{RenderingServer.GetVideoAdapterName()}"); meterBox.ResetSize();
    }

    // ---------- Messlauf (Taste F8) ----------
    // Das Bild steht still, und jede Einstellung wird kurz gemessen. So zeigt sich auf einem fremden PC, welcher Teil bremst.
    static readonly (string name, string what)[] BENCH = { ("Hoch", "hoch"), ("Hoch, ohne Kantenglättung", "hoch-glatt"), ("Hoch, ohne Schatten", "hoch-schatten"), ("Hoch, einfache Muster", "hoch-muster"), ("Mittel", "mittel"), ("Automatik 5", "auto5"), ("Niedrig", "niedrig"), ("Niedrig, ohne Kantenglättung", "niedrig-glatt"), ("Sparsam", "sparsam"), ("Sparsam, ohne Figuren", "sparsam-figuren"), ("Sparsam, ohne Stadt", "sparsam-stadt"), ("Sparsam, winzige Auflösung", "sparsam-winzig"), ("Nur Anzeigen, ohne 3D", "sparsam-3d") };
    int benchAt = -1, benchN; double benchT, benchMs, benchGpu; readonly List<string> benchOut = new(); DisplayServer.VSyncMode vsync;
    void ToggleBench()
    {
        if (benchAt >= 0) { view.Try(""); DisplayServer.WindowSetVsyncMode(vsync); benchAt = -1; meterBox.Visible = false; if (state == "pause") pause.Visible = true; return; }
        if (state is not ("menu" or "play" or "pause")) return; if (state == "play") Pause(true); pause.Visible = false; vsync = DisplayServer.WindowGetVsyncMode(); DisplayServer.WindowSetVsyncMode(DisplayServer.VSyncMode.Disabled); benchOut.Clear(); benchAt = 0; benchT = benchMs = benchGpu = benchN = 0; meterBox.Visible = true; view.Try(BENCH[0].what); BenchText();
    }
    bool Bench(double raw)
    {
        if (benchAt < 0) return false; if (benchAt >= BENCH.Length) return true; benchT += raw; if (benchT < 0.6) return true;
        benchMs += raw * 1000; benchGpu += RenderingServer.ViewportGetMeasuredRenderTimeGpu(GetViewport().GetViewportRid()); benchN++; if (benchT < 1.8 || benchN < 5) return true;
        benchOut.Add($"{BENCH[benchAt].name}: {benchMs / benchN:0.0} ms, Grafikkarte {benchGpu / benchN:0.0} ms"); benchT = benchMs = benchGpu = benchN = 0;
        if (++benchAt < BENCH.Length) view.Try(BENCH[benchAt].what); BenchText(); return true;
    }
    void BenchText()
    {
        bool done = benchAt >= BENCH.Length; var w = GetWindow().Size; meter.Text = $"Messlauf {(done ? "fertig, F8 beendet ihn" : $"{benchAt + 1} von {BENCH.Length}, bitte warten")}\n{RenderingServer.GetVideoAdapterName()}, {RenderingServer.GetCurrentRenderingMethod()}, {w.X} x {w.Y}\n" + string.Join('\n', benchOut); meterBox.ResetSize(); if (done) GD.Print(meter.Text);
    }
}
