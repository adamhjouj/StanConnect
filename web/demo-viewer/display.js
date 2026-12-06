import { DurableObject } from 'cloudflare:workers';

const displayIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/**
 * Lets one viewer page at a time load the phone feeds, because every VDO.Ninja viewer is another stream each phone
 * has to encode and upload. Each page connects with an id kept for its tab. The first page to connect holds the
 * display and keeps it while connected, so opening the link elsewhere never interrupts the projector. Another page
 * waits until someone presses Show feeds here on it, which hands it the display and pauses the page that had it.
 */
export class DemoDisplay extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Answers keepalives without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  fetch(request) {
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (request.headers.get('Upgrade') !== 'websocket' || !displayIdPattern.test(id)) {
      return new Response(null, { status: 400 });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [id]);
    const holder = this.holder();
    if (!holder || holder === id) this.grant(id);
    else server.send(JSON.stringify({ showing: false }));
    return new Response(null, { status: 101, webSocket: client });
  }

  holder() {
    const holder = this.ctx.storage.kv.get('holder');
    // A holder with no open page left (an object reset between close events) doesn't keep the display.
    return holder && this.ctx.getWebSockets(holder).length ? holder : null;
  }

  grant(id) {
    this.ctx.storage.kv.put('holder', id);
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(JSON.stringify({ showing: this.ctx.getTags(socket)[0] === id }));
      } catch {
        // The page has gone. Its close event clears it.
      }
    }
  }

  webSocketMessage(socket, message) {
    if (message === 'claim') this.grant(this.ctx.getTags(socket)[0]);
  }

  webSocketClose(socket) {
    this.release(socket);
  }

  webSocketError(socket) {
    this.release(socket);
  }

  release(socket) {
    const [id] = this.ctx.getTags(socket);
    if (this.ctx.storage.kv.get('holder') !== id) return;
    // A reload opens the new connection before the old one closes, and both carry the tab's id.
    if (!this.ctx.getWebSockets(id).some((other) => other !== socket)) this.ctx.storage.kv.delete('holder');
  }
}
