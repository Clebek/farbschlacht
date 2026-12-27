// Farbschlacht: die Stadt als Netz in Blöcken und die Farbe darauf
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Sim;

namespace Farbschlacht.View;

public sealed partial class City : Node3D
{
    const int CELL = 15, PER = 14, SIDE = PER * World.S; const float FAR = 32;
    sealed class Block { public MeshInstance3D Near, Far; public Aabb Box; public bool Hole; }
    readonly List<Block> blocks = new(); readonly ShaderMaterial solid = Mats.New("city"), hole = Mats.New("city_hole");
    readonly Texture2DArray paint = new(); readonly byte[][] data; readonly Image[] images; readonly bool[] stale; readonly World W;

    public City(World w)
    {
        W = w; BuildMeshes();
        int n = (w.NF + PER * PER - 1) / (PER * PER); data = new byte[n][]; images = new Image[n]; stale = new bool[n];
        for (int i = 0; i < n; i++) { data[i] = new byte[SIDE * SIDE * 4]; images[i] = Image.CreateFromData(SIDE, SIDE, false, Image.Format.Rgba8, data[i]); }
        paint.CreateFromImages(new Godot.Collections.Array<Image>(images));
        foreach (var m in new[] { solid, hole }) { m.SetShaderParameter("paint", paint); m.SetShaderParameter("noise", Noise()); m.SetShaderParameter("cells", Cells()); m.SetShaderParameter("tint", new Vector3(W.Map.Tint[0], W.Map.Tint[1], W.Map.Tint[2])); m.SetShaderParameter("team", Mats.Col.Select(c => Mats.V(c.SrgbToLinear())).ToArray()); }
    }

    // ---------- Farbe ----------
    public void Put(sbyte[] own, byte[] amt, byte[] lev, int f)
    {
        const int S = World.S; int l = f / (PER * PER), slot = f % (PER * PER), x0 = slot % PER * S, y0 = slot / PER * S; var d = data[l]; stale[l] = true;
        for (int j = 0, q = f * World.SS; j < S; j++) for (int i = 0, o = ((y0 + j) * SIDE + x0) * 4; i < S; i++, q++, o += 4) { d[o] = (byte)(own[q] + 1); d[o + 1] = amt[q]; d[o + 2] = lev[q]; }
    }
    /// <summary>Nur geänderte Lagen an die Grafikkarte schicken.</summary>
    public int Upload() { int n = 0; for (int i = 0; i < data.Length; i++) if (stale[i]) { stale[i] = false; n++; images[i].SetData(SIDE, SIDE, false, Image.Format.Rgba8, data[i]); paint.UpdateLayer(images[i], i); } return n; }

    // ---------- Grafikstufe ----------
    static readonly Shader[] RICH = { Mats.Load("city"), Mats.Load("city_hole") }, PLAIN = { Mats.Load("city_plain"), Mats.Load("city_hole_plain") };
    /// <summary>Einfachere Muster und schon in der Nähe weniger Dreiecke.</summary>
    public void Plain(bool on)
    {
        var s = on ? PLAIN : RICH; if (solid.Shader == s[0]) return; solid.Shader = s[0]; hole.Shader = s[1]; float r = on ? 10 : FAR; foreach (var b in blocks) b.Near.VisibilityRangeEnd = b.Far.VisibilityRangeBegin = r;
    }

    // ---------- Sichtloch ----------
    /// <summary>Blöcke zwischen Kamera und Schnecke bekommen das aufwendigere Material mit Sichtloch, alle anderen das schnelle.</summary>
    public void SightLine(bool on, Vector3 from, Vector3 to)
    {
        var end = from + (to - from) * 1.6f;
        foreach (var b in blocks) { bool h = on && b.Box.IntersectsSegment(from, end); if (h == b.Hole) continue; b.Hole = h; b.Near.MaterialOverride = b.Far.MaterialOverride = h ? hole : solid; }
    }

