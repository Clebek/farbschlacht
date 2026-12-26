// Farbschlacht: Bausteine für Menü und Anzeige im Stil der Webseite
using System;
using System.Text.RegularExpressions;
using Godot;

namespace Farbschlacht.Ui;

public static class Kit
{
    public static readonly Color Ink = new("1d2a4d"), Sea = new("0b78b8"), Soft = new("e4f3fb"), Red = new("ff3b5c"), Track = new("dbe8f3");
    public static readonly FontFile Big = GD.Load<FontFile>("res://fonts/titan-one-latin-400-normal.woff2"), Text = GD.Load<FontFile>("res://fonts/nunito-latin-600-normal.woff2"), Bold = GD.Load<FontFile>("res://fonts/nunito-latin-800-normal.woff2"), Black = GD.Load<FontFile>("res://fonts/nunito-latin-900-normal.woff2");

    public static StyleBoxFlat Box(Color bg, int border = 3, int radius = 14, float px = 12, float py = 5, Color? line = null)
    {
        var s = new StyleBoxFlat { BgColor = bg, BorderColor = line ?? Ink, ContentMarginLeft = px, ContentMarginRight = px, ContentMarginTop = py, ContentMarginBottom = py }; s.SetBorderWidthAll(border); s.SetCornerRadiusAll(radius); return s;
    }
    public static Theme Theme() { var t = new Theme { DefaultFont = Bold, DefaultFontSize = 16 }; t.SetColor("font_color", "Label", Ink); t.SetColor("default_color", "RichTextLabel", Ink); return t; }
    public static PanelContainer Panel(StyleBox s, Control child = null) { var p = new PanelContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; p.AddThemeStyleboxOverride("panel", s); if (child != null) p.AddChild(child); return p; }
    public static Label Label(string text, int size = 16, Color? c = null, Font f = null, bool wrap = false)
    {
        var l = new Label { Text = text, MouseFilter = Control.MouseFilterEnum.Ignore }; l.AddThemeFontSizeOverride("font_size", size); if (c != null) l.AddThemeColorOverride("font_color", c.Value); if (f != null) l.AddThemeFontOverride("font", f); if (wrap) { l.AutowrapMode = TextServer.AutowrapMode.WordSmart; l.CustomMinimumSize = new(40, 0); l.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; } return l;
    }
    /// <summary>Text mit [k]Taste[/k] für Tasten.</summary>
    public static string Keys(string s, bool dark) => Regex.Replace(s, @"\[k\](.*?)\[/k\]", dark ? "[bgcolor=#ffffff][color=#1d2a4d] $1 [/color][/bgcolor]" : "[bgcolor=#1d2a4d][color=#ffffff] $1 [/color][/bgcolor]");
    public static RichTextLabel Rich(string s, int size, Color c, bool wrap, bool dark = false)
    {
        var r = new RichTextLabel { BbcodeEnabled = true, FitContent = true, ScrollActive = false, MouseFilter = Control.MouseFilterEnum.Ignore, AutowrapMode = wrap ? TextServer.AutowrapMode.WordSmart : TextServer.AutowrapMode.Off, Text = Keys(s, dark) }; r.AddThemeFontSizeOverride("normal_font_size", size); r.AddThemeConstantOverride("text_highlight_h_padding", 0); r.AddThemeConstantOverride("text_highlight_v_padding", 1); r.AddThemeColorOverride("default_color", c); if (wrap) r.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; return r;
    }
    public static Button Button(string text, Action click, int size = 16, bool big = false)
    {
        var b = new Button { Text = text, CustomMinimumSize = new(0, big ? 54 : 40), FocusMode = Control.FocusModeEnum.All }; if (big) b.AddThemeFontOverride("font", Big); b.AddThemeFontSizeOverride("font_size", big ? 22 : size); Paint(b, big ? Red : Colors.White, big ? Colors.White : Ink); b.Pressed += click; return b;
    }
    public static void Paint(Button b, Color bg, Color fg, bool ring = false)
    {
        foreach (var (n, k) in new[] { ("normal", 0f), ("hover", 0.08f), ("pressed", 0.16f), ("disabled", 0f), ("hover_pressed", 0.16f) }) { var s = Box(n == "disabled" ? new Color("9fb0cc") : bg.Darkened(k), 3, 14, 14, 5); if (ring) { s.BorderColor = Colors.White; s.SetBorderWidthAll(4); } b.AddThemeStyleboxOverride(n, s); }
        var f = Box(Colors.Transparent, 4, 16, 14, 5, new Color("ff8a1f")); f.DrawCenter = false; b.AddThemeStyleboxOverride("focus", f);
        foreach (string n in new[] { "font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color", "font_disabled_color" }) b.AddThemeColorOverride(n, fg);
    }
    public static LineEdit Edit(int max, string hint, float width) { var e = new LineEdit { MaxLength = max, PlaceholderText = hint, CustomMinimumSize = new(width, 40) }; e.AddThemeStyleboxOverride("normal", Box(Colors.White)); e.AddThemeStyleboxOverride("focus", Box(Colors.White, 3, 14, 12, 5, new Color("ff8a1f"))); e.AddThemeColorOverride("font_color", Ink); e.AddThemeColorOverride("font_placeholder_color", new Color("5d6a8c")); e.AddThemeColorOverride("caret_color", Ink); return e; }
    public static T Col<T>(int gap, params Control[] c) where T : BoxContainer, new() { var b = new T { MouseFilter = Control.MouseFilterEnum.Ignore }; b.AddThemeConstantOverride("separation", gap); foreach (var x in c) b.AddChild(x); return b; }
    public static VBoxContainer V(int gap, params Control[] c) => Col<VBoxContainer>(gap, c);
    public static HBoxContainer H(int gap, params Control[] c) => Col<HBoxContainer>(gap, c);
    public static T Wide<T>(T c, float ratio = 1) where T : Control { c.SizeFlagsHorizontal = Control.SizeFlags.ExpandFill; c.SizeFlagsStretchRatio = ratio; return c; }
    public static MarginContainer Pad(Control c, int x, int y) { var m = new MarginContainer { MouseFilter = Control.MouseFilterEnum.Ignore }; foreach (string s in new[] { "left", "right" }) m.AddThemeConstantOverride("margin_" + s, x); foreach (string s in new[] { "top", "bottom" }) m.AddThemeConstantOverride("margin_" + s, y); m.AddChild(c); return m; }
    /// <summary>An einem Punkt des Fensters festmachen (0 bis 1) und von dort aus wachsen lassen.</summary>
    public static T Pin<T>(T c, float ax, float ay, float x, float y) where T : Control
    {
        c.AnchorLeft = c.AnchorRight = ax; c.AnchorTop = c.AnchorBottom = ay; c.OffsetLeft = c.OffsetRight = x; c.OffsetTop = c.OffsetBottom = y; Control.GrowDirection G(float a) => a < 0.3f ? Control.GrowDirection.End : a > 0.7f ? Control.GrowDirection.Begin : Control.GrowDirection.Both; c.GrowHorizontal = G(ax); c.GrowVertical = G(ay); return c;
    }
    public static T Full<T>(T c) where T : Control { c.SetAnchorsAndOffsetsPreset(Control.LayoutPreset.FullRect); return c; }
    public static void Pop(Control c, float from = 1.14f) { c.PivotOffset = c.Size / 2; c.Scale = Vector2.One * from; c.CreateTween().TweenProperty(c, "scale", Vector2.One, 0.3).SetTrans(Tween.TransitionType.Back).SetEase(Tween.EaseType.Out); }
}

