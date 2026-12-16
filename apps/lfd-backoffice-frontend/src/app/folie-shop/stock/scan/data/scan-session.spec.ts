import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ChannelDouble,
  DurableDouble,
  httpError,
  locksDouble,
  ServerDouble,
} from '../__tests__/scan-doubles';
import { MemoryScanQueueStore } from './memory-scan-queue.store';
import { SCAN_BATCH_MAX } from './scan-reading';
import type { ScanQueueStore } from './scan-queue.store';
import { ScanSession } from './scan-session';

const FIRST_RETRY_MS = 2_000;
const opened: ScanSession[] = [];

const ANA = { id: 'u1', name: 'Ana Petit' };
const BOB = { id: 'u2', name: 'Bob Martin' };

function tab(store: ScanQueueStore, server: ServerDouble, sessionId = 'receipt:r1', user = ANA) {
  const sent = vi.fn();
  const session = new ScanSession(store, {
    sessionId,
    user,
    send: server.send,
    sent,
  });
  opened.push(session);
  return { session, sent };
}

/** Laisse finir les promesses en chaîne, sans avancer les délais de renvoi. */
async function quiet(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersByTimeAsync(0);
}

async function scanAll(session: ScanSession, codes: readonly string[]): Promise<void> {
  for (const code of codes) {
    await session.record(code, { condition: 'good' });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('BroadcastChannel', ChannelDouble);
  Object.defineProperty(navigator, 'locks', { configurable: true, value: locksDouble() });
});

