/**
 * L'essai de la porte : sert l'application construite avec ses vrais en-têtes
 * (`public/_headers`), et joue l'API en mémoire avec de vrais QR signés.
 */
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
const DOOR = '/api/lfd/folie-event/door';
const HOUR_MS = 3_600_000;

/** Les en-têtes de la règle `/*` de `_headers`. */
function headersOf(directory) {
  const [, block] = readFileSync(join(directory, '_headers'), 'utf8').split(/^\/\*$/mu);
  return Object.fromEntries(
    block
      .split(/\n\s*\n/u)[0]
      .trim()
      .split('\n')
      .map((line) => line.trim())
      .map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]),
  );
}

export function trialDoor() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const state = {
    tickets: new Map(),
    passages: new Map(),
    log: [],
    posts: 0,
    endsAt: Date.now() + HOUR_MS,
    revoked: false,
    loseNext: false,
    seats: [],
    label: 'Porte A',
  };
  const touch = (row) => state.log.push(row);
  const qrOf = (id) => {
    const payload = `k1.${id}`;
    return `${payload}.${sign(null, Buffer.from(payload), privateKey).toString('base64url')}`;
  };
  const add = (id, holderName, over = {}) => {
    const ticket = {
      id,
      code: `C${id.toUpperCase()}`,
      ticketTypeId: 'std',
      state: 'valid',
      given: false,
      resold: false,
      holderName,
      attendeeName: null,
      firstEntryAt: null,
      firstEntryDeviceAt: null,
      firstEntryAccessId: null,
      ...over,
    };
    state.tickets.set(id, ticket);
    touch(ticket);
  };

  const since = (from) => {
    const page = state.log.slice(Number(from));
    return {
      ticketTypes: [],
      tickets: page.filter((row) => 'holderName' in row),
      passages: page.filter((row) => 'clientId' in row),
      cursor: String(state.log.length),
      complete: true,
    };
  };
  const ticketOf = (qr) => {
    const [kid, id, proof] = qr.split('.');
    const signed = Buffer.from(`${kid}.${id}`);
    return verify(null, signed, publicKey, Buffer.from(proof ?? '', 'base64url')) ? id : null;
  };
  const record = (passage) => {
    const known = state.passages.get(passage.clientId);
    if (known) return known;
    const ticketId = passage.qr ? ticketOf(passage.qr) : (passage.ticketId ?? null);
    const ticket = state.tickets.get(ticketId);
    const states = { valid: 'admitted', used: 'duplicate', cancelled: 'cancelled' };
    const outcome =
      passage.kind === 'ticket_entry'
        ? ticket
          ? states[ticket.state]
          : ticketId
            ? 'foreign'
            : 'unknown'
        : passage.kind;
    if (outcome === 'admitted') {
      const at = passage.deviceAt;
      const entered = {
        ...ticket,
        state: 'used',
        firstEntryAt: at,
        firstEntryDeviceAt: at,
        firstEntryAccessId: 'a1',
      };
      state.tickets.set(ticketId, entered);
      touch(entered);
    }
    const { clientId, kind, deviceAt } = passage;
    const row = {
      accessId: 'a1',
      clientId,
      kind,
      ticketId,
      outcome,
      deviceAt,
      afterService: Date.parse(deviceAt) > state.endsAt,
    };
    state.passages.set(clientId, row);
    touch(row);
    return row;
  };
  const refuse = (status, code) => ({ status, body: { code, message: code } });

  function answer(method, path, query, token, body) {
    const over = Date.now() >= state.endsAt;
    if (path === '/open') {
      return body.code === 'ouvrir-porte-a'
        ? {
            status: 200,
            body: {
              token: 'a1.secret',
              label: state.label,
              scanUntil: new Date(state.endsAt).toISOString(),
              depositUntil: new Date(state.endsAt + 7 * 24 * HOUR_MS).toISOString(),
            },
          }
        : refuse(404, 'folie_event.door.opening_not_found');
    }
    if (token !== 'a1.secret' || state.revoked)
      return refuse(403, 'folie_event.door.access_refused');
    if (path === '/passages' && method === 'POST') {
      state.posts += 1;
      const results = body.passages.map(record);
      const changes = over
        ? {
            ticketTypes: [],
            tickets: [],
            passages: [],
            cursor: body.since,
            complete: true,
          }
        : since(body.since);
      return { status: 200, body: { results, changes } };
    }
    if (over) return refuse(403, 'folie_event.door.scan_over');
    if (path === '/changes') return { status: 200, body: since(query.get('since')) };
    if (path === '/tables') return { status: 200, body: { seats: state.seats } };
    if (path === '/session') {
      const count = (kind) => [...state.passages.values()].filter((p) => p.kind === kind).length;
      return {
        status: 200,
        body: {
          session: {
            id: 's1',
            title: { fr: 'Soirée d’essai' },
            doorsAt: new Date().toISOString(),
            startsAt: new Date().toISOString(),
            endsAt: new Date(state.endsAt).toISOString(),
            maxAttendance: 800,
          },
          doors: [
            { id: 'a1', label: 'Porte A' },
            { id: 'b1', label: 'Porte B' },
          ],
          ticketTypes: [{ id: 'std', name: { fr: 'Entrée' } }],
          tickets: [...state.tickets.values()],
          verificationKeys: [
            {
              kid: 'k1',
              spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
            },
          ],
          presence: {
            ticketEntries: count('ticket_entry'),
            walkIns: count('walk_in'),
            exits: count('exit'),
          },
          cursor: String(state.log.length),
        },
      };
    }
    return refuse(404, 'not_found');
  }

  return { state, add, qrOf, answer };
}

/** Lance le serveur ; `site.directory` peut changer en route : c'est une mise en ligne. */
export async function serve(site, door, port = 0) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith(DOOR)) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = chunks.length === 0 ? null : JSON.parse(Buffer.concat(chunks).toString());
      const token = request.headers['x-folie-event-door'];
      const path = url.pathname.slice(DOOR.length);
      const { status, body: said } = door.answer(
        request.method,
        path,
        url.searchParams,
        token,
        body,
      );
      if (door.state.loseNext && path === '/passages') {
        door.state.loseNext = false;
        request.socket.destroy();
        return;
      }
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(said));
      return;
    }
    const file = join(site.directory, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!existsSync(file)) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, {
      ...headersOf(site.directory),
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    });
    response.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const { port: open } = server.address();
  return {
    origin: `http://localhost:${open}`,
    stop: () => {
      server.closeAllConnections();
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