/// <summary>Balken aus mehreren farbigen Stücken.</summary>
public sealed partial class Bar : Control
{
    readonly (float w, Color c)[] part = new (float, Color)[4]; int n; bool up; readonly StyleBoxFlat back;
    public Bar() : this(12) { }
    public Bar(float h, int border = 2, int radius = 7) { CustomMinimumSize = new(20, h); MouseFilter = MouseFilterEnum.Ignore; SizeFlagsHorizontal = SizeFlags.ExpandFill; back = Kit.Box(Kit.Track, border, radius, 0, 0); }
    public void Slim(bool on) { int b = on ? 1 : 2; if (back.BorderWidthLeft == b) return; back.SetBorderWidthAll(b); CustomMinimumSize = new(20, on ? 8 : 13); QueueRedraw(); }
    public void Clear() { if (n != 0) { n = 0; up = true; } i = 0; } int i;
    public Bar Begin() { i = 0; return this; }
    public Bar Add(double w, Color c) { var p = ((float)Math.Round(Math.Clamp(w, 0, 1), 3), c); if (i >= n || part[i] != p) { part[i] = p; up = true; } i++; return this; }
    public void End() { if (n != i) { n = i; up = true; } if (up) { up = false; QueueRedraw(); } }
    public void One(double w, Color c) => Begin().Add(w, c).End();
    public override void _Draw()
    {
        var full = new Rect2(Vector2.Zero, Size); float b = back.BorderWidthLeft; DrawStyleBox(back, full); float x = b, end = Size.X - b, room = end - b;
        for (int k = 0; k < n; k++) { float w = Math.Min(part[k].w * room, end - x); if (w <= 0.5f) continue; var s = new StyleBoxFlat { BgColor = part[k].c }; int r = Math.Max(0, back.CornerRadiusTopLeft - (int)b); if (x <= b + 0.5f) s.CornerRadiusTopLeft = s.CornerRadiusBottomLeft = r; if (x + w >= end - 0.5f) s.CornerRadiusTopRight = s.CornerRadiusBottomRight = r; DrawStyleBox(s, new Rect2(x, b, w, Size.Y - 2 * b)); x += w; }
    }
}

