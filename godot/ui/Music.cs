// Farbschlacht: Hintergrundmusik und das Fenster, in dem man sie auswählt. Die Stücke berechnet musik/komponieren.js
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;

namespace Farbschlacht.Ui;

public sealed partial class Music : Node
{
    public static readonly (string key, string name, string info)[] Songs = {
        ("mix", "Abwechselnd", "Alle Stücke nacheinander"), ("polka", "Schneckenpolka", "Tuba, Klarinette und Kazoo"), ("sirtaki", "Sirtaki im Schneckentempo", "Fängt gemütlich an, wird immer schneller"), ("funk", "Schleimspur-Funk", "Slap-Bass und ein ernstes Kazoo"),
        ("calypso", "Muschel-Calypso", "Steeldrum am Strand"), ("turbo", "Turbo-Schnecke", "Verfolgungsjagd im alten Videospiel"), ("siesta", "Siesta am Hafen", "Ukulele und Pfeifen, ganz ruhig"), ("aus", "Keine Musik", "Nur die Töne des Spiels") };
    public static string Title(string key) => Songs.FirstOrDefault(s => s.key == key).name;
    const double FADE = 1.5; public string Pick { get; private set; } public string Now { get; private set; } public bool Failed { get; private set; } public Action OnChange;
    readonly AudioStreamPlayer player = new(); readonly List<string> queue = new(); string loading; bool mute, mixed; int volume; double length, level;
    public Music() { } public Music(string pick, int vol) { Pick = pick; volume = vol; }
    public override void _Ready() { AddChild(player); player.Finished += () => { if (Pick == "mix") Go(); }; Go(); }
    public void SetVolume(int v) => volume = v; public void SetMute(bool on) => mute = on;
    /// <summary>Anhalten, solange das Fenster nicht vorn ist</summary>
    public void Hold(bool on) => player.StreamPaused = on;
    public void Choose(string key) { if (key == Pick) return; Pick = key; queue.Clear(); Go(); }
    string Next() // beim ersten Mal der Reihe nach ab der Polka, danach gemischt
    {
        if (queue.Count == 0) { queue.AddRange(Songs.Select(s => s.key).Where(k => k is not ("mix" or "aus"))); if (mixed) { var q = queue.ToArray(); Random.Shared.Shuffle(q); queue.Clear(); queue.AddRange(q); if (queue[0] == Now) { queue.RemoveAt(0); queue.Add(Now); } } mixed = true; }
        string s = queue[0]; queue.RemoveAt(0); return s;
    }
    static string File(string key) => $"res://musik/{key}.ogg";
    void Go()
    {
        player.Stop(); player.Stream = null; Failed = false; Now = Pick == "aus" ? null : Pick == "mix" ? Next() : Pick; loading = Now; if (Now != null && ResourceLoader.LoadThreadedRequest(File(Now)) != Error.Ok) Fail(); OnChange?.Invoke();
    }
    void Fail() { loading = Now = null; Failed = true; GD.PushWarning("Die Musik konnte nicht geladen werden."); }
    public override void _Process(double dt)
    {
        if (loading != null) // im Hintergrund laden, damit das Bild nicht stockt; abgespielt wird gepackt aus dem Speicher
        {
            var st = ResourceLoader.LoadThreadedGetStatus(File(loading)); if (st == ResourceLoader.ThreadLoadStatus.InProgress) return;
            if (st == ResourceLoader.ThreadLoadStatus.Loaded && ResourceLoader.LoadThreadedGet(File(loading)) is AudioStreamOggVorbis s) { loading = null; s.Loop = Pick != "mix"; length = s.GetLength(); bool held = player.StreamPaused; player.Stream = s; level = -1; Level(dt); player.Play(); player.StreamPaused = held; } else { Fail(); OnChange?.Invoke(); }
        }
        if (player.Playing) Level(dt);
    }
    void Level(double dt)
    {
        double v = mute ? 0 : volume * volume / 10000.0; if (Pick == "mix") v *= Math.Clamp((length - player.GetPlaybackPosition()) / FADE, 0, 1); if (v == level) return; level = level < 0 ? v : Mathf.MoveToward(level, v, dt * 4); player.VolumeDb = (float)Mathf.LinearToDb(Math.Max(level, 0.00001));
    }
}

public sealed partial class MusicSheet : VBoxContainer
{
    readonly Settings set; readonly Music music; readonly Action done; readonly List<Button> picks = new(); Label now; public bool Mute;
    public MusicSheet() { } public MusicSheet(Settings s, Music m, Action close) { set = s; music = m; done = close; }
    public override void _Ready()
    {
        AddThemeConstantOverride("separation", 14); CustomMinimumSize = new(640, 0); Label Mid(string t, int size, Font f) { var l = Kit.Label(t, size, null, f); l.HorizontalAlignment = HorizontalAlignment.Center; return l; }
        var g = new GridContainer { Columns = 2 }; g.AddThemeConstantOverride("h_separation", 8); g.AddThemeConstantOverride("v_separation", 8);
        foreach (var (key, name, info) in Music.Songs) { var b = Kit.Wide(Kit.Button("", () => { set.Song = key; set.Save(); music.Choose(key); music.OnChange?.Invoke(); })); b.CustomMinimumSize = new(0, 58); b.AddChild(Kit.Full(Kit.Pad(Kit.V(-2, Kit.Label(name, 16, null, Kit.Black), Kit.Label(info, 13, null, Kit.Text)), 12, 6))); picks.Add(b); g.AddChild(b); }
        var pct = Kit.Label("", 16); pct.CustomMinimumSize = new(56, 0); pct.HorizontalAlignment = HorizontalAlignment.Right; var bar = Kit.Wide(new HSlider { MinValue = 0, MaxValue = 100, Step = 5, Value = set.Volume, SizeFlagsVertical = SizeFlags.ShrinkCenter }); pct.Text = set.Volume + " %";
        StyleBoxFlat Rail(Color c) => Kit.Box(c, 2, 7, 0, 6); bar.AddThemeStyleboxOverride("slider", Rail(Kit.Track)); foreach (string k in new[] { "grabber_area", "grabber_area_highlight" }) bar.AddThemeStyleboxOverride(k, Rail(new("ffc414")));
        bar.ValueChanged += v => { set.Volume = (int)v; pct.Text = set.Volume + " %"; music.SetVolume(set.Volume); set.Save(); }; now = Mid("", 15, Kit.Text);
        foreach (var c in new Control[] { Mid("Musik", 34, Kit.Big), g, Kit.H(14, Kit.Label("Lautstärke", 16), bar, pct), now, Kit.Button("Fertig", done, 22, true) }) AddChild(c); Repaint();
    }
    public void Repaint()
    {
        if (now == null) return; for (int i = 0; i < picks.Count; i++) { bool on = Music.Songs[i].key == music.Pick; Kit.Paint(picks[i], on ? Kit.Ink : Colors.White, Kit.Ink, on); foreach (var l in picks[i].FindChildren("*", "Label", true, false)) ((Label)l).AddThemeColorOverride("font_color", on ? Colors.White : Kit.Ink); }
        now.Text = Mute ? "Der Ton ist aus. N schaltet ihn wieder an." : music.Failed ? "Das Stück konnte nicht geladen werden." : music.Pick == "mix" && music.Now != null ? "Gerade läuft: " + Music.Title(music.Now) : " ";
    }
}
