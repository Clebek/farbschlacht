// Farbschlacht: Farbfelder verdichten. Bereichscoder, der jeden Messpunkt aus seinen Nachbarn vorhersagt.
// Muss Bit für Bit zu ../net.js passen, damit Browser und Godot in einem Raum spielen können.
using System;
using System.Collections.Generic;
using Farbschlacht.Sim;

namespace Farbschlacht.Net;

public static class Tiles
{
    const int S = World.S, SS = World.SS, NCTX = 8 + 4 + 40 + 16 + 256 + 1, MORE = NCTX - 1; public const int BLOCK = 32;

    abstract class Coder
    {
        protected uint rng = 0xffffffff; protected readonly ushort[] p = new ushort[NCTX]; protected Coder() { Array.Fill(p, (ushort)1024); }
        public abstract int Bit(int c, int v);
    }
    sealed class Enc : Coder
    {
        public readonly List<byte> B = new(); ulong low; int cache, n = 1;
        void Shift() { if (low < 0xff000000 || low > 0xffffffff) { int c = low > 0xffffffff ? 1 : 0, x = cache; do { B.Add((byte)(x + c)); x = 255; } while (--n > 0); cache = (int)(low >> 24 & 255); } n++; low = (low & 0x00ffffff) << 8; }
        void Norm() { while (rng < 0x1000000) { rng <<= 8; Shift(); } }
        public override int Bit(int c, int v) { uint q = (rng >> 11) * p[c]; if (v == 0) { rng = q; p[c] += (ushort)(2048 - p[c] >> 4); } else { low += q; rng -= q; p[c] -= (ushort)(p[c] >> 4); } Norm(); return v; }
        public void Raw(int v, int bits) { while (bits-- > 0) { rng >>= 1; if ((v >> bits & 1) != 0) low += rng; Norm(); } }
        public byte[] End() { for (int i = 0; i < 5; i++) Shift(); return B.ToArray(); }
    }
    sealed class Dec : Coder
    {
        readonly byte[] b; int i = 1; uint code; public Dec(byte[] d) { b = d; for (int k = 0; k < 4; k++) Next(); }
        void Next() { code = code << 8 | (i < b.Length ? b[i] : (byte)0); i++; }
        void Norm() { while (rng < 0x1000000) { rng <<= 8; Next(); } }
        public override int Bit(int c, int _) { uint q = (rng >> 11) * p[c]; int v; if (code < q) { rng = q; p[c] += (ushort)(2048 - p[c] >> 4); v = 0; } else { code -= q; rng -= q; p[c] -= (ushort)(p[c] >> 4); v = 1; } Norm(); return v; }
        public int Raw(int bits) { int v = 0; while (bits-- > 0) { rng >>= 1; int x = 0; if (code >= rng) { code -= rng; x = 1; } v = v * 2 + x; Norm(); } return v; }
    }
    // Messpunkt als Zahl: Team (3 Bit), Stärke (2 Bit), Deckung (4 Bit)
    static int Quant(Game g, int q) { int a = g.Amt[q] >> 4; return a != 0 ? g.Own[q] + 1 << 6 | (g.Lev[q] & 3) << 4 | a : 0; }
    static int Tree(Coder c, int at, int n, int val) { int m = 1; for (int j = n - 1; j >= 0; j--) m = m * 2 + c.Bit(at + m, val >> j & 1); return m - (1 << n); }
    static void Tile(Coder c, int[] cells, int[] x) // x: Werte zum Schreiben oder null zum Lesen
    {
        for (int i = 0; i < SS; i++)
        {
            int X = i % S, L = X != 0 ? cells[i - 1] : i != 0 ? cells[i - S] : 0, U = i >= S ? cells[i - S] : L, Q = X != 0 && i >= S ? cells[i - S - 1] : U, k = (L == U ? 0 : 1) + (Q == U ? 0 : 2) + (X != 0 ? 0 : 4), v = x != null ? x[i] : 0;
            if (c.Bit(k, v == L ? 1 : 0) != 0) { cells[i] = L; continue; }
            if (L != U && c.Bit(8 + (Q == L ? 1 : 0), v == U ? 1 : 0) != 0) { cells[i] = U; continue; }
            int o = Tree(c, 12 + (L >> 6) * 8, 3, v >> 6); if (o == 0) { cells[i] = 0; continue; }
            int l = Tree(c, 52 + (L >> 4 & 3) * 4, 2, v >> 4 & 3), a = Tree(c, 68 + (L & 15) * 16, 4, v & 15); cells[i] = o << 6 | l << 4 | a;
        }
    }
    /// <summary>Nimmt Felder aus den Mengen in src, bis max Bytes erreicht sind.</summary>
    public static (string text, List<int> faces) Pack(Game g, FaceSet[] src, int max)
    {
        var e = new Enc(); var res = new List<int>(); var done = new HashSet<int>(); var x = new int[SS]; var cells = new int[SS];
        foreach (var set in src)
        {
            int n = 0; foreach (int f in set.L) { if (e.B.Count >= max) break; n++; if (!done.Add(f)) continue; res.Add(f); e.Bit(MORE, 1); e.Raw(f, 15); for (int i = 0; i < SS; i++) x[i] = Quant(g, f * SS + i); Tile(e, cells, x); }
            set.DropFirst(n);
        }
        e.Bit(MORE, 0); return (Convert.ToBase64String(e.End()), res);
    }
    public static void Read(Game g, string d) { var c = new Dec(Convert.FromBase64String(d)); var cells = new int[SS]; for (int n = 0; n < 600 && c.Bit(MORE, 0) != 0; n++) { int f = c.Raw(15); Tile(c, cells, null); if (f < g.W.NF) Apply(g, f, cells); } }
    static void Apply(Game g, int f, int[] c) { for (int i = 0, q = f * SS; i < SS; i++, q++) { int v = c[i], o = (v >> 6) - 1; if (v != Quant(g, q) && o < World.NT) g.Put(q, f, v != 0 ? o : -1, v != 0 ? (v & 15) * 17 : 0, v >> 4 & 3); } }
    public static int Hash(Game g, int b) { unchecked { uint h = 2166136261; int e = Math.Min(g.W.NF, (b + 1) * BLOCK) * SS; for (int q = b * BLOCK * SS; q < e; q++) h = (h ^ (uint)Quant(g, q)) * 16777619; return (int)((h ^ h >> 16) & 0xffff); } }
}
