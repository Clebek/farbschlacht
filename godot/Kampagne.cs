// Farbschlacht: Ablauf der Einführungskampagne im Programm
using System;
using Godot;
using Farbschlacht.Sim;
using Farbschlacht.Ui;
using Farbschlacht.View;

namespace Farbschlacht;

public sealed partial class Main
{
    readonly Progress progress = new(); Campaign camp; int campAt; string campRole = "all"; CampSheet campSheet; CampEnd campEnd; Control campBox, campEndBox; Button redo;
    void CampSheets(Func<Control, Control> sheet)
    {
        campBox = sheet(campSheet = new CampSheet(progress, Level, () => campBox.Visible = false));
        campEndBox = sheet(campEnd = new CampEnd(() => { if (campAt == Sim.Level.All.Length - 1) ToMenu(); else Level(campAt + 1, campRole); }, Again, () => Levels(campAt)));
    }
    void Again() => Level(campAt, campRole);
    void Levels(int at) { if (camp != null) ToMenu(); campSheet.Show(at); campBox.Visible = true; }
    /// <summary>Startet ein Level: eine kleine Partie, die nur aus der eigenen Schnecke besteht.</summary>
    void Level(int i, string role)
    {
        if (link != null) return; campAt = i; campRole = role; campBox.Visible = campEndBox.Visible = false; match = null; film = null; acc = 0; var g = new Campaign(Sim.Level.All[i], set.Team, role); Use(g); camp = g; Begin();
    }
    void CampStep(double dt) { if (state is not ("play" or "end")) return; acc = Math.Min(acc + dt, 0.1); while (acc >= 1 / 60.0) { acc -= 1 / 60.0; game.Mark(); game.Step(1 / 60.0); } }
    void CampPort() { var h = game.Human; if (h.Port > 0) h.Port = 0; else game.StartPort(h); }
    void CampDone() { Show("end"); view.Mode = "end"; view.Over = 0; campEndBox.Visible = true; campEnd.Show(camp, progress); snd.Tune(0.09, 't', 0, 4, 7, 12, 16); }
    static Vector3 Normal(Game g, int f) { var d = World.DIRS[g.W.Dir[f]]; return new(d[0], d[1], d[2]); }
    bool CampEvent(Ev e) // true: schon erledigt, sonst folgt die übliche Meldung
    {
        var h = game.Human; var c = Mats.Col[h.Team];
        switch (e.Type)
        {
            case "pot": view.Splash(V(h.P), Normal(game, e.L), c, 16, 1.2f); hud.Toast($"Farbtopf: {e.V:0} Farbe", c); snd.Play(300, 0.3, 0.12, 's', 900); return true;
            case "pearl": view.Splash(V(h.P), Normal(game, e.L), new("fff6d8"), 12, 1.2f); hud.Toast($"Perle {camp.Gems} von {camp.Pearls.Length}", new("ffb800")); snd.Tune(0.08, 't', 12, 16, 19); return true;
            case "swept": hud.Toast("Das Wasser war schneller. Weiter am letzten Farbtopf!", new("0a6fae"), 6); snd.Play(500, 0.7, 0.14, 's', 90); return true;
            case "burst" when e.G.Type == "bomb": for (int i = 0; i < 4; i++) view.Splash(new Vector3((float)e.G.X, (float)e.G.Y, (float)e.G.Z) + Normal(game, h.Face) * (0.6f + i * 0.4f), Vector3.Up, c, 22, 2.6f); snd.Play(130, 0.7, 0.22, 'q', 30); snd.Play(320, 0.35, 0.22, 'z', 60); view.Shake = 1.2f; hud.Toast("Bumm! Der Weg ist frei.", c); return true;
        }
        return false;
    }
}
