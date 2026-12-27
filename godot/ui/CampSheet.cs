// Farbschlacht: Levelauswahl und Ergebnis der Einführungskampagne
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Sim;

namespace Farbschlacht.Ui;

/// <summary>Fortschritt: je Level drei Sterne (geschafft, alle Perlen, Farbe oder Zeit) und der beste Wert.</summary>
public sealed class Progress
{
    const string FILE = "user://kampagne.cfg"; readonly ConfigFile c = new();
    public Progress() { c.Load(FILE); }
    public bool[] Stars(string id) { int m = (int)c.GetValue(id, "sterne", 0); return new[] { (m & 1) != 0, (m & 2) != 0, (m & 4) != 0 }; }
    public double Best(string id) => (double)c.GetValue(id, "bestwert", double.PositiveInfinity);
    public void Add(string id, bool[] s, double v) { int m = (int)c.GetValue(id, "sterne", 0); for (int i = 0; i < 3; i++) if (s[i]) m |= 1 << i; c.SetValue(id, "sterne", m); c.SetValue(id, "bestwert", Math.Min(v, Best(id))); c.Save(FILE); }
    public int Sum => Level.All.Sum(l => Stars(l.Id).Count(x => x));
    public int Next { get { int i = Array.FindIndex(Level.All, l => !Stars(l.Id)[0]); return Math.Max(0, i); } }
    public string Note => Sum == 0 ? "Neun Kletterlevel erklären dir Schnecken und Regeln." : $"{Sum} von {Level.All.Length * 3} Sternen. Weiter mit: {Level.All[Next].Title}";
}

/// <summary>Reihe aus gezeichneten Sternen, die Schriften enthalten keine.</summary>
public sealed partial class Stars : Control
{
    readonly bool[] on; readonly float r; readonly float gap; bool dark; double t = 99;
    public Stars() { } public Stars(bool[] s, float radius, float space = 6) { on = s; r = radius; gap = space; MouseFilter = MouseFilterEnum.Ignore; CustomMinimumSize = new(s.Length * (2 * r + gap) - gap, 2 * r); SizeFlagsVertical = SizeFlags.ShrinkCenter; }
    public void Dark(bool d) { dark = d; QueueRedraw(); }
    /// <summary>Die Sterne springen nacheinander auf.</summary>
    public Stars Grow(double delay = 0) { t = -delay; return this; }
    public override void _Process(double dt) { if (t >= 9) return; t += dt; if (t > 2) t = 99; QueueRedraw(); }
    public override void _Draw()
    {
        for (int i = 0; i < on.Length; i++)
        {
            float k = on[i] ? (float)Math.Clamp((t - i * 0.25) / 0.4, 0, 1) : 1; k = k < 0.7f ? k / 0.7f * 1.2f : 1.2f - (k - 0.7f) / 0.3f * 0.2f; if (k < 0.02f) continue; var m = new Vector2(r + i * (2 * r + gap), r); var p = new Vector2[11];
            for (int j = 0; j < 11; j++) { float a = -Mathf.Pi / 2 + j * Mathf.Pi / 5, q = (j % 2 == 0 ? 0.94f : 0.42f) * r * k; p[j] = m + new Vector2(Mathf.Cos(a), Mathf.Sin(a)) * q; }
            DrawColoredPolygon(p[..10], on[i] ? new("ffb800") : dark ? new("4a5a86") : new("d3dcea")); if (on[i]) DrawPolyline(p, Kit.Ink, Math.Max(1, r / 12), true);
        }
    }
}

