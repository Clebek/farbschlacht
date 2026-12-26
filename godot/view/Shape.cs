// Farbschlacht: einfache Körper als Punktlisten, aus denen Figuren und Ziele zusammengesetzt werden
using System;
using System.Collections.Generic;
using Godot;

namespace Farbschlacht.View;

/// <summary>Dreiecke gegen den Uhrzeigersinn von außen gesehen; beim Bau des Netzes werden sie für Godot gedreht.</summary>
public sealed class Shape
{
    public readonly List<Vector3> P = new(), N = new(); public readonly List<int> I = new();
    const float TAU = Mathf.Tau;

    static Shape Grid(int nu, int nv, Func<float, float, (Vector3 p, Vector3 n)> fn)
    {
        var s = new Shape(); for (int j = 0; j <= nv; j++) for (int i = 0; i <= nu; i++) { var (p, n) = fn((float)i / nu, (float)j / nv); s.P.Add(p); s.N.Add(n.LengthSquared() > 0 ? n.Normalized() : Vector3.Up); }
        for (int j = 0; j < nv; j++) for (int i = 0; i < nu; i++) { int a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; s.Tri(a, c, b); s.Tri(b, c, d); }
        return s;
    }
    /// <summary>Dreieck eintragen und dabei so drehen, dass es zu den Normalen passt.</summary>
    void Tri(int a, int b, int c)
    {
        var f = (P[b] - P[a]).Cross(P[c] - P[a]); if (f.LengthSquared() < 1e-14f) return;
        if (f.Dot(N[a] + N[b] + N[c]) < 0) (b, c) = (c, b); I.Add(a); I.Add(b); I.Add(c);
    }
    Shape Disc(float r, float y, int seg, bool up) { int o = P.Count; var n = up ? Vector3.Up : Vector3.Down; P.Add(new(0, y, 0)); N.Add(n); for (int i = 0; i <= seg; i++) { float a = TAU * i / seg; P.Add(new(Mathf.Sin(a) * r, y, Mathf.Cos(a) * r)); N.Add(n); } for (int i = 1; i <= seg; i++) Tri(o, o + i, o + i + 1); return this; }
    public static Shape Cylinder(float top, float bottom, float h, int seg, bool open = false)
    {
        float k = (bottom - top) / h; var s = Grid(seg, 1, (u, v) => { float a = TAU * u, r = Mathf.Lerp(top, bottom, v); return (new(Mathf.Sin(a) * r, h * (0.5f - v), Mathf.Cos(a) * r), new(Mathf.Sin(a), k, Mathf.Cos(a))); });
        if (!open) { if (top > 0) s.Disc(top, h / 2, seg, true); if (bottom > 0) s.Disc(bottom, -h / 2, seg, false); } return s;
    }
    public static Shape Cone(float r, float h, int seg) => Cylinder(0.0001f, r, h, seg);
    /// <summary>from, to: Winkel vom oberen Pol, 0 bis Pi.</summary>
    public static Shape Sphere(float r, int ws = 20, int hs = 14, float from = 0, float to = Mathf.Pi) => Grid(ws, hs, (u, v) => { float a = TAU * u, t = Mathf.Lerp(from, to, v); var n = new Vector3(-Mathf.Cos(a) * Mathf.Sin(t), Mathf.Cos(t), Mathf.Sin(a) * Mathf.Sin(t)); return (n * r, n); });
    public static Shape Torus(float r, float tube, int radial, int seg, float arc = TAU) => Grid(seg, radial, (u, v) => { float a = arc * u, b = TAU * v; var c = new Vector3(Mathf.Cos(a), Mathf.Sin(a), 0); var n = c * Mathf.Cos(b) + new Vector3(0, 0, Mathf.Sin(b)); return (c * r + n * tube, n); });
    public static Shape Box(float x, float y, float z)
    {
        var s = new Shape(); var h = new Vector3(x, y, z) / 2;
        for (int a = 0; a < 3; a++) foreach (int g in new[] { 1, -1 }) { Vector3 n = Vector3.Zero, u = Vector3.Zero, v = Vector3.Zero; n[a] = g; u[(a + 1) % 3] = 1; v[(a + 2) % 3] = 1; int o = s.P.Count; foreach (var (i, j) in new[] { (-1, -1), (1, -1), (-1, 1), (1, 1) }) { s.P.Add((n + u * i + v * j) * h); s.N.Add(n); } s.Tri(o, o + 1, o + 2); s.Tri(o + 1, o + 3, o + 2); }
        return s;
    }
    /// <summary>Drehkörper aus Punkten (Abstand, Höhe) von unten nach oben.</summary>
    public static Shape Lathe(IReadOnlyList<Vector2> pts, int seg)
    {
        int n = pts.Count - 1;
        Vector2 Nor(int j) { var d = pts[Math.Min(n, j + 1)] - pts[Math.Max(0, j - 1)]; return new Vector2(d.Y, -d.X); }
        return Grid(seg, n, (u, v) => { int j = (int)MathF.Round(v * n); float a = TAU * u; var m = Nor(j); return (new(Mathf.Sin(a) * pts[j].X, pts[j].Y, Mathf.Cos(a) * pts[j].X), new(Mathf.Sin(a) * m.X, m.Y, Mathf.Cos(a) * m.X)); });
    }
    public static Shape Capsule(float r, float h, int cap, int seg)
    {
        int n = cap * 2 + 1; return Grid(seg, n, (u, v) => { int j = (int)MathF.Round(v * n); bool top = j <= cap; float t = Mathf.Pi / 2 * (top ? (float)j / cap : 1 + (float)(j - cap - 1) / cap), a = TAU * u; var m = new Vector3(Mathf.Sin(a) * Mathf.Sin(t), Mathf.Cos(t), Mathf.Cos(a) * Mathf.Sin(t)); return (m * r + new Vector3(0, top ? h / 2 : -h / 2, 0), m); });
    }
    /// <summary>Röhre entlang einer Linie.</summary>
    public static Shape Tube(IReadOnlyList<Vector3> line, float r, int radial)
    {
        int n = line.Count - 1; var frame = new (Vector3 a, Vector3 b)[n + 1]; Vector3 up = Vector3.Zero;
        for (int i = 0; i <= n; i++) { var t = (line[Math.Min(n, i + 1)] - line[Math.Max(0, i - 1)]).Normalized(); if (i == 0) up = Math.Abs(t.Y) < 0.9f ? Vector3.Up : Vector3.Right; up = (up - t * up.Dot(t)).Normalized(); frame[i] = (up, t.Cross(up)); }
        return Grid(radial, n, (u, v) => { int j = (int)MathF.Round(v * n); float a = TAU * u; var m = frame[j].a * Mathf.Cos(a) + frame[j].b * Mathf.Sin(a); return (line[j] + m * r, m); });
    }
    public static Shape Ring(float inner, float outer, int seg) => Grid(seg, 1, (u, v) => { float a = TAU * u, r = Mathf.Lerp(inner, outer, v); return (new(Mathf.Cos(a) * r, 0, Mathf.Sin(a) * r), Vector3.Up); }); // liegt flach
    public static Shape Plane(float w, float h, int seg) => Grid(seg, 1, (u, v) => (new((u - 0.5f) * w, (0.5f - v) * h, 0), Vector3.Back));
    public static Shape Poly(params Vector2[] pts) { var s = new Shape(); foreach (var p in pts) { s.P.Add(new(p.X, p.Y, 0)); s.N.Add(Vector3.Back); } for (int i = 1; i < pts.Length - 1; i++) s.Tri(0, i, i + 1); return s; }