afterEach(() => {
  for (const session of opened.splice(0)) {
    session.close();
  }
  Reflect.deleteProperty(navigator, 'locks');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('ScanSession', () => {
  it('écrit la lecture dans la file avant de la montrer, avec son identifiant, son instant et son auteur', async () => {
    const store = new DurableDouble();
    let release = (): void => undefined;
    const add = store.add.bind(store);
    vi.spyOn(store, 'add').mockImplementation(async (reading) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      await add(reading);
    });
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(0) });
    const { session } = tab(store, server);
    await session.start();
    const recording = session.record('A', { condition: 'damaged' });
    await quiet();
    expect(session.waiting()).toEqual([]);
    release();
    await expect(recording).resolves.toBe('kept');
    const [reading] = session.waiting();
    expect(reading).toMatchObject({
      code: 'A',
      sessionId: 'receipt:r1',
      userId: 'u1',
      readAt: new Date().toISOString(),
      context: { condition: 'damaged' },
    });
    expect(reading?.scanId).toMatch(/^[\da-f-]{36}$/u);
  });

  it('une écriture refusée par le navigateur se dit, et ne compte pas', async () => {
    const store = new DurableDouble();
    vi.spyOn(store, 'add').mockRejectedValue(new Error('plus de place'));
    const { session } = tab(store, new ServerDouble());
    await expect(session.record('A', {})).resolves.toBe('not_kept');
    expect(session.waiting()).toEqual([]);
  });

  it('refuse un code trop long avant de le garder : il bloquerait tout le lot', async () => {
    const { session } = tab(new DurableDouble(), new ServerDouble());
    await expect(session.record('9'.repeat(65), {})).resolves.toBe('too_long');
    expect(session.waiting()).toEqual([]);
  });

  it('envoie dans l’ordre, un envoi à la fois, et retire seulement après la réponse', async () => {
    const server = new ServerDouble();
    let answer = (): void => undefined;
    server.next.push(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { session, sent } = tab(new DurableDouble(), server);
    await session.start();
    await scanAll(session, ['A', 'B', 'C']);
    await quiet();
    expect(server.batches).toEqual([['A']]);
    expect(session.waiting()).toHaveLength(3);
    expect(session.holdsBack()).toContain('3 lectures');
    answer();
    await quiet();
    expect(server.batches).toEqual([['A'], ['B', 'C']]);
    expect(server.mostInFlight).toBe(1);
    expect(session.waiting()).toEqual([]);
    expect(session.holdsBack()).toBeNull();
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('coupe une longue attente en lots de 500, dans l’ordre', async () => {
    const store = new DurableDouble();
    const offline = new ServerDouble();
    offline.next.push({ refuse: httpError(0) });
    const codes = Array.from({ length: SCAN_BATCH_MAX + 2 }, (_, index) => String(index));
    const before = tab(store, offline).session;
    await scanAll(before, codes);
    before.close();
    const server = new ServerDouble();
    await tab(store, server).session.start();
    expect(server.batches.map((batch) => batch.length)).toEqual([SCAN_BATCH_MAX, 2]);
    expect(server.counted).toEqual(codes);
  });

  it('réseau perdu au milieu : le premier lot est parti, le reste attend et repart tout seul', async () => {
    const store = new DurableDouble();
    const offline = new ServerDouble();
    offline.next.push({ refuse: httpError(0) });
    const codes = Array.from({ length: SCAN_BATCH_MAX + 1 }, (_, index) => String(index));
    const before = tab(store, offline).session;
    await scanAll(before, codes);
    before.close();
    const server = new ServerDouble();
    server.next.push('accept', { refuse: httpError(0) });
    const { session } = tab(store, server);
    await session.start();
    expect(session.waiting()).toHaveLength(1);
    expect(session.state().kind).toBe('retry');
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(session.waiting()).toEqual([]);
    expect(server.counted).toEqual(codes);
  });

  it('réponse perdue après un succès : le même identifiant repart, et n’est compté qu’une fois', async () => {
    const server = new ServerDouble();
    server.next.push('lose_answer');
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await session.record('A', {});
    await quiet();
    expect(session.waiting()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(server.batches).toEqual([['A'], ['A']]);
    expect(server.counted).toEqual(['A']);
    expect(session.waiting()).toEqual([]);
  });

  it('un envoi sans réponse est tenu pour perdu, et repart', async () => {
    const server = new ServerDouble();
    server.next.push(new Promise(() => undefined));
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await session.record('A', {});
    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.state().kind).toBe('retry');
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(session.waiting()).toEqual([]);
  });

  it('espace ses essais, et une lecture neuve ne les presse pas', async () => {
    const server = new ServerDouble();
    server.next.push(...Array.from({ length: 3 }, () => ({ refuse: httpError(503) })));
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await session.record('A', {});
    await quiet();
    await session.record('B', {});
    await quiet();
    expect(server.batches).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(server.batches).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(server.batches).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(server.batches).toHaveLength(3);
  });

  it('le retour du réseau envoie tout de suite', async () => {
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(0) });
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await session.record('A', {});
    await quiet();
    window.dispatchEvent(new Event('online'));
    await quiet();
    expect(session.waiting()).toEqual([]);
  });

  it('rechargement : ce qui attendait se retrouve et part à la réouverture', async () => {
    const store = new DurableDouble();
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(0) });
    const before = tab(store, server).session;
    await before.start();
    await scanAll(before, ['A', 'B']);
    await quiet();
    before.close();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(server.batches).toHaveLength(1);
    const after = tab(store, server).session;
    expect(after.holdsBack()).not.toBeNull();
    await after.start();
    expect(server.counted).toEqual(['A', 'B']);
    expect(after.holdsBack()).toBeNull();
  });

  it('deux comptages sur le même poste ne se mélangent pas', async () => {
    const store = new DurableDouble();
    const [one, two] = [new ServerDouble(), new ServerDouble()];
    two.next.push({ refuse: httpError(409, 'Déjà validée.') });
    const first = tab(store, one, 'receipt:r1').session;
    const second = tab(store, two, 'receipt:r2').session;
    await scanAll(second, ['B']);
    await scanAll(first, ['A']);
    await quiet();
    expect(one.counted).toEqual(['A']);
    expect(first.holdsBack()).toBeNull();
    expect(second.waiting().map((reading) => reading.code)).toEqual(['B']);
    expect([...(await store.waitingCounts())]).toEqual([['receipt:r2', 1]]);
  });

  it('deux onglets : un seul envoi à la fois, rien en double, et l’autre onglet l’apprend', async () => {
    const store = new DurableDouble();
    const server = new ServerDouble();
    let answer = (): void => undefined;
    server.next.push(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const left = tab(store, server);
    const right = tab(store, server);
    await left.session.start();
    await right.session.start();
    await left.session.record('A', {});
    await quiet();
    // La lecture de l'autre onglet retient aussi la validation ici.
    expect(right.session.holdsBack()).toContain('1 lecture');
    await right.session.record('B', {});
    await quiet();
    expect(server.mostInFlight).toBe(1);
    answer();
    await quiet();
    await quiet();
    expect(server.batches).toEqual([['A'], ['B']]);
    expect(server.mostInFlight).toBe(1);
    expect(left.session.waiting()).toEqual([]);
    expect(right.session.waiting()).toEqual([]);
    expect(right.sent).toHaveBeenCalled();
    expect(left.session.holdsBack()).toBeNull();
  });

  it('un onglet fermé sans avoir envoyé laisse sa lecture à l’autre', async () => {
    const store = new DurableDouble();
    const [mute, server] = [new ServerDouble(), new ServerDouble()];
    mute.next.push({ refuse: httpError(0) });
    server.next.push({ refuse: httpError(0) });
    const closing = tab(store, mute).session;
    const staying = tab(store, server).session;
    await staying.start();
    await closing.record('A', {});
    await quiet();
    closing.close();
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(server.counted).toEqual(['A']);
    expect(staying.holdsBack()).toBeNull();
  });

  it.each([409, 422])(
    'refus %i : garde tout, n’insiste pas, et montre les mots du serveur',
    async (status) => {
      const server = new ServerDouble();
      server.next.push({ refuse: httpError(status, 'La réception est déjà validée.') });
      const { session } = tab(new DurableDouble(), server);
      await session.start();
      await session.record('A', {});
      await quiet();
      await session.record('B', {});
      window.dispatchEvent(new Event('online'));
      await vi.advanceTimersByTimeAsync(300_000);
      expect(server.batches).toHaveLength(1);
      expect(session.waiting()).toHaveLength(2);
      expect(session.state()).toEqual({
        kind: 'refused',
        message: 'La réception est déjà validée.',
      });
      expect(session.holdsBack()).not.toBeNull();
      await session.retry();
      expect(server.counted).toEqual(['A', 'B']);
    },
  );

  it('retirer la lecture refusée laisse partir les autres', async () => {
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(0) }, { refuse: httpError(400, 'Compté trop grand.') });
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await scanAll(session, ['A', 'B']);
    await quiet();
    await vi.advanceTimersByTimeAsync(FIRST_RETRY_MS);
    expect(session.state().kind).toBe('refused');
    await session.discard(session.waiting().filter((reading) => reading.code === 'A'));
    expect(server.counted).toEqual(['B']);
    expect(session.waiting()).toEqual([]);
  });

  it('session expirée : rien ne se perd, et le retour sur l’onglet réessaie', async () => {
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(401) });
    const { session } = tab(new DurableDouble(), server);
    await session.start();
    await session.record('A', {});
    await quiet();
    expect(session.state().kind).toBe('signed_out');
    expect(session.waiting()).toHaveLength(1);
    document.dispatchEvent(new Event('visibilitychange'));
    await quiet();
    expect(server.counted).toEqual(['A']);
  });

  it('sans garde durable, quitter la page avec une lecture en attente prévient', async () => {
    const server = new ServerDouble();
    server.next.push({ refuse: httpError(0) });
    const { session } = tab(new MemoryScanQueueStore(), server);
    await session.start();
    const leaving = (): boolean => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(leaving()).toBe(false);
    await session.record('A', {});
    await quiet();
    expect(leaving()).toBe(true);
  });

  it('une file qui ne se relit plus bloque les gestes finaux, et le dit', async () => {
    const store = new DurableDouble();
    vi.spyOn(store, 'ofSession').mockRejectedValue(new Error('base fermée'));
    const { session } = tab(store, new ServerDouble());
    await session.start();
    expect(session.state().kind).toBe('unreadable');
    expect(session.holdsBack()).toContain('rechargez la page');
  });

  // Régression : les lectures d'Ana partaient sous le compte de Bob, connecté après elle.
  it('n’envoie que les lectures de la personne connectée, et garde celles des autres', async () => {
    const store = new DurableDouble();
    const offline = new ServerDouble();
    offline.next.push({ refuse: httpError(0) });
    const ana = tab(store, offline).session;
    await ana.start();
    await scanAll(ana, ['A1', 'A2']);
    await quiet();
    ana.close();
    const server = new ServerDouble();
    const bob = tab(store, server, 'receipt:r1', BOB).session;
    await bob.start();
    await bob.record('B1', {});
    await quiet();
    expect(server.counted).toEqual(['B1']);
    expect(bob.waiting()).toEqual([]);
    expect(bob.others().map((reading) => reading.code)).toEqual(['A1', 'A2']);
    expect(bob.state().kind).toBe('idle');
    expect(bob.holdsBack()).toBe('2 lectures d’Ana Petit attendent sa reconnexion sur ce poste.');
    bob.close();
    const back = tab(store, server).session;
    await back.start();
    expect(server.counted).toEqual(['B1', 'A1', 'A2']);
    expect(back.holdsBack()).toBeNull();
  });

  it('les lectures d’une autre personne ne sortent que par un retrait voulu', async () => {
    const store = new DurableDouble();
    const offline = new ServerDouble();
    offline.next.push({ refuse: httpError(0) });
    const ana = tab(store, offline).session;
    await ana.start();
    await ana.record('A', {});
    ana.close();
    const server = new ServerDouble();
    const bob = tab(store, server, 'receipt:r1', BOB).session;
    await bob.start();
    await bob.retry();
    expect(bob.others()).toHaveLength(1);
    await bob.discard(bob.others());
    expect(bob.others()).toEqual([]);
    expect(bob.holdsBack()).toBeNull();
    expect(server.counted).toEqual([]);
  });
});