/// <summary>Endstand eines Teams: hell, was es mit seinen Punkten mitbrachte, dann ein Strich, kräftig, was es im Finale eingefüllt hat.</summary>
public sealed partial class EndBar : Control
{
    readonly float from, all; readonly string text; readonly Color col; double t = 99;
    public EndBar() { } public EndBar(double start, double total, int points, Color c) { all = (float)Math.Clamp(total, 0, 1); from = Math.Min(all, (float)start); text = points + " Punkte"; col = c; CustomMinimumSize = new(20, 30); MouseFilter = MouseFilterEnum.Ignore; SizeFlagsHorizontal = SizeFlags.ExpandFill; }
    /// <summary>Erst wächst der helle Teil, dann der kräftige.</summary>
    public void Grow() { t = 0; QueueRedraw(); }
    public override void _Process(double dt) { if (t >= 2.1) return; t += dt; QueueRedraw(); }
    static float Ease(double k) { k = Math.Clamp(k, 0, 1); return (float)(1 - Math.Pow(1 - k, 3)); }
    void Piece(float x0, float x1, Color c)
    {
        if (x1 - x0 < 0.5f) return; const int R = 9; var s = new StyleBoxFlat { BgColor = c }; if (x0 < 1) s.CornerRadiusTopLeft = s.CornerRadiusBottomLeft = R; if (x1 > Size.X - 1) s.CornerRadiusTopRight = s.CornerRadiusBottomRight = R; DrawStyleBox(s, new Rect2(x0, 0, x1 - x0, Size.Y));
    }
    public override void _Draw()
    {
        float W = Size.X, a = from * W * Ease(t / 0.9), b = from * W + (all - from) * W * Ease((t - 0.9) / 1.2); Piece(0, W, Kit.Track); if (t > 0.9) Piece(Math.Max(0, a - 1), b, col); Piece(0, a, Colors.White.Lerp(col, 0.38f)); if (a > 4) DrawRect(new Rect2(a - 4, 0, 4, Size.Y), Kit.Ink);
        const int F = 16; float w = Kit.Bold.GetStringSize(text, HorizontalAlignment.Left, -1, F).X, y = (Size.Y + Kit.Bold.GetAscent(F) - Kit.Bold.GetDescent(F)) / 2, x = from >= 0.3f ? from * W - w - 13 : (all < 0.7f ? all : from) * W + 9; // wenig Platz im hellen Teil: Punkte dahinter schreiben
        if (from < 0.3f && all >= 0.7f) { DrawStyleBox(Kit.Box(Colors.White, 0, 7, 0, 0), new Rect2(x, 3, w + 14, 24)); x += 7; } DrawString(Kit.Bold, new(x, y), text, HorizontalAlignment.Left, -1, F, Kit.Ink);
    }
}

/// <summary>Farbspeicher als Glas.</summary>
public sealed partial class Jar : Control
{
    float fill = -1; int num = -1; Color col;
    public Jar() { CustomMinimumSize = new(66, 128); MouseFilter = MouseFilterEnum.Ignore; }
    public void Set(double f, double tank, Color c) { float q = MathF.Round((float)f, 3); int n = (int)tank; if (q == fill && n == num && c == col) return; fill = q; num = n; col = c; QueueRedraw(); }
    static StyleBoxFlat Glass(Color c, int border) { var s = Kit.Box(c, border, 0, 0, 0); s.CornerRadiusTopLeft = s.CornerRadiusTopRight = 12; s.CornerRadiusBottomLeft = s.CornerRadiusBottomRight = 26; return s; }
    public override void _Draw()
    {
        DrawStyleBox(Glass(new Color(1, 1, 1, 0.85f), 0), new Rect2(Vector2.Zero, Size)); float h = (Size.Y - 8) * Math.Clamp(fill, 0, 1), y = Size.Y - 4 - h;
        if (h > 1) { var s = new StyleBoxFlat { BgColor = col }; s.CornerRadiusBottomLeft = s.CornerRadiusBottomRight = (int)Math.Min(22, h); DrawStyleBox(s, new Rect2(4, y, Size.X - 8, h)); if (h > 26) DrawRect(new Rect2(4, y, Size.X - 8, 4), new Color(1, 1, 1, 0.6f)); }
        var line = Glass(Colors.White, 4); line.DrawCenter = false; DrawStyleBox(line, new Rect2(Vector2.Zero, Size)); string t = num.ToString(); float w = Kit.Big.GetStringSize(t, HorizontalAlignment.Left, -1, 26).X; var p = new Vector2((Size.X - w) / 2, Size.Y - 20); DrawStringOutline(Kit.Big, p, t, HorizontalAlignment.Left, -1, 26, 8, Colors.White); DrawString(Kit.Big, p, t, HorizontalAlignment.Left, -1, 26, Kit.Ink);
    }
}
