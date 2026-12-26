// Farbschlacht: alle Töne werden beim ersten Gebrauch berechnet, es gibt keine Klangdateien
using System;
using System.Collections.Generic;
using Godot;

namespace Farbschlacht.Ui;

public sealed partial class Sound : Node
{
    const int RATE = 32000; readonly Dictionary<(int, int, char, int), AudioStreamWav> made = new(); readonly List<AudioStreamPlayer> pool = new(); readonly List<(double at, Action play)> later = new(); int next; double time; public bool Mute;
    public override void _Ready() { for (int i = 0; i < 16; i++) { var p = new AudioStreamPlayer(); AddChild(p); pool.Add(p); } }
    public override void _Process(double dt) { time += dt; for (int i = later.Count - 1; i >= 0; i--) if (later[i].at <= time) { var p = later[i].play; later.RemoveAt(i); p(); } }
    /// <summary>f: Tonhöhe, d: Dauer, v: Lautstärke, wave: s Sinus, q Rechteck, t Dreieck, z Sägezahn, to: Tonhöhe am Ende.</summary>
    public void Play(double f, double d = 0.12, double v = 0.12, char wave = 's', double to = 0, double delay = 0)
    {
        if (Mute) return; if (delay > 0) { later.Add((time + delay, () => Play(f, d, v, wave, to))); return; } if (to == 0) to = f;
        int fq = (int)Math.Round(f / 10) * 10; var key = (fq, (int)(d * 1000), wave, (int)Math.Round(to / 10) * 10); if (!made.TryGetValue(key, out var s)) { if (made.Count > 300) made.Clear(); made[key] = s = Make(key.Item1, d, wave, Math.Max(20, key.Item4)); }
        var p = pool[next = (next + 1) % pool.Count]; p.Stream = s; p.VolumeDb = Mathf.LinearToDb((float)v); p.Play();
    }
    static AudioStreamWav Make(double f, double d, char wave, double to)
    {
        int n = (int)(RATE * (d + 0.01)); var b = new byte[n * 2]; double ph = 0;
        for (int i = 0; i < n; i++)
        {
            double t = (double)i / RATE, q = f * Math.Pow(to / f, Math.Min(1, t / d)); ph += q / RATE; double x = ph - Math.Floor(ph), y = wave == 's' ? Math.Sin(x * Math.Tau) : wave == 'q' ? x < 0.5 ? 1 : -1 : wave == 't' ? 4 * Math.Abs(x - 0.5) - 1 : 2 * x - 1;
            double g = t < 0.008 ? t / 0.008 : Math.Pow(0.001, (t - 0.008) / (d - 0.008)); short o = (short)(y * g * 30000); b[i * 2] = (byte)o; b[i * 2 + 1] = (byte)(o >> 8);
        }
        return new AudioStreamWav { Format = AudioStreamWav.FormatEnum.Format16Bits, MixRate = RATE, Data = b };
    }
    public void Tune(double v, char wave, params int[] notes) { for (int i = 0; i < notes.Length; i++) { double f = 262 * Math.Pow(2, notes[i] / 12.0); Play(f, 0.28, v, wave, f, i * 0.11); } }
}