    public Shape Map(Func<Vector3, Vector3> fn) { for (int i = 0; i < P.Count; i++) P[i] = fn(P[i]); return Normals(); }
    public Shape Move(float x, float y, float z) { for (int i = 0; i < P.Count; i++) P[i] += new Vector3(x, y, z); return this; }
    /// <summary>Normalen aus den Dreiecken neu bestimmen; Punkte an derselben Stelle teilen sich eine, damit keine Naht bleibt.</summary>
    Shape Normals()
    {
        var sum = new Dictionary<Vector3I, Vector3>(); Vector3I Key(Vector3 p) => (Vector3I)(p * 4096).Round();
        for (int i = 0; i < I.Count; i += 3) { var f = (P[I[i + 1]] - P[I[i]]).Cross(P[I[i + 2]] - P[I[i]]); for (int k = 0; k < 3; k++) { var q = Key(P[I[i + k]]); sum[q] = sum.GetValueOrDefault(q) + f; } }
        for (int i = 0; i < P.Count; i++) if (sum.TryGetValue(Key(P[i]), out var v) && v.LengthSquared() > 1e-16f) N[i] = v.Normalized(); return this;
    }
}

/// <summary>Sammelt Teile, die sich nicht gegeneinander bewegen, in möglichst wenigen Netzen: bemalte Teile, Umrisse und Teile mit eigenem Material.</summary>
public sealed class Part
{
    sealed class Bin { public List<Vector3> P = new(), N = new(); public List<Color> C = new(); public List<int> I = new(); }
    readonly Dictionary<Material, Bin> bins = new(); readonly Bin ink = new();
    public readonly Node3D Node = new();
    public Part(Node3D parent, Vector3 at = default) { Node.Position = at; parent.AddChild(Node); }