    // ---------- Netz ----------
    static List<(Vector3 at, ArrayMesh near, ArrayMesh far, Aabb box)> made; static string madeFor;
    void BuildMeshes()
    {
        if (made == null || madeFor != W.Map.Id) { made = Make(W); madeFor = W.Map.Id; } // dieselbe Karte nur einmal bauen
        foreach (var (at, near, far, box) in made)
        {
            var b = new Block { Box = new Aabb(box.Position + at, box.Size).Grow(1.6f) };
            b.Near = new MeshInstance3D { Mesh = near, Position = at, MaterialOverride = solid, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, VisibilityRangeEnd = FAR, VisibilityRangeEndMargin = 1 };
            b.Far = new MeshInstance3D { Mesh = far, Position = at, MaterialOverride = solid, CastShadow = GeometryInstance3D.ShadowCastingSetting.Off, VisibilityRangeBegin = FAR, VisibilityRangeBeginMargin = 1 }; // ferne Rundungen mit weniger Dreiecken
            AddChild(b.Near); AddChild(b.Far); blocks.Add(b);
            AddChild(new MeshInstance3D { Mesh = far, Position = at, MaterialOverride = shade, CastShadow = GeometryInstance3D.ShadowCastingSetting.ShadowsOnly });
        }
    }
    static readonly ShaderMaterial shade = Mats.New("shadow");
    sealed class Piece { public Vector3 At; public List<Vector3> P = new(), N = new(); public List<Vector2> Uv = new(); public List<float> C = new(); public List<int> Near = new(), Far = new(); }

