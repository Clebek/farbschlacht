// Farbschlacht: Schnecken, Möwen, Ziele und Basen
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Sim;
using static Farbschlacht.View.Mats;

namespace Farbschlacht.View;

public sealed class GoalV
{
    public Goal G; public Node3D O; public float H = 3, Bounce, Born; public double[] Shown = new double[4]; public int Face = -1;
    public ShaderMaterial Mat; public ShaderMaterial[] Sails; public Node3D Spin, Boat, Bomb, Spark, Ring, Beam; public ShaderMaterial Lamp;
    readonly Vector3[] band = new Vector3[5]; Vector4 level; Vector2 range = new(float.NaN, 0); bool changed = true;
    public void Range(float a, float b) { var r = new Vector2(a, b); if (r == range) return; range = r; Mat.SetShaderParameter("range", r); }
    public void Band(int i, Color c) { var v = V(c); if (band[i] != v) { band[i] = v; changed = true; } }
    public void Level(double x, double y, double z, double w) { var v = new Vector4((float)x, (float)y, (float)z, (float)w); if (v != level) { level = v; changed = true; } }
    public void None() => Level(-1, -1, -1, -1);
    public void Stack(double[] a, double k) { double y = 0; Span<double> s = stackalloc double[4]; for (int i = 0; i < 4; i++) { y += a[i] * k; Band(i, Col[i]); s[i] = y < 0.004 ? -1 : y; } Level(s[0], s[1], s[2], s[3]); }
    public void Flush() { if (!changed) return; changed = false; Mat.SetShaderParameter("band", band); Mat.SetShaderParameter("level", level); }
    int sail = -2; public void Sail(int own) { if (Sails == null || sail == own) return; sail = own; for (int i = 0; i < Sails.Length; i++) Sails[i].SetShaderParameter("col", V(own >= 0 && i % 2 == 0 ? Col[own] : White)); }
}

public sealed class SnailV
{
    public Snail S; public Node3D Root, Body, Foot, Shell; public (Node3D st, Node3D eye)[] Eyes; public GullV Gull;
    public Vector3 Up = Vector3.Up, Pos; public Quaternion Q = Quaternion.Identity; public float Ph, Mv, Hd; public Flight Fly;
}
public sealed class GullV { public Node3D O; public (Node3D n, int side)[] Wings; }
public sealed class Flight { public float D; public Vector3 From, Sea; public bool On; }

public static class Figures
{
    static readonly Color Dark = new("2b3760"), Beak = new("ffab1f"), Pupil = new("141a2e");
    static Transform3D Scaled(float sx, float sy, float sz, float x = 0, float y = 0, float z = 0) => new(Basis.FromScale(new(sx, sy, sz)), new(x, y, z));
    static void Flag(Node3D parent, Color c, float w, float h, float x, float y, float z) => parent.AddChild(new MeshInstance3D { Mesh = MeshOf(Shape.Plane(w, h, 10).Move(w / 2 + 0.03f, 0, 0), Cloth(c, true)), Position = new(x, y, z) });
    public static ArrayMesh MeshOf(Shape s, Material m) { var tmp = new Node3D(); var p = new Part(tmp); p.Add(s, m, 0, 0, 0, 0); var o = p.Build(); var mesh = (ArrayMesh)o.GetChild<MeshInstance3D>(0).Mesh; tmp.Free(); return mesh; }
    static void Glim(Node3D o, string c, float y, float energy, float range) { var l = new OmniLight3D { LightColor = new(c), Position = new(0, y, 0), LightEnergy = energy, OmniRange = range, OmniAttenuation = 1.4f, ShadowEnabled = false, LightSpecular = 0 }; l.AddToGroup(LAMPS); o.AddChild(l); }
    public const string LAMPS = "lampen";

