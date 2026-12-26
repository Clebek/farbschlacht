// Farbschlacht: Vermittlungsserver. Reicht Nachrichten innerhalb eines Raums weiter, kennt keine Spielregeln und speichert nichts.
// Adresse: wss://…/raum/CODE?v=FASSUNG&id=KENNUNG[&neu=1]
// neu=1 öffnet den Raum, falls niemand da ist. Nur Spieler mit derselben Fassung treffen sich, weil sich das Spielprotokoll ändern kann.
import { DurableObject } from 'cloudflare:workers';

const MAX = 12, BYTES = 20000, HOSTS = /^https:\/\/clebek\.github\.io$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export default {
  async fetch(req, env) {
    const u = new URL(req.url), m = u.pathname.match(/^\/raum\/([A-Z0-9]{5})$/), v = u.searchParams.get('v') || '0';
    if (u.pathname === '/') return new Response('Der Farbschlacht-Server läuft.', { headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' } });
    if (!m || !/^\d{1,4}$/.test(v) || !/^[a-z0-9]{8,40}$/.test(u.searchParams.get('id') || '')) return new Response('Nicht gefunden', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket erwartet', { status: 426 });
    const from = req.headers.get('Origin'); // Browser schicken ihn immer mit; das Godot-Programm hat keine Webadresse und lässt ihn weg
    if (from !== null && !HOSTS.test(from)) return new Response('Nicht erlaubt', { status: 403 });
    return env.RAUM.get(env.RAUM.idFromName(v + '-' + m[1])).fetch(req);
  },
};

export class Raum extends DurableObject {
  others(id) { return this.ctx.getWebSockets().filter(w => { const a = w.deserializeAttachment(); return w.readyState === 1 && a && a.id !== id; }); }
  async fetch(req) {
    const q = new URL(req.url).searchParams, id = q.get('id'), pair = new WebSocketPair(), ws = pair[1], rest = this.others(id);
    const no = !rest.length && !q.get('neu') ? [4404, 'niemand da'] : rest.length >= MAX ? [4429, 'voll'] : null;
    if (no) { ws.accept(); ws.close(...no); return new Response(null, { status: 101, webSocket: pair[0] }); }
    for (const w of this.ctx.getWebSockets(id)) { w.serializeAttachment(null); try { w.close(4409, 'ersetzt'); } catch (e) {} }
    this.ctx.acceptWebSocket(ws, [id]); ws.serializeAttachment({ id });
    ws.send('!da|' + JSON.stringify(rest.map(w => w.deserializeAttachment().id)));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }
  webSocketMessage(ws, msg) {
    const a = ws.deserializeAttachment(); if (!a || typeof msg !== 'string' || msg.length > BYTES) return;
    for (const w of this.others(a.id)) try { w.send(a.id + '|' + msg); } catch (e) {}
  }
  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const a = ws.deserializeAttachment(); if (!a) return; ws.serializeAttachment(null); for (const w of this.others(a.id)) try { w.send('!weg|' + a.id); } catch (e) {} try { ws.close(1000); } catch (e) {} }
}
