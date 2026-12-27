// Farbschlacht: Computergegner und Mitspieler
using System;
using System.Collections.Generic;
using System.Linq;

namespace Farbschlacht.Sim;

public sealed partial class Game
{
    float[] pG; int[] prev, seen; int stamp; int[] hf = new int[4096]; double[] hc = new double[4096];

    // Geschätzte Farbkosten, um über Kante k ins Feld g zu kommen (für die Wegsuche)
    double Cost(Snail s, int f, int k, int g)
    {
        if (W.BaseOf[g] == s.Team || (Link[f * 4 + k] >> s.Team & 1) != 0) return 0;
        if (Heat) return 1e6; return Ink(g, s.Team, s.R);
    }
    double Ink(int g, int t, Role ro)
    {
        double a = Area[g * NT + t], fo = Tot[g] - a, wh = Math.Max(0, 0.9 - a - fo) * ro.Wid * ro.Lev;
        return fo < 0.1 ? wh : wh + Math.Min(0.85, fo) * ro.Wid * Dear(Lvl[g], a + fo);
    }
    double Dear(double sum, double n) => R.Over[(int)M.Clamp(M.Round(sum / n), 1, 3)];

    Way PlanTo(Snail s, int face, double lam) => Plan(s, face, false, null, lam);
    public Way PlanHome(Snail s, double lam) => Plan(s, -1, true, null, lam);
    // Günstigster Weg über alle Flächen; lam = wie teuer Farbe gegenüber Zeit ist
    // Ist der Ort bekannt (Feld oder Basis), sucht sie zuerst in dessen Richtung, statt die ganze Insel abzusuchen
    Way Plan(Snail s, int target, bool home, Func<int, bool> hit, double lam)
    {
        bool dry = Level > 1 || (TideIn < 22 && W.Low[s.Face] == 0), num = target >= 0, aim = num || home, heat = Heat; var G = pG; int st = ++stamp, t = s.Team, m0 = Patch(s), S0 = W.NF * 4, s0 = s.Face; var ro = s.R; var C = W.C; var B = W.Bases[t];
        double ax = num ? C[target * 3] : B.X, ay = num ? C[target * 3 + 1] : B.Y, az = num ? C[target * 3 + 2] : B.Z; int near = home ? 4 : 0;
        // Restkosten, die mindestens noch anfallen: 0,8 je Feld geradeaus, 0,592 je Feld im Zickzack
        double Rest(int f)
        {
            if (!aim) return 0; double x = Math.Abs(C[f * 3] - ax), y = Math.Abs(C[f * 3 + 1] - ay), z = Math.Abs(C[f * 3 + 2] - az), mx = Math.Max(Math.Max(x, y), z), r = x + y + z - mx;
            return Math.Max(0, (mx > r ? 0.8 * mx + 0.384 * r : 0.592 * (mx + r)) - 0.8 * near);
        }
        int hn = 0;
        void Push(int f, double c)
        {
            if (hn == hf.Length) { Array.Resize(ref hf, hn * 2); Array.Resize(ref hc, hn * 2); }
            int i = hn++; while (i > 0) { int q = i - 1 >> 1; if (hc[q] <= c) break; hf[i] = hf[q]; hc[i] = hc[q]; i = q; }
            hf[i] = f; hc[i] = c;
        }
        G[S0] = 0; seen[S0] = st; prev[S0] = -1; Push(S0, Rest(s0)); int end = -1; int Face(int e) => e == S0 ? s0 : e >> 2;
        // Kosten von Zustand e über Kante k: gratis, wenn der eigene Fleck beide Kanten verbindet
        double StepCost(int e, int k)
        {
            int f = Face(e), g = W.Nb[f * 4 + k]; bool own = (Link[f * 4 + k] >> t & 1) != 0; double c = 0;
            if (W.BaseOf[g] != t && !own) c = heat ? 1e6 : Ink(g, t, ro);
            if (!(W.BaseOf[f] == t || (e == S0 ? m0 >> k & 1 : Thru[f * NT + t] >> ((e & 3) * 4 + k) & 1) != 0)) { double a = Area[f * NT + t], fo = Tot[f] - a; if (own || a > 0.05) c += heat ? 1e6 : fo > 0.08 ? 0.5 * ro.Wid * Dear(Lvl[f], a + fo) : 0.35; }
            return c;
        }
        while (hn > 0)
        {
            int e = hf[0]; double c = hc[0];
            if (--hn > 0) { int lf = hf[hn]; double lc = hc[hn]; int i = 0; for (; ; ) { int j = 2 * i + 1; if (j >= hn) break; if (j + 1 < hn && hc[j + 1] < hc[j]) j++; if (hc[j] >= lc) break; hf[i] = hf[j]; hc[i] = hc[j]; i = j; } hf[i] = lf; hc[i] = lc; }
            int f = Face(e); double far = Rest(f), sofar = G[e]; if (c > sofar + far + 1e-4) continue;
            if (num ? f == target : home ? W.BaseOf[f] == t : hit(f)) { end = e; break; }
            for (int k = 0; k < 4; k++)
            {
                if (e != S0 && k == (e & 3)) continue; int g = W.Nb[f * 4 + k]; if (g < 0 || !W.Walk[g] || (W.BaseOf[g] >= 0 && W.BaseOf[g] != t) || (W.Low[g] != 0 && (dry || Wet(g)))) continue;
                double pc = StepCost(e, k); if (pc > 1e5) continue; bool turn = e != S0 && W.Kind[f * 4 + k] == 0 && k != (e & 3 ^ 1); double nc = sofar + (turn ? 0.74 : 1) * (pc != 0 ? 1 : 0.8) + pc * lam; int h = g * 4 + W.Rev[f * 4 + k];
                if (seen[h] != st || nc < G[h] - 1e-4) { seen[h] = st; G[h] = (float)nc; prev[h] = e; Push(h, nc + Rest(g)); }
            }
        }
        if (end < 0) return null;
        var path = new Way { F = new() }; for (int e = end; e >= 0; e = prev[e]) { path.F.Add(Face(e)); int p = prev[e]; if (p >= 0) path.Paint += StepCost(p, W.Rev[e]) * 1.1; }
        path.F.Reverse(); return path;
    }
    static void SetPath(Snail s, Way path, string mode) { s.Path = path; s.Pi = 0; s.Mode = mode; }
    void GoHome(Snail s)
    {
        if (Heat && !s.Lk) { SetPath(s, null, "wait"); return; }
        s.Goal = null; s.Thick = false; var p = PlanHome(s, 3);
        if (p != null && p.Paint <= s.Tank + 0.8 && s.HomeFail <= 2) { var end = W.Bases[s.Team].Spawn; SetPath(s, p, "home"); s.HomeSpot = end[Rand.Below(end.Length)]; }
        else { SetPath(s, null, "stuck"); if (!(T - s.LastStuck < 9)) s.Wait = 0; s.HomeFail = 0; CallHelp(s); }
    }
    void Flee(Snail s) // vor der Flut nach oben, notfalls ohne Rückweg
    {
        s.Goal = null; s.Thick = false; var p = Plan(s, -1, false, f => W.Low[f] == 0, 0.3); if (p != null && p.F.Count > 1 && p.Paint <= s.Tank + 1) SetPath(s, p, "flee"); else GoHome(s);
    }
    void Choose(Snail s)
    {
        var mates = Snails.Where(o => o != s && o.Team == s.Team).ToArray(); int t = s.Team;
        if (Heat && !s.Lk) { GoHome(s); return; }
        // 1. Festsitzende Mitspielerinnen retten
        if (!Heat) foreach (var m in mates.Where(m => m.Distress && m.DistressT > 0.6 && !Snails.Any(o => o != s && o.Mate == m && o.Mode == "rescue")).OrderByDescending(m => m.Human).ToArray())
        {
            double D(Snail o) => Dist(o, m) + (o.Tank < 15 ? 25 : 0);
            if (mates.Any(o => !o.Human && o != m && o.Mode != "stuck" && o.Mode != "port" && o.Mode != "rescue" && D(o) < D(s))) continue;
            if (s.Tank < 15 && W.BaseOf[s.Face] != t) { if (s.Lk) { GoHome(s); return; } continue; }
            var p = PlanTo(s, m.Face, 0.8);
            if (p != null && p.Paint < s.Tank - 6) { s.Mate = m; s.Goal = null; s.Thick = false; SetPath(s, p, "rescue"); return; }
        }
        s.Mate = null;
        if (W.Low[s.Face] != 0 && TideIn < 28) { Flee(s); return; }
        // 2. Auftanken
        if (s.Tank < s.Cap * 0.3 || (W.BaseOf[s.Face] == t && s.Tank < s.Cap - 0.5)) { if (W.BaseOf[s.Face] == t) { s.Path = null; s.Mode = "idle"; } else GoHome(s); return; }
        // 3. Gegnerischen Weg kappen
        bool hot = Alarm?.Kind == "heat" && Left < 30; // vor der Mittagshitze lohnt sich das Kappen besonders
        if ((Phase.Kind == "comp" || hot) && s.R.Key == "scout" && Rand.Next() < (hot ? 0.8 : 0.3))
        {
            int e = ALL.Where(k => k != t).OrderByDescending(k => Score[k]).First(), bf = -1; double bd = 1e9;
            for (int i = 0; i < 300; i++) { int f = Rand.Below(W.NF); if (Area[f * NT + e] < 0.5 || W.BaseOf[f] >= 0 || Lvl[f] > 2.2 || !Conn[e][f]) continue; double d = M.Hypot(W.C[f * 3] - s.P[0], W.C[f * 3 + 2] - s.P[2]) + Math.Abs(W.Dist[e][f] - 8); if (d < bd) { bd = d; bf = f; } }
            if (bf >= 0)
            {
                var p = PlanTo(s, bf, 0.6);
                if (p != null && p.Paint < s.Tank - 5) { s.Thick = false; s.Goal = null; var P = p.F; int n = P.Count - 1; if (n > 0) for (int k = 0; k < 4; k++) if (W.Nb[P[n] * 4 + k] == P[n - 1]) { int x = W.Nb[P[n] * 4 + (k ^ 1)]; if (Open(t, x)) P.Add(x); } SetPath(s, p, "cut"); return; }
            }
        }
        // 4. Farbe zu einem Ziel bringen
        Goal best = null; double bu = 0;
        foreach (var g in W.Goals)
        {
            double room = Accepts(g, t); if (room <= 0.5 || (Heat && !g.Pad.Any(f => Conn[t][f] && Area[f * NT + t] > 0.2)) || (g.Pad.Count > 0 && W.Low[g.Pad[0]] != 0 && TideIn < 45)) continue;
            double w = g.Type == "bomb" ? Phase.Id == "final" ? 0.6 : s.R.Key == "scout" ? 2 : 1.3 : g.Team >= 0 ? g.Far ? 2.4 : 1.7 : g.Type == "shell" ? 1.8 : g.Type == "spring" ? g.Owner < 0 ? 3 : 1.6 : g.Perm ? g.Owner < 0 ? 1 : 0.55 : Coop ? 4 : 3.2, d = M.Hypot(g.X - s.P[0], (g.Y - s.P[1]) * 1.5, g.Z - s.P[2]);
            double coming = 0; int on = 0; foreach (var m in mates) if (m.Goal == g) { coming += m.Tank; on++; }
            double u = w * (0.75 + 0.5 * Rand.Next()) / (d + 9) / (1 + 0.5 * on) * (coming > room ? 0.25 : 1);
            if (u > bu) { bu = u; best = g; }
        }
        if (best == null) { s.Wish = null; if (W.BaseOf[s.Face] != t) GoHome(s); else s.Mode = "idle"; return; }
        var pads = best.Pad.Where(f => !Heat || (Conn[t][f] && Area[f * NT + t] > 0.2)).OrderBy(f => M.Hypot(W.C[f * 3] - s.P[0], W.C[f * 3 + 2] - s.P[2])).Take(5).ToArray(); int pad = pads[Rand.Below(pads.Length)];
        s.Thick = false; var q = PlanTo(s, pad, Coop ? 1.6 : 0.9); if (q == null) { s.Mode = "idle"; return; }
        s.Goal = best; SetPath(s, q, "go"); s.Lay = s.R.Key == "mason";
    }
    void Think(Snail s, double dt)
    {
        s.Think -= dt; s.Act = false; s.Wish = null; int team = s.Team;
        if (s.Mode == "port") { if (s.Port <= 0) s.Mode = "idle"; return; }
        if (s.Mode == "wait") { if (!Heat) s.Mode = "idle"; else if (PortTime(s) < Left - 6) { StartPort(s); s.Mode = "port"; } return; }
        if (s.Mode == "stuck")
        {
            s.LastStuck = T; s.Wait += dt;
            if (s.Think <= 0)
            {
                s.Think = 1; var p = PlanHome(s, 3);
                if (p != null && p.Paint <= s.Tank + 0.3 && s.Wait > 1.5 && (s.Wait < 4 || s.Tank > 4)) { s.Distress = false; SetPath(s, p, "home"); return; }
                if (s.Tank >= 10 && !s.Distress) { s.Mode = "idle"; return; }
                bool help = Snails.Any(o => o.Mate == s && o.Mode == "rescue") || (HasHuman(team) && s.Wait < 25);
                if ((s.Wait > 12 && !help) || s.Wait > 45) { StartPort(s); s.Mode = "port"; }
                else if (!s.Distress) CallHelp(s);
            }
            return;
        }
        // unterwegs auf Hilferufe hören
        if (s.Think <= 0 && s.Mode != "rescue")
        {
            s.Think = 0.7 + Rand.Next() * 0.5;
            if (s.Mode == "idle" || Snails.Any(m => m != s && m.Team == team && m.Distress && !Snails.Any(o => o.Mate == m && o.Mode == "rescue")))
            { var old = (s.Mode, s.Path, s.Pi, s.Goal, s.Lay); Choose(s); if (old.Mode != "idle" && s.Mode == "go") (s.Mode, s.Path, s.Pi, s.Goal, s.Lay) = old; }
        }
        if (s.Mode != "flee" && s.Mode != "stuck" && W.Low[s.Face] != 0 && TideIn < 28 && !(s.Fled > T)) { s.Fled = T + 3; Flee(s); }
        if (s.Mode == "idle") return;
        if (s.Mode == "go" && (s.Goal == null || Accepts(s.Goal, team) <= 0)) { Choose(s); if (s.Mode != "go") return; }
        if (s.Mode == "rescue")
        {
            var m = s.Mate;
            if (m == null || (!m.Distress && (m.Tank > m.Cap * 0.45 || !Near(s, m, 3)))) { s.Mate = null; s.Mode = "idle"; s.Think = 0; return; }
            if (Near(s, m, 1.7)) { if (s.Tank > 5) { s.Act = true; return; } s.Mate = null; GoHome(s); return; }
        }
        if (s.Mode == "go" && s.Pi >= s.Path.F.Count - 1) { if (s.Tank > (s.Lk ? 1.5 : 5)) s.Act = true; else GoHome(s); return; }
        if (s.Path == null) { s.Mode = "idle"; return; }
        if (s.Pi >= s.Path.F.Count - 1)
        {
            if (s.Mode == "home")
            {
                if (s.HomeSpot >= 0 && s.Face != s.HomeSpot && s.Tank < s.Cap) { var p = PlanTo(s, s.HomeSpot, 1); s.HomeSpot = -1; if (p != null && p.F.Count > 1) { SetPath(s, p, "home"); return; } }
                if (s.Tank < s.Cap - 0.5) return;
            }
            s.Mode = "idle"; s.Think = Rand.Next() * 0.3; return;
        }
        // Pfad folgen: von Kante zu Kante, möglichst auf der eigenen Spur
        var P = s.Path.F; int i0 = P.IndexOf(s.Face, Math.Max(0, s.Pi - 1)); if (i0 >= 0) s.Pi = i0;
        s.Force = Math.Max(0, s.Force - dt); s.StuckT += dt;
        if (s.Seen == null || M.Hypot(s.P[0] - s.Seen[0], s.P[1] - s.Seen[1], s.P[2] - s.Seen[2]) > 0.35) { s.Seen = (double[])s.P.Clone(); s.StuckT = 0; }
        if (s.Blocked > 0 && s.BWhy == "foreign") { if (s.Tank < 2) { s.Blocked = 0; if (s.Mode == "home") s.HomeFail++; GoHome(s); return; } s.Force = 0.5; }
        if (s.StuckT > 1.4) { s.StuckT = 0; if (s.Mode == "home") s.HomeFail++; GoHome(s); return; }
        if (s.Pi >= P.Count - 1) return;
        int f = P[s.Pi], g = P[s.Pi + 1], k = 0; while (k < 4 && W.Nb[f * 4 + k] != g) k++;
        double pc = Cost(s, f, k, g); if (s.Mode == "go" && s.Tank < 3 && pc > 0.3) { GoHome(s); return; }
        var T4 = TANG[W.Dir[f]]; var t = DIRS[T4[k]]; var e = k < 2 ? DIRS[T4[2]] : DIRS[T4[0]]; bool pm = s.Face == f && (Patch(s) >> k & 1) != 0; double sum = 0, bdd = 9, free = 0; int cnt = 0;
        for (int i = 0; i < S; i++) { int q = f * SS + EDGE[k][i]; double x0 = i / (S - 1.0) - 0.5; int o = Amt[q] >= 128 ? Own[q] : -1; if (o == team) { if (!pm || lab[EDGE[k][i]] != 0 || W.BaseOf[f] >= 0) { sum += x0; cnt++; } } else if (o < 0 && Math.Abs(x0) < bdd) { bdd = Math.Abs(x0); free = x0; } }
        double x = M.Clamp(cnt > 0 ? sum / cnt : bdd < 9 ? free : 0, -0.42, 0.42), inn = s.Face == f ? 0.56 : 0.45; var w = new double[3]; for (int i = 0; i < 3; i++) w[i] = W.C[f * 3 + i] + t[i] * inn + e[i] * x - s.P[i];
        s.Thick = s.Force > 0 || (s.Mode == "go" && s.Lay && s.Tank > s.Cap * 0.45 && !Coop);
        s.Wish = M.Hypot(w[0], w[1], w[2]) < 0.03 ? new double[] { t[0], t[1], t[2] } : w;
    }
}
