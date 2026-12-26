// Farbschlacht: Verbindung über den kleinen Vermittlungsserver aus ../server
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json.Nodes;
using Godot;

namespace Farbschlacht.Net;

public sealed class SocketLink : ILink
{
    // Ändert sich das Protokoll, PROTO hier und in ../link.js hochzählen: Dann treffen sich nur Spieler mit derselben Fassung.
    const int PROTO = 4; const string ABC = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; public const string SERVER = "wss://farbschlacht-server.farbschlacht-insel.workers.dev", PAGE = "https://clebek.github.io/farbschlacht/";
    public string Id { get; } = new(Enumerable.Range(0, 12).Select(_ => "0123456789abcdefghijklmnopqrstuvwxyz"[System.Security.Cryptography.RandomNumberGenerator.GetInt32(36)]).ToArray());
    public Dictionary<string, Peer> Peers { get; } = new(); public string Code; public string Error; public bool Entered;
    static readonly System.Text.Json.JsonSerializerOptions PLAIN = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }; // Umlaute und + kurz lassen
    readonly string server; WebSocketPeer ws; bool on, create; long sq; JsonObject last; double sent, since, retryAt = -1, careAt; int tries;

    public static string NewCode() => new(Enumerable.Range(0, 5).Select(_ => ABC[System.Security.Cryptography.RandomNumberGenerator.GetInt32(ABC.Length)]).ToArray());
    /// <summary>Nimmt einen Code oder einen ganzen Einladungslink.</summary>
    public static string CleanCode(string c) { c ??= ""; int i = c.LastIndexOf('#'); if (i >= 0) c = c[(i + 1)..]; c = new string(c.ToUpperInvariant().Where(x => x is >= 'A' and <= 'Z' or >= '0' and <= '9').ToArray()); return c.Length > 5 ? c[..5] : c; }
    public SocketLink(string address, string code, bool make) { server = (address ?? SERVER).TrimEnd('/'); Code = code; create = make; Open(); }
    static double Now => Time.GetTicksUsec() / 1000.0;
    void Open() { on = false; since = Now; ws = new WebSocketPeer { InboundBufferSize = 1 << 19, OutboundBufferSize = 1 << 18, MaxQueuedPackets = 4096 }; if (ws.ConnectToUrl($"{server}/raum/{Code}?v={PROTO}&id={Id}{(create ? "&neu=1" : "")}") != Godot.Error.Ok) Lost(0); }
    /// <summary>Jedes Bild aufrufen: holt Nachrichten ab und hält die Verbindung am Leben.</summary>
    public void Poll()
    {
        double now = Now; if (Error != null) return; if (ws == null) { if (now > retryAt) Open(); return; }
        ws.Poll();
        while (ws.GetAvailablePacketCount() > 0) Take(ws.GetPacket().GetStringFromUtf8(), now);
        var st = ws.GetReadyState(); if (st == WebSocketPeer.State.Closed) { Lost(ws.GetCloseCode()); return; } if (!on && now - since > 10000) { ws.Close(); Lost(0); return; }
        if (now - careAt < 1000) return; careAt = now; if (last != null && now - sent > 900) Send();
        foreach (string id in Peers.Where(p => now - p.Value.At > 10000).Select(p => p.Key).ToArray()) Peers.Remove(id);
    }
    void Lost(int code)
    {
        ws = null; on = false; if (code == 4409) { Error = "server"; return; }
        if (!Entered) { Error = code == 4404 ? "nobody" : code == 4429 ? "full" : "server"; return; } create = true; retryAt = Now + Math.Min(8000, 400 * Math.Pow(2, tries++));
    }
    void Take(string m, double now)
    {
        int i = m.IndexOf('|'); if (i < 0) return; string from = m[..i], d = m[(i + 1)..];
        if (from == "!da") { on = Entered = true; tries = 0; if (last != null) Send(); return; } if (from == "!weg") { Peers.Remove(d); return; }
        try { if (JsonNode.Parse(d) is not JsonObject o || o["d"] is not JsonObject data) return; long s = (long)J.D(o["s"], -1); if (Peers.TryGetValue(from, out var p) && s <= p.Rx) return; Peers[from] = new Peer { Data = data, At = now, Rx = s }; } catch (System.Text.Json.JsonException) { }
    }
    void Send() { sent = Now; if (!on || ws == null || ws.GetReadyState() != WebSocketPeer.State.Open || ws.GetCurrentOutboundBufferedAmount() > 30000) return; ws.SendText("{\"s\":" + ++sq + ",\"d\":" + last.ToJsonString(PLAIN) + "}"); }
    public void Set(JsonObject data) { last = data; Send(); }
    public void Close() { Error = "zu"; Peers.Clear(); ws?.Close(1000); ws?.Poll(); }
}
