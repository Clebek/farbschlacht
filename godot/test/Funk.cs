// Verbindung zum Spielserver nur für Tests ohne Godot
using System; using System.Collections.Generic; using System.Net.WebSockets; using System.Text; using System.Text.Json.Nodes; using System.Threading; using System.Threading.Channels; using System.Threading.Tasks; using Farbschlacht.Net;
sealed class Funk : ILink
{
    public string Id { get; } public Dictionary<string, Peer> Peers { get; } = new(); readonly ClientWebSocket ws = new(); readonly Channel<string> rx = Channel.CreateUnbounded<string>(), tx = Channel.CreateUnbounded<string>(); long sq; readonly Func<double> now;
    public Funk(string id, Func<double> clock) { Id = id; now = clock; }
    public async Task Open(string server, string code, bool create)
    {
        await ws.ConnectAsync(new Uri($"{server}/raum/{code}?v=4&id={Id}{(create ? "&neu=1" : "")}"), CancellationToken.None);
        _ = Task.Run(async () => { var b = new byte[65536]; while (ws.State == WebSocketState.Open) { int n = 0; ValueWebSocketReceiveResult r; do { r = await ws.ReceiveAsync(b.AsMemory(n), CancellationToken.None); n += r.Count; } while (!r.EndOfMessage); if (r.MessageType == WebSocketMessageType.Close) break; rx.Writer.TryWrite(Encoding.UTF8.GetString(b, 0, n)); } });
        _ = Task.Run(async () => { await foreach (var s in tx.Reader.ReadAllAsync()) await ws.SendAsync(Encoding.UTF8.GetBytes(s), WebSocketMessageType.Text, true, CancellationToken.None); });
    }
    public void Pump() { while (rx.Reader.TryRead(out var m)) { int i = m.IndexOf('|'); string from = m[..i], d = m[(i + 1)..]; if (from == "!da") continue; if (from == "!weg") { Peers.Remove(d); continue; } var o = JsonNode.Parse(d); long s = (long)o["s"]; if (Peers.TryGetValue(from, out var p) && s <= p.Rx) continue; Peers[from] = new Peer { Data = o["d"].AsObject(), At = now(), Rx = s }; } }
    public int MaxOut; public void Set(JsonObject d) { var s = new JsonObject { ["s"] = ++sq, ["d"] = d }.ToJsonString(); MaxOut = Math.Max(MaxOut, s.Length); tx.Writer.TryWrite(s); }
}
