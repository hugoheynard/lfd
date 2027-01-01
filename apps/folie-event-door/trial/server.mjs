/**
 * L'essai de la porte, sur une seule origine comme derrière la passerelle : les
 * fichiers rendus par le serveur de Cloudflare (`hosting.mjs`), et l'API jouée
 * en mémoire avec de vrais QR signés.
 */
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { createServer } from 'node:http';

const DOOR = '/api/lfd/folie-event/door';
/** Propres à la liaison avec le serveur de fichiers ; `fetch` a déjà décompressé. */
const HOP_HEADERS = ['connection', 'content-encoding', 'content-length', 'transfer-encoding'];
const HOUR_MS = 3_600_000;

export function trialDoor() {
  /** `k0` : la clé d'avant, celle qu'un essai retire. */
  const pairs = new Map(['k0', 'k1'].map((kid) => [kid, generateKeyPairSync('ed25519')]));
  const state = {
    tickets: new Map(),
    passages: new Map(),
    log: [],
    posts: 0,
    /** Combien de fois la liste entière a été chargée. */
    loads: 0,
    withdrawnKids: [],
    endsAt: Date.now() + HOUR_MS,
    revoked: false,
    loseNext: false,
    seats: [],
    label: 'Porte A',
  };
  const touch = (row) => state.log.push(row);
  const keys = () => ({
    verificationKeys: [...pairs]
      .filter(([kid]) => !state.withdrawnKids.includes(kid))
      .map(([kid, { publicKey }]) => ({
        kid,
        spki: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
      })),
    withdrawnKids: [...state.withdrawnKids],
  });
  const qrOf = (id, kid = 'k1') => {
    const payload = `${kid}.${id}`;
    const { privateKey } = pairs.get(kid);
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
      keys: keys(),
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
    // Une clé retirée compte encore ici : la personne est déjà entrée.
    const pair = pairs.get(kid);
    const given = Buffer.from(proof ?? '', 'base64url');
    return pair !== undefined && verify(null, signed, pair.publicKey, given) ? id : null;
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
            keys: null,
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
      state.loads += 1;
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
          ...keys(),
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

/** @param files l'origine du serveur de fichiers. */
export async function serve(files, door, port = 0) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname.startsWith(DOOR)) {
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      const body = chunks.length === 0 ? null : JSON.parse(Buffer.concat(chunks).toString());
      const token = request.headers['x-folie-event-door-token'];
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
    // Un renvoi se relaie tel quel : c'est au navigateur de le suivre.
    const served = await fetch(files + url.pathname + url.search, { redirect: 'manual' })
      .then(async (answer) => ({ answer, content: Buffer.from(await answer.arrayBuffer()) }))
      .catch(() => null);
    if (served === null) {
      // Le serveur de fichiers s'est fermé sous la demande : une coupure, comme en ligne.
      request.socket.destroy();
      return;
    }
    const { answer, content } = served;
    const headers = Object.fromEntries(answer.headers);
    for (const name of HOP_HEADERS) delete headers[name];
    response.writeHead(answer.status, headers);
    response.end(content);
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
