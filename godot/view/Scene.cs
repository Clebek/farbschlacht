// Farbschlacht: 3D-Darstellung. Liest nur aus dem Spielzustand.
using System;
using System.Collections.Generic;
using System.Linq;
using Godot;
using Farbschlacht.Sim;

namespace Farbschlacht.View;

public sealed partial class Scene : Node3D
{
    const float MID = World.MID, K = (float)World.K;
    public Camera3D Cam; public Game Game; public string Mode = "orbit"; public GoalV[] Goals; public float Mix = 1, Orbit = 0.6f, Over, Pitch = 0.5f, Dist = 7, Shake; public bool Snap;
    public Vector3 Up = Vector3.Up, Fwd = Vector3.Right; public Film.Player Film;
    City city; SnailV[] snails; Node3D root; DirectionalLight3D sun; Godot.Environment env; MeshInstance3D sea, rain; ShaderMaterial seaMat; MultiMesh drops; readonly List<(Node3D o, float h, float r)> block = new();
    readonly Random rnd = new(); float time, rainAmt, pRain, pHeat, hot, seaY, camD, lookT; Vector3 at; bool flew;
    struct Drop { public Vector3 P, V; public Color C; public float L, S; }
    readonly Drop[] drop = new Drop[260]; int dropI;

    public override void _Ready()
    {
        Cam = new Camera3D { Fov = 58, Near = 0.1f, Far = 420, Current = true }; AddChild(Cam);
        env = new Godot.Environment { BackgroundMode = Godot.Environment.BGMode.Color, BackgroundColor = new("8fdcec"), AmbientLightSource = Godot.Environment.AmbientSource.Disabled, ReflectedLightSource = Godot.Environment.ReflectionSource.Disabled, TonemapMode = Godot.Environment.ToneMapper.Linear,
            FogEnabled = true, FogMode = Godot.Environment.FogModeEnum.Depth, FogDepthBegin = 60, FogDepthEnd = 170, FogDepthCurve = 1, FogDensity = 1, FogSkyAffect = 0 };
        AddChild(new WorldEnvironment { Environment = env });
        sun = new DirectionalLight3D { ShadowEnabled = true, LightSpecular = 0, ShadowBias = 0.03f, ShadowNormalBias = 1.0f, DirectionalShadowMode = DirectionalLight3D.ShadowMode.Parallel2Splits, DirectionalShadowSplit1 = 0.22f, DirectionalShadowBlendSplits = false, DirectionalShadowFadeStart = 0.9f };
        if (RenderingServer.GetCurrentRenderingMethod() == "gl_compatibility") { sun.ShadowNormalBias = 2; env.FogEnabled = false; } // ohne Vulkan sonst Streifen auf den Dächern und doppelter Dunst in der Ferne
        AddChild(sun); sun.LookAtFromPosition(new Vector3(26, 44, 18) * K, new(0, 5, 0));
        var sky = Mats.New("sky"); sky.RenderPriority = 100; // Himmel und Meer zuletzt, damit verdeckte Stellen nichts kosten
        AddChild(new MeshInstance3D { Mesh = Figures.MeshOf(Shape.Sphere(190, 24, 16), sky), Position = new(MID, 0, MID), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off });
        seaMat = Mats.New("sea"); seaMat.RenderPriority = 99; sea = new MeshInstance3D { Mesh = Figures.MeshOf(Shape.Ring(0.001f, 188, 48), seaMat), Position = new(MID, 0, MID), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(sea);
        Figures.Rocks(this); MakeDrops(); MakeRain();
    }

    // ---------- Aufbau einer Partie ----------
    public void Load(Game g)
    {
        Film = null; Game = g; root?.QueueFree(); root = new Node3D(); AddChild(root); block.Clear(); var W = g.W;
        if (coastOf != W.Map.Id) { coastOf = W.Map.Id; seaMat.SetShaderParameter("coast", Coast(W)); } city = new City(W); root.AddChild(city); for (int f = 0; f < W.NF; f++) city.Put(g.Own, g.Amt, g.Lev, f); g.Dirty.Clear();
        Goals = W.Goals.Select(x => Figures.Goal(root, x)).ToArray(); foreach (var v in Goals) block.Add((v.O, v.H, v.G.R + 0.75f)); foreach (var b in W.Bases) if (b.Start == null) block.Add((Figures.Base(root, b), 2, 1.75f)); finds.Clear(); if (g is Campaign C) { foreach (var x in C.Pots) finds.Add((x, Figures.Find(root, W, x, true, Mats.Col[g.Human.Team]), true)); foreach (var x in C.Pearls) finds.Add((x, Figures.Find(root, W, x, false, Colors.White), false)); }
        snails = g.Snails.Select(s => Figures.Snail(root, s, s == g.Human)).ToArray(); for (int i = 0; i < drop.Length; i++) drop[i].L = 0;
        rainAmt = 0; Mode = "orbit"; Orbit = 0.6f; Over = 0; seaY = (float)g.Sea; hot = pRain = pHeat = 0; Apply();
    }
    // Abstand zur Küste je Meter, für Brandung und Farbe des Wassers. Rot: bei Ebbe, Grün: bei Flut
    readonly List<(Find f, Node3D o, bool pot)> finds = new(); // Farbtöpfe und Perlen der Kampagne
    string coastOf;
    static ImageTexture Coast(World W)
    {
        const int n = 128, o = World.MID - n / 2, far = 31; var d = new byte[n * n * 2]; var row = new int[n * n];
        for (int c = 0; c < 2; c++)
        {
            int y = c * 5;
            for (int z = 0; z < n; z++) { int k = far; for (int x = 0; x < n; x++) { k = W.Solid(x + o, y, z + o) ? 0 : k + 1; row[z * n + x] = Math.Min(far, k); } k = far; for (int x = n - 1; x >= 0; x--) { k = W.Solid(x + o, y, z + o) ? 0 : k + 1; row[z * n + x] = Math.Min(row[z * n + x], k); } }
            for (int z = 0; z < n; z++) for (int x = 0; x < n; x++) { int m = far * far; for (int j = Math.Max(0, z - far); j <= Math.Min(n - 1, z + far); j++) { int r = row[j * n + x]; m = Math.Min(m, r * r + (j - z) * (j - z)); } d[(z * n + x) * 2 + c] = (byte)(Math.Sqrt(m) * 8); }
        }
        return ImageTexture.CreateFromImage(Image.CreateFromData(n, n, false, Image.Format.Rg8, d));
    }
    /// <summary>Schnecke neu aufbauen, wenn Rolle oder eigene Schnecke wechselt.</summary>
    public void Redo(Snail s) { int i = Array.IndexOf(Game.Snails, s); snails[i].Root.QueueFree(); snails[i].Gull.O.QueueFree(); snails[i] = Figures.Snail(root, s, s == Game.Human); }

    void MakeDrops() { drops = new MultiMesh { TransformFormat = MultiMesh.TransformFormatEnum.Transform3D, UseColors = true, Mesh = Figures.MeshOf(Shape.Sphere(0.11f, 8, 6), Mats.Toon) }; drops.InstanceCount = drop.Length; drops.VisibleInstanceCount = 0; AddChild(new MultiMeshInstance3D { Multimesh = drops, CustomAabb = new Aabb(-100, -50, -100, 400, 200, 400) }); }
    public void Splash(Vector3 p, Vector3 n, Color c, int k, float pw = 1)
    {
        float R() => (float)rnd.NextDouble();
        for (int i = 0; i < k; i++) { int j = dropI = (dropI + 1) % drop.Length; drop[j] = new Drop { P = p, V = new Vector3(R() - 0.5f, R() - 0.5f, R() - 0.5f) * 3.4f * pw + n * 2.6f * pw, L = 0.6f + R() * 0.4f, S = 0.5f + R(), C = c }; }
    }
    void MakeRain()
    {
        const int N = 1500; var P = new Vector3[N * 4]; var U = new Vector2[N * 4]; var I = new int[N * 6]; float R() => (float)rnd.NextDouble();
        for (int i = 0; i < N; i++) { var p = new Vector3(R() * 44 - 22, R() * 24, R() * 44 - 22); for (int k = 0; k < 4; k++) { P[i * 4 + k] = p; U[i * 4 + k] = new(k % 2 * 2 - 1, k / 2); } int o = i * 4; new[] { o, o + 1, o + 2, o + 1, o + 3, o + 2 }.CopyTo(I, i * 6); }
        var a = new Godot.Collections.Array(); a.Resize((int)Mesh.ArrayType.Max); a[(int)Mesh.ArrayType.Vertex] = P; a[(int)Mesh.ArrayType.TexUV] = U; a[(int)Mesh.ArrayType.Index] = I; var m = new ArrayMesh(); m.AddSurfaceFromArrays(Mesh.PrimitiveType.Triangles, a); m.SurfaceSetMaterial(0, Mats.New("rain"));
        rain = new MeshInstance3D { Mesh = m, Visible = false, CustomAabb = new Aabb(-30, -10, -30, 60, 40, 60), CastShadow = GeometryInstance3D.ShadowCastingSetting.Off }; AddChild(rain);
    }

    // ---------- Zeitraffer ----------
    public void StartFilm(Film.Player p) { Film = p; Mode = "film"; for (int f = 0; f < Game.W.NF; f++) city.Put(p.Own, p.Amt, p.Lev, f); }
    readonly HashSet<int> fresh = new();
    public Film.Shot ShowFilm(int to) { fresh.Clear(); var s = Film.Seek(to, f => fresh.Add(f)); foreach (int f in fresh) city.Put(Film.Own, Film.Amt, Film.Lev, f); return s; }
    public void StopFilm() { if (Film == null) return; Film = null; for (int f = 0; f < Game.W.NF; f++) city.Put(Game.Own, Game.Amt, Game.Lev, f); }

    // ---------- Kamera ----------
    static Vector3 V3(double[] p) => new((float)p[0], (float)p[1], (float)p[2]);
    static readonly Vector3[] DIR = World.DIRS.Select(d => new Vector3(d[0], d[1], d[2])).ToArray();
    static Quaternion Between(Vector3 a, Vector3 b)
    {
        float r = a.Dot(b) + 1; if (r < 1e-5f) return (Math.Abs(a.X) > Math.Abs(a.Z) ? new Quaternion(-a.Y, a.X, 0, 0) : new Quaternion(0, -a.Z, a.Y, 0)).Normalized();
        var c = a.Cross(b); return new Quaternion(c.X, c.Y, c.Z, r).Normalized();
    }
    static float Ease(float k, float dt) => 1 - Mathf.Exp(-k * dt);
    public void Look(float dx, float dy) { Fwd = Fwd.Rotated(Up, -dx); Pitch = Mathf.Clamp(Pitch + dy, -0.05f, 1.35f); lookT = 1.6f; }
    /// <summary>Richtung aus Tasten: relativ zur Kamera, auf die Fläche unter der Schnecke gedreht.</summary>
    public double[] Wish(float f, float r)
    {
        if (f == 0 && r == 0) return null; var w = (Fwd * f + Fwd.Cross(Up) * r).Normalized(); w = Between(Up, DIR[Game.W.Dir[Game.Human.Face]]) * w; return new double[] { w.X, w.Y, w.Z };
    }
    // Boden unter der Schnecke. Die Regeln rechnen in festen Schritten; dazwischen wird die Lage gemischt, sonst ruckelt es
    (Vector3 p, Vector3 n) Ground(Snail s)
    {
        var a = Under(s.Face, s.P); if (Mix >= 1 || s.LastFace < 0 || Math.Abs(s.LastP[0] - s.P[0]) + Math.Abs(s.LastP[1] - s.P[1]) + Math.Abs(s.LastP[2] - s.P[2]) >= 0.6) return a;
        var b = Under(s.LastFace, s.LastP); return (b.p.Lerp(a.p, Mix), b.n.Lerp(a.n, Mix).Normalized());
    }
    (Vector3 p, Vector3 n) Under(int face, double[] p) { var (u, v) = Game.W.Uv(face, p); Span<double> o = stackalloc double[6]; Game.W.Surf(face, u, v, o); return (new((float)o[0], (float)o[1], (float)o[2]), new Vector3((float)o[3], (float)o[4], (float)o[5]).Normalized()); }
    void Follow(float dt, bool snap)
    {
        var h = Game.Human; var (hp, n) = Ground(h); var st = Quaternion.Identity.Slerp(Between(Up, n), snap ? 1 : Ease(4.5f, dt)).Normalized();
        Up = (st * Up).Normalized(); Fwd = st * Fwd; Fwd = (Fwd - Up * Fwd.Dot(Up)).Normalized(); lookT = Math.Max(0, lookT - dt);
        if (h.Moving && lookT <= 0) { var d = Between(DIR[Game.W.Dir[h.Face]], Up) * V3(h.H); float a = Mathf.Atan2(Fwd.Cross(d).Dot(Up), Fwd.Dot(d)); if (Math.Abs(a) < 2.5f) Fwd = Fwd.Rotated(Up, a * Ease(1.3f, dt)).Normalized(); }
        var tgt = hp + Up * 0.9f; at = snap || at.DistanceTo(tgt) > 12 ? tgt : at.Lerp(tgt, Ease(14, dt)); var dir = Fwd * -Mathf.Cos(Pitch) + Up * Mathf.Sin(Pitch);
        // etwas näher heran, wenn eine Mauer im Weg ist; den Rest erledigt das Sichtloch
        float far = 1; for (; far < Dist; far += 0.25f) { var p = at + dir * far; if (Game.W.Solid((int)M.Round(p.X), (int)Math.Floor(p.Y), (int)M.Round(p.Z))) break; }
        float want = Math.Max(Math.Min(Dist, 2.8f), Math.Min(Dist, far - 0.3f)); camD = snap || camD == 0 ? want : camD + (want - camD) * Ease(want < camD ? 9 : 3, dt);
        Cam.LookAtFromPosition(at + dir * camD, at + Up * 0.35f, Up);
    }
    void OrbitCam(float dt, float r, float h, float sp) { bool small = Game is Campaign; if (small) { r *= 0.62f; h = 6 + (h - 5) * 0.62f; } Orbit += dt * sp; Cam.LookAtFromPosition(new(MID + Mathf.Cos(Orbit) * r, h, MID + Mathf.Sin(Orbit) * r), new(MID, Mode == "end" ? 7 - 15 * Over : small ? 10 : 6, MID), Vector3.Up); }
    /// <summary>Bildschirmposition für die Wegweiser: -1 bis 1, dazu ob der Ort hinter der Kamera liegt.</summary>
    public (float x, float y, bool back) Screen(double x, double y, double z)
    {
        var c = Cam.GlobalTransform.AffineInverse() * new Vector3((float)x, (float)y, (float)z); bool back = c.Z > 0; var size = GetViewport().GetVisibleRect().Size; float t = Mathf.Tan(Mathf.DegToRad(Cam.Fov) / 2), w = Math.Max(1e-4f, Math.Abs(c.Z)), sx = c.X / w / t / (size.X / size.Y), sy = c.Y / w / t;
        if (back) { float l = Math.Max(Math.Max(Math.Abs(sx), Math.Abs(sy)), 0.01f); sx /= l / 2; sy /= l / 2; } return (sx, sy, back);
    }

    // ---------- Bild ----------
    static void G(string name, Variant v) => RenderingServer.GlobalShaderParameterSet(name, v);
    public void Update(float dt)
    {
        var g = Game; var W = g.W; time += dt; float t = time; var ph = g.Phase; if (g.Over) g.Animate(dt);
        Phase fp = Film?.Now is { } shot && shot.Pi < Data.Phases.Length ? Data.Phases[shot.Pi] : null; string fk = Film != null ? fp?.Kind ?? "calm" : null; // Wetter im Zeitraffer
        double sy = Film != null ? fp?.Tide == true ? World.FLOOD : World.EBB : g.Over ? World.EBB : g.Sea; seaY += (float)(sy - seaY) * Ease(Film != null ? 3 : 5, dt); sea.Position = new(MID, seaY + 0.03f * Mathf.Sin(t * 1.1f), MID);
        seaMat.SetShaderParameter("flood", (float)M.Clamp((seaY - 0.8) / 0.4, 0, 1));
        if (Film != null) g.Dirty.Clear(); else if (g.Dirty.Count > 0) { foreach (int f in g.Dirty.L) city.Put(g.Own, g.Amt, g.Lev, f); g.Dirty.Clear(); }
        city.Upload();
        bool live = !g.Over && ph != null; float wet = fk != null ? fk == "rain" ? 1 : 0 : live && ph.Kind == "rain" ? 1 : live && ph.Id == "light" ? 0.45f : 0; var al = g.Alarm; float pre = al != null ? (float)M.Clamp(1 - g.Left / g.WarnTime, 0, 1) * 1.6f : 0; pre = Math.Min(1, pre);
        pRain += ((al?.Kind == "rain" ? pre : 0) - pRain) * Ease(1.5f, dt); pHeat += ((al?.Kind == "heat" ? pre : 0) - pHeat) * Ease(1.5f, dt); // Wolken ziehen auf oder das Licht wird glühend
        rainAmt += (wet - rainAmt) * Ease(1.6f, dt); float ra = Math.Max(rainAmt, pRain * 0.75f); hot += (((fk != null ? fk == "heat" : live && g.Heat) ? 1 : 0) - hot) * Ease(1.8f, dt); float ho = Math.Max(hot, pHeat * (0.75f + 0.12f * Mathf.Sin(t * 7)));
        sun.LightEnergy = (2.1f - 1.3f * ra + 0.5f * ho) / Mathf.Pi; sun.LightColor = Mats.Blend(new("fff1d8"), new("ffe0a6"), ho); env.FogLightColor = Mats.Blend(new("bfe9f7"), new("75879b"), ra);
        float hemi = (1.75f - 0.25f * ra) / Mathf.Pi; G("fs_sky", Mats.V(Mats.Blend(Colors.White, new("fff0d6"), ho).SrgbToLinear()) * hemi); G("fs_ground", Mats.V(new Color("cfe2ff").SrgbToLinear()) * hemi);
        G("fs_storm", ra); G("fs_glow", ho); G("fs_heat", hot); G("fs_wet", Math.Max(0, rainAmt - 0.45f)); G("fs_sea", seaY);
        foreach (var v in snails) SnailPose(v, dt, t);
        CameraStep(dt); bool hole = Mode == "play" && !flew && g.Human != null;
        if (g.Human != null) { var pl = V3(g.Human.P) + Up * 0.5f; G("fs_player", pl); G("fs_up", Up); city.SightLine(hole, Cam.Position, pl); } else city.SightLine(false, default, default);
        foreach (var v in Goals) GoalPose(v, dt, t);
        foreach (var (f, o, pot) in finds) { float k = o.Scale.X + ((f.Used ? 0 : 1) - o.Scale.X) * Ease(9, dt); o.Visible = k > 0.02f; o.Transform = new Transform3D(new Basis(Vector3.Up, t * (pot ? 0.6f : 1.6f) % Mathf.Tau) * Basis.FromScale(Vector3.One * Math.Max(0.01f, k)), new(0, pot ? 0 : 0.08f * Mathf.Sin(t * 2.4f + f.Face), 0)); }
        // Objekte und andere Schnecken ausblenden, die direkt vor der Kamera stehen
        foreach (var (o, h, r) in block) o.Visible = !Hides(o.Position, h, r); foreach (var v in Goals) if (v.Bomb != null && (v.Face < 0 || Film != null)) v.O.Visible = false;
        foreach (var v in snails) v.Root.Visible = Mode != "film" && (v.S == g.Human || !Hides(v.Root.Position, 0.7f, 0.7f));
        int alive = 0; for (int i = 0; i < drop.Length; i++) { ref var d = ref drop[i]; if (d.L <= 0) continue; d.L -= dt; d.V.Y -= 9 * dt; d.P += d.V * dt; if (d.L <= 0) continue; drops.SetInstanceColor(alive, d.C); drops.SetInstanceTransform(alive++, new Transform3D(Basis.FromScale(Vector3.One * d.S * Math.Min(1, d.L * 3)), d.P)); }
        drops.VisibleInstanceCount = alive;
        rain.Visible = fk != null ? fk == "rain" : live && ph.Kind == "rain"; if (rain.Visible) rain.Position = Mode == "play" ? at : new(MID, 11, MID);
        if (Shake > 0) { Shake -= dt; Cam.Position += new Vector3((float)rnd.NextDouble() - 0.5f, (float)rnd.NextDouble() - 0.5f, 0) * 0.12f * Shake; }
        float reach = Mode == "play" ? one ? 42 : 70 : 170; if (sun.DirectionalShadowMaxDistance != reach) sun.DirectionalShadowMaxDistance = reach;
    }
    bool Hides(Vector3 p, float h, float r)
    {
        if (Mode != "play") return false; var c = Cam.Position; for (int i = 0; i < 9; i++) { var d = c.Lerp(at, i * 0.09f) - p; if (d.Y > -r && d.Y < h && d.X * d.X + d.Z * d.Z < r * r) return true; } return false;
    }
    void CameraStep(float dt)
    {
        var me = Mode == "play" ? snails.FirstOrDefault(v => v.S == Game.Human) : null;
        if (me?.Fly != null) // Kamera begleitet den Flug
        {
            var h = me.Pos; var b = Game.W.Bases[Game.Human.Team]; float a = Mathf.Atan2(h.Z - b.Z, h.X - b.X); var want = new Vector3(h.X + Mathf.Cos(a) * 9, h.Y + 5.5f, h.Z + Mathf.Sin(a) * 9); if (!flew) { at = h; Cam.Position = want; }
            at = at.Lerp(h, Ease(8, dt)); Up = Vector3.Up; Cam.LookAtFromPosition(Cam.Position.Lerp(want, Ease(2.5f, dt)), at + new Vector3(0, 0.8f, 0), Vector3.Up); flew = true; return;
        }
        switch (Mode)
        {
            case "play": Follow(dt, Snap || flew); Snap = flew = false; break;
            case "map": OrbitCam(dt, 26 * K, 5 + 40 * K, 0.05f); break;
            case "film": Orbit += dt * 0.07f; float cx = Mathf.Cos(Orbit), cz = Mathf.Sin(Orbit); Cam.LookAtFromPosition(new(MID + cx * 30, 78, MID + cz * 30), new(MID + cx * 8, 0, MID + cz * 8), Vector3.Up); break;
            case "end": Over = Math.Min(1, Over + dt / 5); float e = 1 - Mathf.Pow(1 - Over, 3); OrbitCam(dt, 14 + 24 * K * e, 15 + 24 * K * e, 0.13f); break;
            default: OrbitCam(dt, 31 * K, 5 + 19 * K, 0.06f); break;
        }
    }

    void SnailPose(SnailV v, float dt, float t)
    {
        var s = v.S; if (s.Gull && s.Port > 0 && Film == null) { FlyPose(v, dt, t); return; }
        if (v.Fly != null) { v.Fly = null; v.Gull.O.Visible = false; }
        var (p, n) = Ground(s); v.Up = v.Up.Lerp(n, Ease(16, dt)); if (v.Up.LengthSquared() < 0.05f) v.Up = n; v.Up = v.Up.Normalized(); v.Pos = v.Pos.DistanceTo(p) > 2 ? p : v.Pos.Lerp(p, Ease(22, dt));
        var f = V3(s.H); f -= v.Up * f.Dot(v.Up); if (f.LengthSquared() < 0.01f) { f = Math.Abs(v.Up.Z) < 0.9f ? Vector3.Back : Vector3.Right; f -= v.Up * f.Dot(v.Up); } f = f.Normalized();
        v.Q = v.Q.Slerp(new Basis(v.Up.Cross(f), v.Up, f).Orthonormalized().GetRotationQuaternion(), Ease(10, dt)).Normalized(); float size = (float)s.R.Size * 1.12f; v.Root.Transform = new Transform3D(new Basis(v.Q) * Basis.FromScale(Vector3.One * size), v.Pos);
        bool hid = s.Port > 0, cry = s.Distress && !hid; v.Mv += ((s.Moving ? 1 : 0) - v.Mv) * Ease(9, dt); v.Ph += dt * (3 + 9 * v.Mv * (float)s.Spd); v.Hd += ((hid ? 1 : 0) - v.Hd) * Ease(6, dt);
        float w = Mathf.Sin(v.Ph) * (0.03f + 0.09f * v.Mv), fl = (float)(s.Tank / s.Cap), ft = Math.Max(0.15f, 1 - 0.85f * v.Hd); v.Body.Scale = new(1 - w * 0.5f, 1 + w * 0.4f, 1 + w); v.Foot.Scale = new(ft * (0.88f + 0.14f * fl), ft, ft);
        v.Shell.Transform = new Transform3D(Basis.FromEuler(new(hid ? t * 5 % Mathf.Tau : Mathf.Sin(v.Ph) * 0.05f * v.Mv, 0, cry ? Mathf.Sin(t * 22) * 0.1f : 0)) * Basis.FromScale(Vector3.One * (0.84f + 0.2f * fl)), v.Shell.Position);
        for (int i = 0; i < 2; i++) { var (st, e) = v.Eyes[i]; st.Transform = new Transform3D(Basis.FromEuler(new(0.28f + Mathf.Sin(v.Ph * 0.5f + i) * 0.1f + (cry ? 0.6f : 0), 0, i == 0 ? 0.22f : -0.22f), EulerOrder.Xyz) * Basis.FromScale(Vector3.One * Math.Max(0.01f, 1 - v.Hd)), st.Position); e.Scale = new(1, (t * 0.9f + s.Id * 1.37f) % 3.4f < 0.12f ? 0.12f : 1, 1); }
        if (s.Giving != 0 && rnd.NextDouble() < dt * 26) Splash(new((float)(s.P[0] + n.X * 0.5 + s.H[0] * 0.5), (float)(s.P[1] + n.Y * 0.6 + 0.3), (float)(s.P[2] + n.Z * 0.5 + s.H[2] * 0.5)), n, Mats.Col[s.Team], 1, 0.9f);
    }
    // Weggespült: hinaus aufs Meer treiben, von der Möwe gepackt werden, über der Basis fallen
    void FlyPose(SnailV v, float dt, float t)
    {
        var s = v.S; var b = Game.W.Bases[s.Team]; var G = v.Gull; float port = (float)s.Port;
        if (v.Fly == null) { float a = (float)Math.Atan2(s.P[2] - MID, s.P[0] - MID); var d = new Vector3(Mathf.Cos(a), 0, Mathf.Sin(a)); var m = new Vector3(MID, 0, MID); v.Fly = new Flight { D = Math.Max(6, port), From = m + d * 37.5f, Sea = m + d * 44 }; }
        var f = v.Fly; const float T1 = 2.6f, T2 = 4.2f, drop = 0.7f; float k = Math.Max(0, f.D - port); var top = new Vector3(b.X, b.Y + 9, b.Z); static float Sm(float x) { x = Mathf.Clamp(x, 0, 1); return x * x * (3 - 2 * x); } f.Sea.Y = seaY; Vector3 look = top - f.Sea, p; bool air = false;
        if (k < T1) { p = f.From.Lerp(f.Sea, Sm(k / T1)); p.Y = seaY + 0.1f * Mathf.Sin(t * 5); }
        else if (k < T2) { p = f.Sea; p.Y += 0.12f * Mathf.Sin(t * 4); }
        else if (port > drop) { float q = Sm((k - T2) / Math.Max(1, f.D - drop - T2)); p = f.Sea.Lerp(top, q); p.Y += 16 * Mathf.Sin(q * Mathf.Pi); air = true; }
        else { float q = 1 - port / drop; p = top; p.Y = top.Y + (b.Y + 0.2f - top.Y) * q * q; }
        if (!f.On || v.Pos.DistanceTo(p) > 14) { f.On = true; v.Pos = p; } else v.Pos = v.Pos.Lerp(p, Ease(9, dt));
        var rot = Basis.FromEuler(new((air ? 0.3f : 0.15f) * Mathf.Sin(t * 3), t * (air ? 0.4f : 1.6f) % Mathf.Tau, air ? 0 : 0.35f * Mathf.Sin(t * 2.3f)), EulerOrder.Xyz); v.Root.Transform = new Transform3D(rot * Basis.FromScale(Vector3.One * (float)s.R.Size * 1.12f), v.Pos); v.Q = rot.GetRotationQuaternion(); v.Up = Vector3.Up;
        G.O.Visible = k > T1 - 0.6f;
        if (G.O.Visible)
        {
            var c = v.Pos; c.Y += 1.55f; if (k < T2) { float e = 1 - Sm((k - T1 + 0.6f) / (T2 - T1 + 0.6f)); c += new Vector3(e * 14, e * 13, 0); look = v.Pos - c; } else if (port <= drop) { float e = 1 - port / drop; c = top + look.Normalized() * e * 6; c.Y += 1.6f + e * 3; }
            G.O.Position = c; look.Y = 0; if (look.LengthSquared() > 0.01f) G.O.Rotation = new(0, Mathf.Atan2(look.X, look.Z), 0); foreach (var (h, w) in G.Wings) h.Rotation = new(0, 0, w * (0.15f + 0.6f * Mathf.Sin(t * 9)));
        }
        for (int i = 0; i < 2; i++) { var (st, e) = v.Eyes[i]; st.Scale = Vector3.One; st.Rotation = new(0.28f + 0.3f * Mathf.Sin(t * 6), 0, i == 0 ? 0.22f : -0.22f); e.Scale = Vector3.One; }
        v.Foot.Scale = Vector3.One; v.Shell.Rotation = Vector3.Zero; v.Shell.Scale = Vector3.One * 0.86f; v.Body.Scale = Vector3.One; v.Hd = 0;
    }

    void GoalPose(GoalV v, float dt, float t)
    {
        var g = v.G; var G = Game; var a = v.Shown;
        if (v.Boat != null) { v.Boat.Position = new(0, seaY - 0.07f + Mathf.Sin(t * 1.3f + g.Id) * 0.07f, 0); var r = v.Boat.Rotation; r.Z = Mathf.Sin(t * 0.9f + g.Id) * 0.05f; v.Boat.Rotation = r; v.Range(seaY - 0.12f, seaY + 1.18f); }
        if (v.Bomb != null)
        {
            if (Film != null || g.Face < 0) { v.O.Visible = false; v.Face = -1; return; } v.O.Visible = true;
            if (v.Face != g.Face) { v.Face = g.Face; v.O.Position = new((float)g.X, (float)g.Y, (float)g.Z); v.Born = 0; Array.Clear(a); if (g.Dir < 0) v.Range((float)g.Y + 0.1f, (float)g.Y + 1.34f); else { float y = (float)g.Y + DIR[g.Dir].Y * 0.72f; v.Range(y - 0.62f, y + 0.62f); v.O.Quaternion = Between(Vector3.Up, DIR[g.Dir]); } }
            v.Born = Math.Min(1, v.Born + dt * 1.6f); double n = G.Need(g); float sum = (float)(a.Sum() / n); for (int i = 0; i < 4; i++) a[i] += (g.Amt[i] - a[i]) * Ease(7, dt); v.Stack(a, 1 / n); v.Band(4, new("f4f8ff")); v.Flush();
            float e = 1 - Mathf.Pow(1 - v.Born, 3), k = e * (1 + Mathf.Sin(t * (4 + 14 * sum)) * (0.03f + 0.07f * sum)); v.Bomb.Transform = new Transform3D(new Basis(Vector3.Up, t * 0.5f) * Basis.FromScale(Vector3.One * Math.Max(0.001f, k)), new(0, (1 - e) * 5, 0)); v.Spark.Scale = Vector3.One * (0.8f + 0.5f * Math.Abs(Mathf.Sin(t * 17))); v.Ring.Scale = Vector3.One * (1 + 0.12f * Mathf.Sin(t * 3)); return;
        }
        if (Film != null) { int o = Film.Now?.Own[g.Id] ?? -1; v.None(); v.Band(4, o >= 0 ? Mats.Col[o] : new("f2f6ff")); v.Flush(); v.Sail(o); if (v.Beam != null) v.Beam.Visible = false; return; }
        string ph = G.Phase?.Id ?? "over"; double need = G.Need(g); int own = g.Owner; for (int i = 0; i < 4; i++) a[i] += (g.Amt[i] - a[i]) * Ease(7, dt); double all = a.Sum(); v.Band(4, own >= 0 ? Mats.Col[own] : new("f2f6ff"));
        if (g.Type == "amph" && ph is "mix" or "build" && g.Pair != null) { int p = g.Pair[0], q = g.Pair[1]; double m = Math.Min(a[p], a[q]) / need, y = m + Math.Abs(a[p] - a[q]) / need / 2; v.Band(0, Mats.Mix[p]); v.Band(1, Mats.Col[a[p] > a[q] ? p : q]); if (y < 0.01) v.None(); else v.Level(m, y, y, y); }
        else if (g.Type == "amph") { if (g.Done && own >= 0) v.None(); else v.Stack(a, 1 / Math.Max(all, 130)); }
        else if (g.Type == "light") { if (G.Over && own >= 0) v.None(); else v.Stack(a, (G is Campaign ? 1 : 0.25) / need); }
        else { int l = 0; for (int i = 1; i < 4; i++) if (a[i] > a[l]) l = i; double y = a[l] / need; v.Band(0, own == l ? Mats.MixD[l] : Mats.Col[l]); if (y < 0.01) v.None(); else v.Level(y, y, y, y); }
        v.Flush(); v.Sail(own); v.Spin?.RotateZ(-dt * (own >= 0 ? 1.1f : 0.25f));
        if (v.Beam != null) { bool on = (g.Done && ph != "over") || (G.Over && own >= 0) || (G.LightOk && ph != "final"); if (v.Beam.Visible != on) { v.Beam.Visible = on; v.Lamp.SetShaderParameter("tint", Mats.V(new Color(on ? "ffe45c" : "dfe9f5"))); } v.Beam.Rotation = new(0, t * 0.8f % Mathf.Tau, 0); }
        v.Bounce = Math.Max(0, v.Bounce - dt * 1.4f); float b = Mathf.Sin(v.Bounce * 14) * v.Bounce * 0.12f; v.O.Scale = new(1 - b, 1 + b * 1.6f, 1 - b);
    }

    // ---------- Grafikstufe ----------
    // Bildzeilen höchstens, Kantenglättung, Schattengröße (0: aus), ein Schattenbereich statt zwei, einfache Muster
    record Level(int Lines, Aa Aa, int Shadow, bool One = false, bool Plain = false);
    enum Aa { Off, Fast, X2, X4 } // Fast: einmal über das fertige Bild, kostet kaum Speicherdurchsatz
    static readonly Dictionary<string, Level> LEVELS = new() { ["hoch"] = new(2160, Aa.X4, 4096), ["mittel"] = new(1080, Aa.Fast, 2048), ["niedrig"] = new(720, Aa.Fast, 0), ["sparsam"] = new(720, Aa.Off, 0, true, true) };
    static readonly Level[] AUTO = { new(1620, Aa.X4, 4096), new(1440, Aa.X2, 2048), new(1200, Aa.X2, 2048), new(1080, Aa.Fast, 2048), new(1080, Aa.Fast, 1536, true), new(900, Aa.Fast, 1536, true), new(900, Aa.Fast, 0), new(720, Aa.Fast, 0), new(720, Aa.Off, 0, true, true), new(600, Aa.Off, 0, true, true) };
    const int SMALL = 5; // Anfang für Grafik, die im Prozessor steckt
    string quality = "auto"; int q, best; float ms = 16, wait, since, calm; double gms; (int q, float ms, int n)? trial;
    public int AutoStep => q;
    Level Now => LEVELS.GetValueOrDefault(quality) ?? AUTO[q];
    public void SetQuality(string k) { quality = k; q = RenderingServer.GetVideoAdapterType() == RenderingDevice.DeviceType.IntegratedGpu ? SMALL : 0; best = 0; trial = null; since = calm = 0; Apply(); }
    float ScaleFor(Level l) => Math.Min(1, l.Lines / (float)Math.Max(1, GetWindow().Size.Y));
    public void Apply() => Use(Now);
    void Use(Level l)
    {
        if (l.Aa == Aa.Fast && RenderingServer.GetCurrentRenderingMethod() == "gl_compatibility") l = l with { Aa = Aa.X2 }; // die schnelle Glättung gibt es nur mit Vulkan
        var vp = GetViewport(); vp.Scaling3DScale = ScaleFor(l); vp.Msaa3D = l.Aa == Aa.X4 ? Viewport.Msaa.Msaa4X : l.Aa == Aa.X2 ? Viewport.Msaa.Msaa2X : Viewport.Msaa.Disabled; vp.ScreenSpaceAA = l.Aa == Aa.Fast ? Viewport.ScreenSpaceAAEnum.Fxaa : Viewport.ScreenSpaceAAEnum.Disabled;
        sun.ShadowEnabled = l.Shadow > 0; one = l.One; city?.Plain(l.Plain); foreach (var x in GetTree().GetNodesInGroup(Figures.LAMPS)) ((Node3D)x).Visible = !l.Plain; if (l.Shadow == 0) return;
        sun.ShadowNormalBias = l.Shadow > 2048 && RenderingServer.GetCurrentRenderingMethod() != "gl_compatibility" ? 1 : 2.2f; // gröbere Schatten brauchen mehr Abstand, sonst Streifen
        sun.DirectionalShadowMode = one ? DirectionalLight3D.ShadowMode.Orthogonal : DirectionalLight3D.ShadowMode.Parallel2Splits; RenderingServer.DirectionalShadowAtlasSetSize(l.Shadow, true);
        RenderingServer.DirectionalSoftShadowFilterSetQuality(l.Shadow > 2048 ? RenderingServer.ShadowQuality.SoftMedium : RenderingServer.ShadowQuality.SoftLow);
    }
    bool one;
    // Automatik: Reicht die Zeit der Grafikkarte nicht für 60 Bilder, sinkt die Qualität, bei großem Rückstand gleich um mehrere Stufen.
    // Verrät die Grafikkarte ihre Zeit nicht, wird probiert: Hilft eine Stufe nicht, liegt es nicht an ihr, und alles bleibt scharf.
    public void TuneSpeed(float frame, double gpu)
    {
        ms = ms * 0.96f + frame * 0.04f; gms = gms * 0.96 + gpu * 0.04; since += frame; if (quality != "auto" || since < 2500 || (wait -= frame) > 0) return;
        if (gms > 0.5) { ByGpu(frame); return; } bool slow = ms > 20.5f;
        if (trial is { } t) { if (ms <= t.ms * 0.93f) trial = null; else { t.n++; trial = t; if (t.n >= 2) { q = t.q; trial = null; wait = 3e5f; Apply(); return; } } }
        if (!slow || q >= AUTO.Length - 1) { if (!slow) trial = null; return; }
        trial ??= (q, ms, 0); Go(Lower(q)); wait = 2500;
    }
    void ByGpu(float frame)
    {
        if (ms > 17.6f && gms > 14 && q < AUTO.Length - 1) { best = q + 1; int n = gms > 34 ? 3 : gms > 22 ? 2 : 1, k = q; while (n-- > 0) k = Lower(k); Go(k); return; }
        // Viel Luft: langsam wieder besser, aber nie zurück auf eine Stufe, die schon zu langsam war
        calm = gms < 7 && ms < 17.6f ? calm + frame : 0; if (calm > 5000 && q > best) Go(q - 1);
    }
    void Go(int k) { q = k; calm = 0; wait = 1200; ms = 16; gms = 8; Apply(); GD.Print($"Grafik: Automatik Stufe {k}"); }
    int Lower(int from) { int k = from; while (k < AUTO.Length - 1) { k++; if (ScaleFor(AUTO[k]) < ScaleFor(AUTO[from]) || AUTO[k] with { Lines = 0 } != AUTO[from] with { Lines = 0 }) break; } return k; } // Stufen überspringen, die an diesem Bildschirm nichts ändern
    // ---------- Messlauf ----------
    /// <summary>Zum Messen: Name einer Stufe, auch „auto5“, danach mit „-“ abgetrennt, was wegfällt oder sich ändert. Leer: wieder normal.</summary>
    public void Try(string k)
    {
        GetViewport().Disable3D = false; city.Visible = true; foreach (var c in root.GetChildren()) if (c is Node3D x && x != city && hid.Remove(x)) x.Visible = true; if (k == "") { quality = before ?? quality; before = null; Apply(); return; }
        before ??= quality; quality = "fest"; var p = k.Split('-'); var l = LEVELS.TryGetValue(p[0], out var y) ? y : AUTO[int.Parse(p[0][4..])];
        foreach (string o in p.Skip(1)) switch (o)
        {
            case "schatten": l = l with { Shadow = 0 }; break; case "glatt": l = l with { Aa = Aa.Off }; break; case "muster": l = l with { Plain = true }; break; case "winzig": l = l with { Lines = 60 }; break;
            case "3d": GetViewport().Disable3D = true; break; case "stadt": city.Visible = false; break;
            case "figuren": foreach (var c in root.GetChildren()) if (c is Node3D x && x != city && x.Visible) { x.Visible = false; hid.Add(x); } break;
        }
        Use(l);
    }
    string before; readonly HashSet<Node3D> hid = new();
#if DEBUG
    public void Count()
    {
        var sum = new Dictionary<string, (long tri, int n)>(); void Walk(Node x, string g) { if (x is City) g = "stadt"; if (x is GeometryInstance3D m && m.IsVisibleInTree()) { Mesh me = (m as MeshInstance3D)?.Mesh ?? (m as MultiMeshInstance3D)?.Multimesh.Mesh; if (me != null) { long t = 0; for (int i = 0; i < me.GetSurfaceCount(); i++) { var a = me.SurfaceGetArrays(i); var ix = a[(int)Mesh.ArrayType.Index]; t += ix.VariantType == Variant.Type.Nil ? 0 : ix.AsInt32Array().Length / 3; } if (m is MultiMeshInstance3D mm) t *= mm.Multimesh.InstanceCount; string k = g + (g == "stadt" ? m.CastShadow == GeometryInstance3D.ShadowCastingSetting.ShadowsOnly ? " schatten" : m.VisibilityRangeEnd > 0 ? " nah" : " fern" : m.CastShadow == GeometryInstance3D.ShadowCastingSetting.Off ? " ohne Schatten" : " mit Schatten"); var o = sum.GetValueOrDefault(k); sum[k] = (o.tri + t, o.n + 1); } } foreach (var c in x.GetChildren()) Walk(c, x == this && c != root ? "umgebung" : g); }
        Walk(this, "figuren"); foreach (var (k, v) in sum) GD.Print($"ZAHL {k}: {v.tri} Dreiecke in {v.n} Netzen");
    }
#endif
}