    public static GoalV Goal(Node3D scene, Goal g)
    {
        var o = new Node3D { Position = new((float)g.X, (float)g.Y, (float)g.Z) }; scene.AddChild(o); var v = new GoalV { G = g, O = o }; float y0 = (float)g.Y; ShaderMaterial Fl(float a, float b) { var m = v.Mat = Fill(0, 1); v.Range(a, b); return m; }
        var p = new Part(o);
        switch (g.Type)
        {
            case "dome":
            {
                var m = Fl(y0, y0 + 2.5f); v.H = 3.4f; p.Add(Shape.Cylinder(1.42f, 1.48f, 0.7f, 28), m, 0, 0.35f).Add(Shape.Sphere(1.4f, 28, 14, 0, Mathf.Pi / 2), m, 0, 0.7f);
                p.Add(Shape.Cylinder(0.13f, 0.2f, 0.45f, 10), Gray, 0, 2.25f).Add(Shape.Box(0.1f, 0.7f, 0.1f), Gray, 0, 2.75f).Add(Shape.Box(0.42f, 0.1f, 0.1f), Gray, 0, 2.85f);
                p.Add(Shape.Torus(1.47f, 0.13f, 10, 36), Col[g.Team], At(0, 0.72f, 0, Mathf.Pi / 2)); // Ring und Fahne zeigen, wem die Kuppel gehört
                p.Add(Shape.Cylinder(0.05f, 0.05f, 2.6f, 8), Gray, 1.3f, 1.9f, 1.3f, 0.02f); Flag(o, Col[g.Team], 1.3f, 0.8f, 1.3f, 2.8f, 1.3f); break;
            }
            case "mill":
            {
                var m = Fl(y0, y0 + 3.7f); v.H = 4.6f; p.Add(Shape.Cylinder(1.12f, 1.42f, 2.7f, 26), m, 0, 1.35f).Add(Shape.Cone(1.35f, 1.1f, 26), m, 0, 3.2f);
                var hub = new Node3D { Position = new(0, 2.6f, 0), Rotation = new(0, (float)Math.Atan2(g.X - World.MID, g.Z - World.MID), 0) }; o.AddChild(hub); var w = new Part(hub, new(0, 0, 1.62f)); v.Spin = w.Node; w.Add(Shape.Sphere(0.2f, 12, 10), Gray); v.Sails = new[] { Cloth(White), Cloth(White) };
                for (int i = 0; i < 8; i++) { var r = At(0, 0, 0, 0, 0, i * Mathf.Pi / 4); w.Add(Shape.Box(0.06f, 1.7f, 0.06f), Gray, r * At(0, 0.85f, 0), 0.02f).Add(Shape.Poly(new(0, 0.45f), new(0.62f, 1.25f), new(0, 1.65f)), v.Sails[i % 2], r, 0); }
                w.Build(); break;
            }
            case "amph":
            {
                var m = Fl(y0 + 0.2f, y0 + 3.2f); v.H = 4.1f;
                var pts = new Vector2[] { new(0.02f, 0.15f), new(0.62f, 0.15f), new(0.55f, 0.35f), new(0.8f, 0.7f), new(1.2f, 1.3f), new(1.32f, 1.8f), new(1.18f, 2.3f), new(0.75f, 2.65f), new(0.48f, 2.85f), new(0.46f, 3.2f), new(0.7f, 3.35f), new(0.66f, 3.5f), new(0.4f, 3.45f), new(0.36f, 3.0f) };
                var line = new List<Vector2>(); for (int i = 0; i <= 40; i++) { float q = i / 40f * (pts.Length - 1); int k = Math.Min((int)q, pts.Length - 2); var c = pts[k].CubicInterpolate(pts[k + 1], pts[Math.Max(0, k - 1)], pts[Math.Min(pts.Length - 1, k + 2)], q - k); line.Add(new(Math.Max(0.01f, c.X), c.Y)); }
                p.Add(Shape.Lathe(line, 30), m); foreach (int s in new[] { -1, 1 }) p.Add(Shape.Torus(0.42f, 0.1f, 10, 18, 3.6f), m, At(s * 0.88f, 2.78f, 0, 0, 0, s > 0 ? -1.3f : 0.85f));
                p.Add(Shape.Cylinder(1.345f, 1.335f, 0.16f, 30, true), Mix[g.Pair[0]], 0, 1.78f, 0, 0).Add(Shape.Cylinder(1.3f, 1.4f, 0.2f, 24), Gray, 0, 0.1f); break;
            }
            case "light":
            {
                var m = Fl(y0 + 0.5f, y0 + 7.2f); v.H = 10; v.Lamp = Lamp(new("dfe9f5"));
                p.Add(Shape.Cylinder(1.4f, 1.48f, 0.55f, 28), Gray, 0, 0.27f).Add(Shape.Cylinder(0.82f, 1.3f, 6.7f, 28), m, 0, 3.85f).Add(Shape.Cylinder(1.15f, 1.0f, 0.25f, 24), Gray, 0, 7.3f).Add(Shape.Cylinder(0.62f, 0.62f, 1.1f, 18), v.Lamp, 0, 7.95f);
                p.Add(Shape.Cone(0.95f, 0.9f, 22), Gray, 0, 8.95f).Add(Shape.Sphere(0.16f, 10, 8), Gray, 0, 9.45f); var bm = Glow(new("fff3b0"), 0.32f); v.Beam = new Node3D { Position = new(0, 7.95f, 0), Visible = false }; o.AddChild(v.Beam);
                foreach (int q in new[] { 1, -1 }) v.Beam.AddChild(new MeshInstance3D { Mesh = MeshOf(Shape.Cylinder(0.0001f, 3.2f, 22, 20, true).Move(0, -11, 0), bm), Rotation = new(0, 0, q * Mathf.Pi / 2), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }); break;
            }
            case "shell": // offene Muschel mit Perle
            {
                var m = Fl(y0 + 0.25f, y0 + 2.5f); v.H = 3.1f; Shape Half(int up) => Shape.Sphere(1.35f, 30, 12, 0, Mathf.Pi / 2).Map(q => { float k = 1 + 0.07f * Mathf.Cos(Mathf.Atan2(q.X, q.Z + 1.35f) * 22); return new(q.X * k, q.Y * 0.42f, q.Z * k); });
                p.Add(Half(1), m, At(0, 0.72f, 0) * Scaled(1, -1, 1)).Add(Half(1), m, At(0, 1.5f, -0.62f, -0.95f)).Add(Shape.Cylinder(0.9f, 1.2f, 0.3f, 20), Gray, 0, 0.15f).Add(Shape.Sphere(0.42f, 22, 16), Lamp(new("fffbe8")), 0, 0.95f, 0.1f);
                Glim(o, "bfeaff", 3, 2.6f, 11); break;
            }
            case "spring": // Brunnen mit drei Schalen, der große reicht bis über die Empore
            {
                float K = g.R > 1 ? 1.68f : 1; var m = Fl(y0 + 0.2f, y0 + 2.9f * K); v.H = 3.6f * K;
                p.Add(Shape.Lathe(new Vector2[] { new(0.01f, 0), new(1.4f, 0), new(1.46f, 0.55f), new(1.3f, 0.62f), new(1.2f, 0.4f), new(0.3f, 0.36f), new(0.22f, 1.2f), new(0.9f, 1.42f), new(0.94f, 1.6f), new(0.2f, 1.55f), new(0.15f, 2.2f), new(0.5f, 2.36f), new(0.52f, 2.5f), new(0.01f, 2.46f) }.Select(q => q * K).ToArray(), 40), m).Add(Shape.Sphere(0.2f * K, 18, 12), Gray, 0, 2.68f * K);
                Glim(o, "ffe2a8", 3.6f * K, 2.4f, 20); break;
            }
            case "bomb": // Farbbombe: runder Kessel mit Lunte
            {
                var m = Fl(0, 1); v.H = 2.5f; o.Visible = false; var b = new Part(o); v.Bomb = b.Node;
                b.Add(Shape.Sphere(0.62f, 26, 18), m, 0, 0.72f, 0, 0.05f).Add(Shape.Cylinder(0.22f, 0.26f, 0.2f, 16), Dark, 0, 1.36f).Add(Shape.Cylinder(0.035f, 0.035f, 0.42f, 6), new Color("c79a5b"), At(0.06f, 1.62f, 0, 0, 0, -0.35f), 0.02f);
                foreach (var (x, z) in new[] { (0.45f, 0f), (-0.25f, 0.4f), (-0.25f, -0.4f) }) b.Add(Shape.Sphere(0.13f, 10, 8), Dark, x, 0.12f, z, 0.025f); b.Build();
                v.Spark = new MeshInstance3D { Mesh = MeshOf(Shape.Sphere(0.13f, 5, 3), Lamp(new("ffd23c"))), Position = new(0.14f, 1.84f, 0) }; b.Node.AddChild(v.Spark); v.Ring = new MeshInstance3D { Mesh = MeshOf(Shape.Ring(1, 1.12f, 40), Glow(Dark, 0.6f)), Position = new(0, 0.06f, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; o.AddChild(v.Ring); break;
            }
            default: // Boot
            {
                var m = Fl(0.4f, 1.7f); v.H = 3.6f; var k = new Part(o, new(0, 0.45f, 0)); v.Boat = k.Node; k.Node.Rotation = new(0, (float)-g.Ang + Mathf.Pi / 2, 0);
                k.Add(Shape.Sphere(1, 24, 12, Mathf.Pi / 2, Mathf.Pi).Map(q => new(q.X * 2.1f, q.Y * 1.05f + 0.13f * q.X * q.X * 4.41f, q.Z * 0.95f)), m, 0, 0.75f, 0, 0.05f).Add(Shape.Cylinder(0.06f, 0.08f, 2.4f, 8), Gray, 0.2f, 1.7f);
                var s = new List<Vector2> { new(0, 0), new(1.35f, 0) }; for (int i = 1; i <= 10; i++) { float t = i / 10f; s.Add(new Vector2(1.35f, 0) * (1 - t) * (1 - t) + new Vector2(0.85f, 0.9f) * 2 * t * (1 - t) + new Vector2(0, 1.75f) * t * t); }
                v.Sails = new[] { Cloth(White) }; k.Add(Shape.Poly(s.ToArray()), v.Sails[0], 0.28f, 1.05f, 0, 0); k.Build(); break;
            }
        }
        p.Build(); return v;
    }

    public static Node3D Base(Node3D scene, Base b)
    {
        var o = new Node3D { Position = new(b.X, b.Y, b.Z) }; scene.AddChild(o); var p = new Part(o); var c = Col[b.Team]; // Farbeimer, der überläuft
        p.Add(Shape.Cylinder(0.85f, 0.68f, 1.25f, 26, true), White, 0, 0.62f).Add(Shape.Cylinder(0.8f, 0.8f, 0.1f, 24), c, 0, 1.18f, 0, 0).Add(Shape.Torus(0.85f, 0.07f, 8, 26), Steel, At(0, 1.25f, 0, Mathf.Pi / 2), 0.02f);
        for (int i = 0; i < 6; i++) { float a = i * 1.05f + b.Team, h = 0.35f + (i * 37 % 5) * 0.11f; p.Add(Shape.Capsule(0.13f, h, 4, 10), c, Mathf.Cos(a) * 0.86f, 1.2f - h / 2, Mathf.Sin(a) * 0.86f, 0); }
        p.Add(Shape.Cylinder(0.05f, 0.05f, 3.6f, 8), Steel, 0, 1.8f, 0, 0.02f); Flag(o, c, 1.5f, 0.9f, 0, 3.15f, 0); p.Build(); return o;
    }

    /// <summary>Farbtopf oder Perle der Kampagne, steht auch an Wänden und Decken. Liefert den Teil, der sich dreht.</summary>
    public static Node3D Find(Node3D scene, World W, Find f, bool pot, Color c)
    {
        var d = World.DIRS[W.Dir[f.Face]]; var n = new Vector3(d[0], d[1], d[2]); var o = new Node3D { Position = new(W.C[f.Face * 3], W.C[f.Face * 3 + 1], W.C[f.Face * 3 + 2]), Quaternion = n.Y < -0.5f ? new Quaternion(Vector3.Right, Mathf.Pi) : n.Y > 0.5f ? Quaternion.Identity : new Quaternion(Vector3.Up, n) }; scene.AddChild(o); var p = new Part(o); var gold = new Color("ffc414");
        if (pot)
        {
            p.Add(Shape.Cylinder(0.42f, 0.33f, 0.6f, 20, true), White, 0, 0.32f).Add(Shape.Cylinder(0.39f, 0.39f, 0.06f, 20), c, 0, 0.56f, 0, 0).Add(Shape.Torus(0.42f, 0.05f, 8, 22), gold, At(0, 0.62f, 0, Mathf.Pi / 2), 0.02f);
            for (int i = 0; i < 4; i++) { float a = i * 1.7f, h = 0.16f + i % 2 * 0.12f; p.Add(Shape.Capsule(0.075f, h, 4, 8), c, Mathf.Cos(a) * 0.42f, 0.56f - h / 2, Mathf.Sin(a) * 0.42f, 0); }
        }
        else p.Add(Shape.Sphere(0.27f, 20, 14), Lamp(new("fffbe8")), 0, 0.55f, 0, 0.04f).Add(Shape.Torus(0.42f, 0.035f, 8, 26), gold, At(0, 0.55f, 0, 1.2f), 0);
        p.Build(); return p.Node;
    }

    public static void Rocks(Node3D scene)
    {
        var p = new Part(scene); for (int i = 0; i < 26; i++) { float a = i * 2.399f, r = (float)(30 * World.K) + i * 53 % 34; p.Add(Shape.Sphere(0.7f + (i * 31 % 10) / 8f, 7, 4), new Color("e8eef8"), new Transform3D(new Basis(Vector3.Up, i) * Basis.FromScale(new(1, 0.6f, 1)), new(World.MID + Mathf.Cos(a) * r, 0.4f, World.MID + Mathf.Sin(a) * r)), 0.05f); }
        p.Build(false);
    }

    public static SnailV Snail(Node3D scene, Snail sn, bool mine)
    {
        var R = sn.R; Color c = Col[sn.Team], light = Blend(c, White, 0.55f), dark = Dim(c, 0.55f); float size = (float)R.Size * 1.12f;
        var root = new Node3D { Scale = Vector3.One * size }; scene.AddChild(root); var body = new Part(root);
        // Körper: vorn hoch, hinten spitz
        var skin = Shape.Sphere(0.5f, 22, 14).Map(q => { float z = q.Z * 2, t = (z + 1) / 2, w = 0.35f + 0.75f * Mathf.Sin(Math.Min(1, t * 0.9f + 0.08f) * 2.2f), lift = Mathf.Pow(Math.Max(0, z - 0.35f), 2) * 1.1f; return new(q.X * w * 0.78f, Math.Max(-0.12f, q.Y * 0.62f * (0.45f + 0.75f * t)) + 0.13f + lift, z * 0.62f); });
        var foot = new Part(body.Node); foot.Add(skin, light);
        // Haus: Spirale aus schrumpfenden Kugeln
        var shell = new Part(body.Node, new(0, 0.52f, -0.14f)); shell.Add(Shape.Sphere(0.44f, 22, 16), c, Scaled(0.82f, 1, 1));
        foreach (int s in new[] { -1, 1 }) { var L = new List<Vector3>(); for (int i = 0; i <= 92; i++) { float a = i * 0.17f, r = 0.36f * (1 - i / 100f), y = Mathf.Cos(a) * r, z = Mathf.Sin(a) * r; L.Add(new(s * 0.82f * Mathf.Sqrt(Math.Max(0, 0.205f - y * y - z * z)), y, z)); } shell.Add(Shape.Tube(L, 0.035f, 6), dark, 0, 0, 0, 0); }
        var eyes = new List<(Node3D, Node3D)>();
        foreach (int s in new[] { -1, 1 })
        {
            var st = new Part(body.Node, new(s * 0.13f, 0.3f, 0.5f)); st.Node.RotationOrder = EulerOrder.Xyz; st.Node.Rotation = new(0.28f, 0, -s * 0.22f); st.Add(Shape.Cylinder(0.045f, 0.06f, 0.42f, 8), light, 0, 0.2f); st.Build();
            var e = new Part(st.Node, new(0, 0.46f, 0)); e.Add(Shape.Sphere(0.135f, 14, 12), White).Flat(Shape.Sphere(0.075f, 10, 8), Pupil, At(-s * 0.02f, 0.02f, 0.088f)).Flat(Shape.Sphere(0.024f, 6, 6), White, At(-s * 0.02f + 0.025f, 0.045f, 0.15f)); e.Build(); eyes.Add((st.Node, e.Node));
        }
        // Lächeln, auf die Körperform projiziert
        var pts = new List<Vector3>(); for (int i = -8; i <= 8; i++) { float x = i * 0.012f, y = 0.2f + 5 * x * x, best = -9; for (int k = 0; k < skin.I.Count; k += 3) { var h = Geometry3D.RayIntersectsTriangle(new(x, y, 3), Vector3.Forward, skin.P[skin.I[k]], skin.P[skin.I[k + 1]], skin.P[skin.I[k + 2]]); if (h.VariantType != Variant.Type.Nil) best = Math.Max(best, h.AsVector3().Z); } if (best > -9) pts.Add(new(x, y, best + 0.004f)); }
        if (pts.Count > 2) foot.Flat(Shape.Tube(pts, 0.015f, 6), Ink0, Transform3D.Identity);
        // Erkennungszeichen der Rollen
        if (R.Key == "tank") shell.Add(Shape.Cylinder(0.2f, 0.17f, 0.26f, 14), White, 0, 0.5f).Add(Shape.Cylinder(0.175f, 0.175f, 0.05f, 14), c, 0, 0.63f, 0, 0);
        if (R.Key == "scout") { shell.Add(Shape.Cone(0.13f, 0.5f, 10), White, At(0, 0.12f, -0.56f, -1.9f)); body.Add(Shape.Torus(0.21f, 0.05f, 8, 18), White, At(0, 0.34f, 0.42f, 1.2f)); }
        if (R.Key == "mason") body.Add(Shape.Cylinder(0.13f, 0.13f, 0.72f, 14), White, At(0, 0.18f, -0.68f, 0, 0, Mathf.Pi / 2));
        body.Build(); foot.Build(); shell.Build();
        if (mine) root.AddChild(new MeshInstance3D { Mesh = MeshOf(Shape.Ring(0.72f, 0.8f, 32), Glow(White, 0.85f)), Position = new(0, 0.05f, 0), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        return new SnailV { S = sn, Root = root, Body = body.Node, Foot = foot.Node, Shell = shell.Node, Eyes = eyes.ToArray(), Gull = Gull(scene), Pos = new((float)sn.P[0], (float)sn.P[1], (float)sn.P[2]), Ph = sn.Id * 1.7f };
    }
    static GullV Gull(Node3D scene)
    {
        var g = new Color("8fa3bf"); var p = new Part(scene); var o = p.Node; o.Visible = false; o.Scale = Vector3.One * 1.15f; var wings = new List<(Node3D, int)>();
        p.Add(Shape.Sphere(0.42f, 18, 12), White, Scaled(0.8f, 0.75f, 1.5f)).Add(Shape.Sphere(0.27f, 16, 12), White, 0, 0.28f, 0.66f).Add(Shape.Cone(0.09f, 0.4f, 8), Beak, At(0, 0.24f, 1.02f, Mathf.Pi / 2)).Add(Shape.Cone(0.28f, 0.6f, 4), g, At(0, 0.05f, -0.82f, -Mathf.Pi / 2));
        foreach (int k in new[] { -1, 1 })
        {
            p.Flat(Shape.Sphere(0.05f, 8, 6), Pupil, At(k * 0.17f, 0.36f, 0.82f)).Add(Shape.Cylinder(0.03f, 0.03f, 0.4f, 6), Beak, k * 0.13f, -0.42f, 0, 0.015f);
            var h = new Part(o, new(k * 0.24f, 0.14f, 0.05f)); h.Add(Shape.Sphere(0.5f, 14, 8), White, Scaled(1.7f, 0.12f, 0.62f, k * 0.75f)).Add(Shape.Sphere(0.24f, 10, 8), g, Scaled(1.4f, 0.2f, 0.7f, k * 1.6f, 0, -0.04f)); wings.Add((h.Build(), k));
        }
        p.Build(); return new GullV { O = o, Wings = wings.ToArray() };
    }
}