    static List<(Vector3, ArrayMesh, ArrayMesh, Aabb)> Make(World W)
    {
        var parts = new Dictionary<(int, int, int), Piece>(); const float R = (float)World.ROUND; Span<double> o = stackalloc double[6]; var q4 = new[] { 0.62f, 0.76f, 0.88f, 1f };
        List<float> X = new(), Y = new(); List<int> all(List<float> l) => Enumerable.Range(0, l.Count).ToList();
        for (int f = 0; f < W.NF; f++)
        {
            int x = W.F[f * 4], y = W.F[f * 4 + 1], z = W.F[f * 4 + 2], d = W.F[f * 4 + 3], cx = x / CELL, cz = z / CELL, cy = y < World.TOWN - 1 ? 0 : 1; // unten und oben getrennt: Tunnel sieht man selten
            if (!parts.TryGetValue((cx, cy, cz), out var P)) parts[(cx, cy, cz)] = P = new Piece { At = new(cx * CELL + 7, cy == 1 ? 10 : 2, cz * CELL + 7) };
            var N = World.DIRS[d]; var tu = World.DIRS[World.TANG[d][0]]; var tv = World.DIRS[World.TANG[d][2]]; int Rd(int i) => W.Rad[f * 4 + i]; bool Kd(int i) => W.Kind[f * 4 + i] != 0;
            // Jedes Feld wird nur dort feiner unterteilt, wo eine Kante gerundet ist
            static void Lines(List<float> l, bool lo, bool hi, bool taper) { l.Clear(); l.Add(0); if (lo) { l.Add(R * 0.25f); l.Add(R * 0.5f); l.Add(R * 0.75f); l.Add(R); } if (taper) { if (!lo) l.Add(R); l.Add(0.4f); l.Add(0.5f); l.Add(0.6f); l.Add(1 - R); } if (hi) { if (!taper) l.Add(1 - R); l.Add(1 - R * 0.75f); l.Add(1 - R * 0.5f); l.Add(1 - R * 0.25f); } l.Add(1); }
            bool u0 = Kd(1) && (Rd(0) | Rd(2)) != 0, u1 = Kd(0) && (Rd(1) | Rd(3)) != 0, v0 = Kd(3) && (Rd(0) | Rd(1)) != 0, v1 = Kd(2) && (Rd(2) | Rd(3)) != 0;
            Lines(X, u0, u1, (Kd(3) && Rd(0) != Rd(1)) || (Kd(2) && Rd(2) != Rd(3))); Lines(Y, v0, v1, (Kd(1) && Rd(0) != Rd(2)) || (Kd(0) && Rd(1) != Rd(3)));
            var a = new float[4]; for (int i = 0; i < 4; i++) { int u = (i & 1) != 0 ? 1 : -1, v = (i & 2) != 0 ? 1 : -1; int T(int p, int r) => W.Solid(x + N[0] + tu[0] * p + tv[0] * r, y + N[1] + tu[1] * p + tv[1] * r, z + N[2] + tu[2] * p + tv[2] * r) ? 1 : 0; int e1 = T(u, 0), e2 = T(0, v); a[i] = q4[e1 + e2 == 2 ? 0 : 3 - e1 - e2 - T(u, v)]; }
            int b0 = P.P.Count, w = X.Count; float ax = d == 2 ? 1 : d == 3 ? -1 : d < 2 ? 2 : 3;
            foreach (float v in Y) foreach (float u in X)
            {
                W.Surf(f, u - 0.5, v - 0.5, o); P.P.Add(new Vector3((float)o[0], (float)o[1], (float)o[2]) - P.At); P.N.Add(new((float)o[3], (float)o[4], (float)o[5])); P.Uv.Add(new(u, v));
                P.C.Add(f); P.C.Add(W.Deco[f]); P.C.Add(ax); P.C.Add((a[0] * (1 - u) + a[1] * u) * (1 - v) + (a[2] * (1 - u) + a[3] * u) * v);
            }
            static List<int> Coarse(List<float> l) { var r = new List<int>(); for (int i = 0; i < l.Count; i++) { float e = Math.Min(l[i], 1 - l[i]); if (e < 1e-6 || Math.Abs(e - R / 2) < 1e-6 || Math.Abs(e - R) < 1e-6 || e == 0.5f) r.Add(i); } return r; }
            bool flip = new Vector3(tu[0], tu[1], tu[2]).Cross(new(tv[0], tv[1], tv[2])).Dot(new(N[0], N[1], N[2])) > 0; // Godot erwartet Vorderseiten im Uhrzeigersinn
            foreach (var (idx, I, J) in new[] { (P.Near, all(X), all(Y)), (P.Far, Coarse(X), Coarse(Y)) })
                for (int j = 0; j < J.Count - 1; j++) for (int i = 0; i < I.Count - 1; i++) { int p = b0 + J[j] * w, q = b0 + J[j + 1] * w, m = I[i], n = I[i + 1]; if (flip) idx.AddRange(new[] { p + m, q + n, p + n, p + m, q + m, q + n }); else idx.AddRange(new[] { p + m, p + n, q + n, p + m, q + n, q + m }); }
        }
        var res = new List<(Vector3, ArrayMesh, ArrayMesh, Aabb)>();
        foreach (var P in parts.Values)
        {
            ArrayMesh Mesh0(List<int> idx)
            {
                var g = new Godot.Collections.Array(); g.Resize((int)Mesh.ArrayType.Max); g[(int)Mesh.ArrayType.Vertex] = P.P.ToArray(); g[(int)Mesh.ArrayType.Normal] = P.N.ToArray(); g[(int)Mesh.ArrayType.TexUV] = P.Uv.ToArray(); g[(int)Mesh.ArrayType.Custom0] = P.C.ToArray(); g[(int)Mesh.ArrayType.Index] = idx.ToArray();
                var m = new ArrayMesh(); m.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, g, flags: (Mesh.ArrayFormat)((long)Mesh.ArrayCustomFormat.RgbaFloat << (int)Mesh.ArrayFormat.FormatCustom0Shift)); return m;
            }
            var near = Mesh0(P.Near); res.Add((P.At, near, Mesh0(P.Far), near.GetAabb()));
        }
        return res;
    }

    // ---------- Muster ----------
    static ImageTexture3D noise; static ImageTexture cells;
    static ImageTexture3D Noise() // Zufallswerte im Würfel, die Grafikkarte mischt dazwischen
    {
        if (noise != null) return noise; var r = new Rng(5); var L = new Godot.Collections.Array<Image>();
        for (int z = 0; z < 32; z++) { var b = new byte[32 * 32]; for (int i = 0; i < b.Length; i++) b[i] = (byte)(r.Next() * 255.99); L.Add(Image.CreateFromData(32, 32, false, Image.Format.R8, b)); }
        noise = new ImageTexture3D(); noise.Create(Image.Format.R8, 32, 32, 32, false, L); return noise;
    }
    static ImageTexture Cells() // Fugenmuster: Abstand zwischen nächster und zweitnächster Platte
    {
        if (cells != null) return cells; const int C = 16, PX = 64, Z = C * PX; var r = new Rng(9); var c = new Vector2[C * C]; for (int i = 0; i < c.Length; i++) c[i] = new((float)(0.5 + 0.36 * (r.Next() * 2 - 1)), (float)(0.5 + 0.36 * (r.Next() * 2 - 1)));
        var b = new byte[Z * Z]; System.Threading.Tasks.Parallel.For(0, Z, y =>
        {
            for (int x = 0; x < Z; x++) { float gx = (x + 0.5f) / PX, gy = (y + 0.5f) / PX, d1 = 9, d2 = 9; int ix = x / PX, iy = y / PX; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { var p = c[(iy + j + C) % C * C + (ix + i + C) % C]; float dx = ix + i + p.X - gx, dy = iy + j + p.Y - gy, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; } b[y * Z + x] = (byte)Math.Min(255, (MathF.Sqrt(d2) - MathF.Sqrt(d1)) * 4 * 255); }
        });
        var im = Image.CreateFromData(Z, Z, false, Image.Format.R8, b); im.GenerateMipmaps(); return cells = ImageTexture.CreateFromImage(im);
    }
}