    static void Put(Bin b, Shape s, Transform3D t, Color c, float grow)
    {
        int o = b.P.Count; var nb = t.Basis.Inverse().Transposed(); bool turned = t.Basis.Determinant() < 0;
        for (int i = 0; i < s.P.Count; i++) { b.P.Add(t * (s.P[i] + s.N[i] * grow)); b.N.Add((nb * s.N[i]).Normalized()); b.C.Add(c); }
        for (int i = 0; i < s.I.Count; i += 3) { b.I.Add(o + s.I[i]); b.I.Add(o + s.I[i + (turned ? 1 : 2)]); b.I.Add(o + s.I[i + (turned ? 2 : 1)]); }
    }
    Bin For(Material m) { if (!bins.TryGetValue(m, out var b)) bins[m] = b = new Bin(); return b; }
    public Part Add(Shape s, Color c, Transform3D t, float line = 0.035f) { Put(For(Mats.Toon), s, t, c, 0); if (line > 0) Put(ink, s, t, c, line); return this; }
    public Part Add(Shape s, Color c, float x = 0, float y = 0, float z = 0, float line = 0.035f) => Add(s, c, new Transform3D(Basis.Identity, new(x, y, z)), line);
    public Part Add(Shape s, Material m, Transform3D t, float line = 0.035f) { Put(For(m), s, t, Colors.White, 0); if (line > 0) Put(ink, s, t, Colors.White, line); return this; }
    public Part Add(Shape s, Material m, float x = 0, float y = 0, float z = 0, float line = 0.035f) => Add(s, m, new Transform3D(Basis.Identity, new(x, y, z)), line);
    public Part Flat(Shape s, Color c, Transform3D t) { Put(For(Mats.Flat), s, t, c, 0); return this; }

    static void Commit(ArrayMesh mesh, Bin b, Material m)
    {
        var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max); a[(int)Mesh.ArrayType.Vertex] = b.P.ToArray(); a[(int)Mesh.ArrayType.Normal] = b.N.ToArray(); a[(int)Mesh.ArrayType.Color] = b.C.ToArray(); a[(int)Mesh.ArrayType.Index] = b.I.ToArray();
        mesh.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a); mesh.SurfaceSetMaterial(mesh.GetSurfaceCount() - 1, m);
    }
    public Node3D Build(bool shadow = true)
    {
        if (bins.Count > 0) { var mesh = new ArrayMesh(); foreach (var (m, b) in bins) Commit(mesh, b, m); Node.AddChild(new MeshInstance3D { Mesh = mesh, CastShadow = shadow ? GeometryInstance3D.ShadowCastingSetting.On : GeometryInstance3D.ShadowCastingSetting.Off }); }
        if (ink.P.Count > 0) { var mesh = new ArrayMesh(); Commit(mesh, ink, Mats.Ink); Node.AddChild(new MeshInstance3D { Mesh = mesh, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }); } // Umrisse würfen sonst Schatten auf ihre eigene Figur
        return Node;
    }
}

public static class Mats
{
    public static readonly Color[] Col = { new("ff3b5c"), new("ffc414"), new("17b04b"), new("1c8dff") };   // Teamfarben
    public static readonly Color[] Mix = { new("ff8a1f"), new("a8d91c"), new("14c4c4"), new("9a4dff") };   // Mischfarbe aus Team k und k+1
    public static readonly Color Ink0 = new("24304f"), Gray = new("c9d4e8"), White = Colors.White, Steel = new("9fb0cc");
    public static Color Dim(Color c, float k) { var l = c.SrgbToLinear(); return new Color(l.R * k, l.G * k, l.B * k).LinearToSrgb(); }
    public static Color Blend(Color a, Color b, float k) => a.SrgbToLinear().Lerp(b.SrgbToLinear(), k).LinearToSrgb();
    public static readonly Color[] MixD = Array.ConvertAll(Col, c => Dim(c, 0.55f)); // nächste Schicht auf einem schon fertigen Ziel
    public static Vector3 V(Color c) => new(c.R, c.G, c.B);
    static ShaderMaterial Of(string name) => new() { Shader = Load(name) };
    public static Shader Load(string name) => GD.Load<Shader>($"res://view/shader/{name}.gdshader");
    public static readonly ShaderMaterial Toon = Of("toon"), Flat = Of("flat"), Ink = Of("ink");
    public static ShaderMaterial Fill(double y0, double y1) { var m = Of("fill"); m.SetShaderParameter("range", new Vector2((float)y0, (float)y1)); return m; }
    public static ShaderMaterial Cloth(Color c, bool wave = false) { var m = Of("cloth"); m.SetShaderParameter("col", V(c)); m.SetShaderParameter("wave", wave ? 1f : 0f); return m; }
    public static ShaderMaterial Glow(Color c, float a) { var m = Of("glow"); m.SetShaderParameter("tint", new Vector4(c.R, c.G, c.B, a)); return m; }
    public static ShaderMaterial Lamp(Color c) { var m = Of("flat"); m.SetShaderParameter("tint", V(c)); return m; }
    public static ShaderMaterial New(string name) => Of(name);
    public static Transform3D At(float x, float y, float z, float rx = 0, float ry = 0, float rz = 0, float s = 1) => new(Basis.FromEuler(new(rx, ry, rz), EulerOrder.Xyz) * Basis.FromScale(new(s, s, s)), new(x, y, z)); // Reihenfolge der Drehungen wie in der Browser-Fassung
}