public sealed partial class CampSheet : VBoxContainer
{
    readonly Progress done; readonly Action<int, string> go; int pick; string role = "all"; Label sum, title, text, who; VBoxContainer goals; HBoxContainer roles; GridContainer grid; readonly List<Button> cards = new(), rb = new(); readonly List<Stars> rows = new();
    public CampSheet() { }
    public CampSheet(Progress p, Action<int, string> start, Action close)
    {
        done = p; go = start; AddThemeConstantOverride("separation", 14); CustomMinimumSize = new(980, 0); sum = Kit.Label("", 16); AddChild(Kit.H(18, Kit.Wide(Kit.Label("Einführungskampagne", 34, null, Kit.Big)), sum, Kit.Button("Zurück", close)));
        grid = new GridContainer { Columns = 3 }; grid.AddThemeConstantOverride("h_separation", 10); grid.AddThemeConstantOverride("v_separation", 10); AddChild(grid);
        for (int i = 0; i < Level.All.Length; i++)
        {
            int k = i; var l = Level.All[i]; var b = Kit.Wide(Kit.Button("", () => Show(k))); b.CustomMinimumSize = new(0, 92); var n = Kit.Label((i + 1).ToString(), 30, Kit.Sea, Kit.Big); n.CustomMinimumSize = new(26, 0); n.HorizontalAlignment = HorizontalAlignment.Center;
            var s = new Stars(done.Stars(l.Id), 9, 4) { SizeFlagsHorizontal = SizeFlags.ShrinkBegin }; rows.Add(s); var v = Kit.Wide(Kit.V(2, Kit.Label(l.Title, 18, null, Kit.Big), Kit.Label(l.Learn, 14, null, Kit.Text), s)); v.Alignment = AlignmentMode.Center; b.AddChild(Kit.Full(Kit.Pad(Kit.H(12, n, v), 14, 4))); cards.Add(b); grid.AddChild(b);
        }
        AddChild(new HSeparator()); title = Kit.Label("", 24, null, Kit.Big); text = Kit.Label("", 16, null, Kit.Text, true); who = Kit.Label("", 16, null, Kit.Text); goals = Kit.V(3); roles = Kit.H(8); var start_ = Kit.Button("Los geht’s", () => go(pick, role), 22, true); start_.SizeFlagsVertical = SizeFlags.ShrinkEnd; start_.CustomMinimumSize = new(210, 58);
        AddChild(Kit.H(24, Kit.Wide(Kit.V(5, title, text, who, goals)), start_)); foreach (var r in Data.Roles) { var b = Kit.Wide(Kit.Button(r.Name, () => { role = r.Key; Paint(); })); rb.Add(b); roles.AddChild(b); } AddChild(roles);
    }
    public void Show(int i) { pick = i; Paint(); }
    void Paint()
    {
        var L = Level.All[pick]; int next = done.Next; sum.Text = $"{done.Sum} von {Level.All.Length * 3} Sternen";
        for (int i = 0; i < cards.Count; i++)
        {
            bool on = i == pick; Kit.Paint(cards[i], on ? Kit.Ink : i == next ? new("fff1c2") : Colors.White, Kit.Ink); var c = cards[i].FindChildren("*", "Label", true, false); foreach (var l in c) ((Label)l).AddThemeColorOverride("font_color", on ? Colors.White : Kit.Ink); ((Label)c[0]).AddThemeColorOverride("font_color", on ? new("ffc414") : Kit.Sea);
            var old = rows[i]; var s = new Stars(done.Stars(Level.All[i].Id), 9, 4) { SizeFlagsHorizontal = SizeFlags.ShrinkBegin }; s.Dark(on); old.GetParent().AddChild(s); old.GetParent().RemoveChild(old); old.QueueFree(); rows[i] = s;
        }
        title.Text = L.Title; text.Text = L.Text; who.Text = L.Role != "" ? $"Du spielst die {Data.Roles[Data.RoleIndex(L.Role)].Name}." : "Wähle deine Schnecke:"; roles.Modulate = new(1, 1, 1, L.Role == "" ? 1 : 0); foreach (var b in rb) b.Disabled = L.Role != ""; for (int i = 0; i < rb.Count; i++) { bool on = Data.Roles[i].Key == role; Kit.Paint(rb[i], on ? Kit.Ink : Colors.White, on ? Colors.White : Kit.Ink); }
        foreach (var c in goals.GetChildren()) c.QueueFree(); var have = done.Stars(L.Id); string[] w = { "Level geschafft", $"Alle {L.Pearls.Count} Perlen gefunden", L.Goal }; for (int i = 0; i < 3; i++) goals.AddChild(Kit.H(8, new Stars(new[] { have[i] }, 9), Kit.Label(w[i], 15)));
    }
}

/// <summary>Ergebnis eines Levels.</summary>
public sealed partial class CampEnd : VBoxContainer
{
    readonly Label title, note; readonly HBoxContainer row; readonly Button next;
    public CampEnd() { }
    public CampEnd(Action onNext, Action onAgain, Action onList)
    {
        AddThemeConstantOverride("separation", 14); title = Kit.Label("", 34, null, Kit.Big); note = Kit.Label("", 16, null, Kit.Text); title.HorizontalAlignment = note.HorizontalAlignment = HorizontalAlignment.Center; row = Kit.H(16); row.Alignment = AlignmentMode.Center;
        next = Kit.Button("", onNext, 22, true); foreach (var c in new Control[] { title, row, note, next, Kit.Button("Noch einmal", onAgain), Kit.Button("Alle Level", onList) }) AddChild(c);
    }
    public void Show(Campaign g, Progress done)
    {
        var L = g.L; bool last = L == Level.All[^1]; string V(double x) => L.Star == "ink" ? $"{x:0} Farbe" : Level.Clock(x); double old = done.Best(L.Id); var s = g.Stars; done.Add(L.Id, s, g.Best);
        title.Text = last ? "Der Leuchtturm strahlt!" : L.Title + " geschafft!"; foreach (var c in row.GetChildren()) c.QueueFree(); string[] t = { "Geschafft", $"{g.Gems} von {L.Pearls.Count} Perlen", $"{V(g.Best)}, Ziel {V(L.Max)}" };
        for (int i = 0; i < 3; i++) { var l = Kit.Label(t[i], 15); l.HorizontalAlignment = HorizontalAlignment.Center; l.CustomMinimumSize = new(180, 0); row.AddChild(Kit.V(6, new Stars(new[] { s[i] }, 38) { SizeFlagsHorizontal = SizeFlags.ShrinkCenter }.Grow(0.2 + i * 0.25), l)); }
        note.Text = last ? "Du kennst jetzt alles, was du für die große Partie brauchst." : old < g.Best ? $"Dein bester Wert: {V(old)}." : ""; note.Visible = note.Text != ""; next.Text = last ? "Zum Hauptmenü" : "Nächstes Level"; next.GrabFocus();
    }
}
