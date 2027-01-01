import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { opened, ServerDouble, ticket } from './__tests__/door-fixture';
import { Door, UNDO_MS } from './door';
import { DoorApi } from './door-api';
import { DoorDesk } from './door-desk';
import { type Kept, type KeptChange, MemoryDoorStore, NOTHING_KEPT } from './door-store';
import { BATCH_MAX, DoorSync, READ_EVERY_MS, SEND_EVERY_MS } from './door-sync';

const MINUTE_MS = 60_000;

/** Une garde qui tient à un rechargement, et qu'on peut mettre en panne. */
class StoreDouble extends MemoryDoorStore {
  broken = false;
  override write(change: KeptChange): Promise<void> {
    return this.broken ? Promise.reject(new Error('plein')) : super.write(change);
  }
}

interface Phone {
  readonly door: Door;
  readonly desk: DoorDesk;
  readonly sync: DoorSync;
}

/** Un téléphone allumé, sur ce serveur et cette garde. */
async function phone(server: ServerDouble, store = new StoreDouble()): Promise<Phone> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: DoorApi, useValue: server }] });
  const door = TestBed.inject(Door);
  await door.start(() => Promise.resolve(store));
  return { door, desk: TestBed.inject(DoorDesk), sync: TestBed.inject(DoorSync) };
}

/** Le même, sa séance ouverte. */
async function atTheDoor(server: ServerDouble, store = new StoreDouble()): Promise<Phone> {
  const started = await phone(server, store);
  await started.door.openWith('code');
  return started;
}

async function enter({ door }: Phone, id: string): Promise<void> {
  const verdict = door.find(id);
  expect(verdict.kind).toBe('enter');
  await door.letIn(verdict);
}

const later = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const present = ({ desk }: Phone) => desk.presence()?.present;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});

describe('la porte, avec et sans réseau', () => {
  it('fait entrer, envoie, et refuse le même billet', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    await enter(it, 't1');
    expect(it.door.find('t1')).toMatchObject({ kind: 'already_in', earlier: { here: true } });
    expect(present(it)).toBe(1);
    await later(SEND_EVERY_MS);
    expect(server.passages).toHaveLength(1);
    expect(it.desk.waiting()).toHaveLength(0);
    expect(present(it)).toBe(1);
  });

  it('sans réseau, rien ne se perd ; le réseau revenu, tout part une fois', async () => {
    const server = new ServerDouble([ticket('t1'), ticket('t2')]);
    const it = await atTheDoor(server);
    server.failures.push(...Array<'unreachable'>(4).fill('unreachable'));
    await enter(it, 't1');
    await enter(it, 't2');
    await it.door.count('walk_in');
    await later(SEND_EVERY_MS);
    expect(it.sync.online()).toBe(false);
    expect(present(it)).toBe(3);
    await later(5 * MINUTE_MS);
    expect(server.passages).toHaveLength(3);
    expect(it.sync.online()).toBe(true);
    expect(present(it)).toBe(3);
  });

  it('une réponse perdue se rejoue sans compter deux fois', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    server.loseAnswer = true;
    await enter(it, 't1');
    await later(MINUTE_MS);
    expect(server.sent.length).toBeGreaterThan(1);
    expect(server.passages).toHaveLength(1);
    expect(present(it)).toBe(1);
    expect(it.desk.reported()).toEqual([]);
  });

  it('garde un compteur juste quand un gros envoi est classé avant de revenir', async () => {
    const ids = Array.from({ length: 40 }, (_, rank) => `t${String(rank)}`);
    const server = new ServerDouble(ids.map((id) => ticket(id)));
    server.page = 7;
    const it = await atTheDoor(server);
    for (const id of ids) {
      await enter(it, id);
    }
    server.elsewhere('walk_in', 'w1');
    server.elsewhere('exit', 'e1');
    await later(MINUTE_MS);
    expect(server.passages).toHaveLength(42);
    expect(present(it)).toBe(40);
  });

  it('un vert que le serveur classe en double se signale', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    server.change(ticket('t1', { state: 'used', firstEntryAccessId: 'door-b' }));
    await enter(it, 't1');
    await later(SEND_EVERY_MS);
    expect(it.desk.reported().map(({ outcome }) => outcome)).toEqual(['duplicate']);
  });
});

describe('recharger la liste', () => {
  it('un billet entré ici reste refusé, même si le serveur le dit encore valide', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    await enter(it, 't1');
    // Attribuer un nom renumérote le billet : il revient « valide », son entrée n'est pas partie.
    server.failures.push('unreachable');
    server.change(ticket('t1', { attendeeName: 'Zoé' }));
    await it.sync.refresh('changes', null);
    await it.sync.refresh('changes', null);
    expect(it.door.find('t1').kind).toBe('already_in');
    await it.door.loadList();
    expect(it.door.find('t1').kind).toBe('already_in');
    expect(present(it)).toBe(1);
  });

  it('attend que la file soit vide : le compteur ne double pas', async () => {
    const server = new ServerDouble([ticket('t1'), ticket('t2')]);
    const it = await atTheDoor(server);
    await enter(it, 't1');
    server.failures.push('unreachable');
    expect(await it.door.loadList()).toBe(false);
    expect(present(it)).toBe(1);
    await enter(it, 't2');
    expect(await it.door.loadList()).toBe(true);
    expect(server.passages).toHaveLength(2);
    expect(present(it)).toBe(2);
    await later(READ_EVERY_MS);
    expect(present(it)).toBe(2);
  });

  it('un accès ouvert sans liste la charge dès que le réseau revient', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await phone(server);
    const open = server.open;
    server.open = async () => {
      const answer = await open();
      server.failures.push('unreachable');
      return answer;
    };
    await it.door.openWith('code');
    expect(it.door.phase()).toBe('open');
    expect(it.desk.session()).toBeNull();
    await later(MINUTE_MS);
    expect(it.desk.tickets().size).toBe(1);
  });
});

describe('un envoi qui ne passe pas', () => {
  it('un lot trop lourd rapetisse, et finit par passer', async () => {
    const server = new ServerDouble();
    server.heaviest = 3;
    const it = await atTheDoor(server);
    for (let count = 0; count < 12; count += 1) {
      await it.door.count('walk_in');
    }
    await later(20 * MINUTE_MS);
    expect(server.passages).toHaveLength(12);
    expect(it.desk.setAside()).toEqual([]);
  });

  it('un passage refusé est mis de côté seul, et se renvoie d’un geste', async () => {
    const server = new ServerDouble([ticket('t1'), ticket('t2'), ticket('t3')]);
    const it = await atTheDoor(server);
    for (const id of ['t1', 't2', 't3']) {
      await enter(it, id);
    }
    const [, bad] = it.desk.waiting();
    server.poison.add(bad?.clientId ?? '');
    await later(2 * MINUTE_MS);
    expect(it.desk.setAside().map(({ ticketId }) => ticketId)).toEqual(['t2']);
    expect(server.passages).toHaveLength(2);
    expect(present(it)).toBe(3);
    server.poison.clear();
    await it.door.retryAside();
    await later(SEND_EVERY_MS);
    expect(server.passages).toHaveLength(3);
    expect(present(it)).toBe(3);
  });

  it('un serveur qui refuse même un envoi vide ne fait rien mettre de côté', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    await enter(it, 't1');
    server.deaf = true;
    await later(5 * MINUTE_MS);
    expect(it.desk.setAside()).toEqual([]);
    expect(it.desk.waiting()).toHaveLength(1);
    expect(it.sync.rejected()).toBe(true);
    server.deaf = false;
    await later(2 * MINUTE_MS);
    expect(server.passages).toHaveLength(1);
    expect(it.sync.rejected()).toBe(false);
  });

  it('une erreur imprévue n’arrête pas la boucle d’envoi', async () => {
    const server = new ServerDouble();
    const it = await atTheDoor(server);
    const deposit = server.deposit;
    server.deposit = () => {
      server.deposit = deposit;
      return Promise.reject(new TypeError('imprévu'));
    };
    const said = vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
    await it.door.count('walk_in');
    await later(MINUTE_MS);
    expect(said).toHaveBeenCalledOnce();
    expect(server.passages).toHaveLength(1);
  });

  it('n’envoie jamais plus que la taille d’un lot', async () => {
    const server = new ServerDouble();
    const it = await atTheDoor(server);
    await Promise.all(Array.from({ length: BATCH_MAX + 20 }, () => it.door.count('walk_in')));
    await later(MINUTE_MS);
    expect(server.passages).toHaveLength(BATCH_MAX + 20);
    expect(Math.max(...server.sent.map(({ passages }) => passages.length))).toBe(BATCH_MAX);
  });
});

describe('annuler un comptage', () => {
  it('compte tout de suite, mais ne part qu’après le temps d’annuler', async () => {
    const server = new ServerDouble();
    const it = await atTheDoor(server);
    await later(READ_EVERY_MS);
    await it.door.count('walk_in');
    expect(present(it)).toBe(1);
    await later(UNDO_MS - 1);
    expect(server.passages).toHaveLength(0);
    await later(SEND_EVERY_MS + 1);
    expect(server.passages).toHaveLength(1);
    expect(present(it)).toBe(1);
  });

  it('annulé, le passage quitte le téléphone et le serveur n’en sait rien', async () => {
    const server = new ServerDouble();
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    const passage = await it.door.count('exit');
    await expect(it.door.undo(passage)).resolves.toBe(true);
    await later(MINUTE_MS);
    expect(server.passages).toEqual([]);
    expect((await store.load()).passages).toEqual([]);
  });

  it('trop tard, il reste : il est peut-être déjà parti', async () => {
    const it = await atTheDoor(new ServerDouble());
    const passage = await it.door.count('walk_in');
    await later(UNDO_MS);
    await expect(it.door.undo(passage)).resolves.toBe(false);
    expect(it.desk.passages()).toHaveLength(1);
  });

  it('une entrée par billet n’attend pas une sortie retenue', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    await later(READ_EVERY_MS + 2_000);
    await it.door.count('exit');
    await enter(it, 't1');
    await later(SEND_EVERY_MS - 2_000);
    expect(server.passages.map(({ kind }) => kind)).toEqual(['ticket_entry']);
  });

  it('un téléphone éteint pendant ce temps envoie le passage au réveil', async () => {
    const server = new ServerDouble();
    const store = new StoreDouble();
    await (await atTheDoor(server, store)).door.count('walk_in');
    await phone(server, store);
    await later(SEND_EVERY_MS);
    expect(server.passages).toHaveLength(1);
  });

  it('rendre le téléphone n’attend pas et ne perd rien', async () => {
    const server = new ServerDouble();
    const it = await atTheDoor(server);
    await it.door.count('walk_in');
    await expect(it.door.sendAll()).resolves.toBe(0);
    expect(server.passages).toHaveLength(1);
  });

  it('recharger la liste pendant ce temps ne compte pas deux fois', async () => {
    const it = await atTheDoor(new ServerDouble());
    await it.door.count('walk_in');
    await expect(it.door.loadList()).resolves.toBe(true);
    expect(present(it)).toBe(1);
    await later(MINUTE_MS);
    expect(present(it)).toBe(1);
  });
});

describe('les refus et le bilan', () => {
  it('compte un refus sans garder qui, et pas un code quelconque', async () => {
    const store = new StoreDouble();
    const it = await atTheDoor(new ServerDouble([ticket('t1', { state: 'cancelled' })]), store);
    await it.door.refuse(it.door.find('t1'));
    await it.door.refuse(await it.door.read('https://exemple.test'));
    const kept = await store.load();
    expect(kept.access?.refusals).toBe(1);
    expect(JSON.stringify(kept.access)).not.toContain('t1');
    expect(it.desk.refusals()).toMatchObject([{ ticketId: 't1', kind: 'cancelled' }]);
  });

  it('le nombre de refus survit à un échange avec le serveur et à un rechargement', async () => {
    const server = new ServerDouble([ticket('t1', { state: 'cancelled' }), ticket('t2')]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    await it.door.refuse(it.door.find('t1'));
    await enter(it, 't2');
    await later(SEND_EVERY_MS);
    await it.door.loadList();
    expect((await phone(server, store)).desk.access()?.refusals).toBe(1);
  });

  it('tout reçu, le bilan reste à l’écran et le téléphone est vide', async () => {
    const server = new ServerDouble([ticket('t1'), ticket('t2', { state: 'cancelled' })]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    await enter(it, 't1');
    await it.door.count('walk_in');
    await it.door.count('exit');
    await it.door.refuse(it.door.find('t2'));
    await later(MINUTE_MS);
    server.over = true;
    await later(61 * MINUTE_MS);
    expect(await store.load()).toEqual(NOTHING_KEPT);
    expect(it.desk.recap()).toMatchObject({ door: 'Porte A', entries: 2, refusals: 1 });
    await it.desk.closeRecap();
    expect(it.desk.recap()).toBeNull();
    expect(it.desk.ended()).toBe('all_received');
  });

  /** Régression : le bouton ne faisait rien entre le dernier envoi et l'échange suivant. */
  it('se ferme dès que tout est reçu, sans attendre le dernier échange', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    await enter(it, 't1');
    await it.sync.flush();
    await it.desk.leave(it.desk.access()?.accessId ?? '', 'over');
    expect(it.desk.recap()).toMatchObject({ entries: 1 });
    await it.desk.closeRecap();
    await later(MINUTE_MS);
    expect(it.desk.recap()).toBeNull();
    expect(await store.load()).toEqual(NOTHING_KEPT);
  });

  it('un téléphone rendu en pleine soirée ne montre pas de bilan', async () => {
    const it = await atTheDoor(new ServerDouble());
    await it.door.giveBack();
    expect(it.desk.recap()).toBeNull();
  });
});

describe('recharger sur « à vérifier »', () => {
  it('sans réseau, le dit ; un billet trouvé par son nom ne se relit pas', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    const verdict = {
      ...it.door.find('t9'),
      designated: { by: 'qr', qr: 'k1.t9.AAAA', ticketId: 't9', signature: 'genuine' },
    } as const;
    server.failures.push('unreachable');
    await expect(it.door.reread(verdict)).resolves.toBeNull();
    await expect(it.door.reread(it.door.find('t1'))).resolves.toBeNull();
  });
});

describe('la fin de la séance', () => {
  it('efface les noms à l’heure, sans réseau, et dépose encore', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    server.failures.push(...Array<'unreachable'>(200).fill('unreachable'));
    await enter(it, 't1');
    await later(61 * MINUTE_MS);
    expect(it.door.phase()).toBe('over');
    const kept = await store.load();
    expect(JSON.stringify(kept)).not.toContain('Lopez');
    expect(kept.passages).toHaveLength(1);
    server.failures.length = 0;
    server.over = true;
    await later(2 * MINUTE_MS);
    expect(server.passages).toHaveLength(1);
    expect(it.door.phase()).toBe('closed');
    expect(it.desk.ended()).toBe('all_received');
    expect(await store.load()).toEqual(NOTHING_KEPT);
  });

  it('un téléphone rallumé après la fin n’affiche plus aucun nom', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const store = new StoreDouble();
    await enter(await atTheDoor(server, store), 't1');
    TestBed.resetTestingModule();
    vi.setSystemTime(Date.now() + 3 * 60 * MINUTE_MS);
    server.failures.push('unreachable');
    const it = await phone(server, store);
    expect(it.door.phase()).toBe('over');
    expect(it.desk.tickets().size).toBe(0);
    expect(JSON.stringify(await store.load())).not.toContain('Lopez');
  });

  it('un accès coupé efface la liste et dit ce qui est perdu', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const it = await atTheDoor(server);
    server.failures.push('refused');
    await enter(it, 't1');
    await later(SEND_EVERY_MS);
    expect(it.door.phase()).toBe('cut');
    expect(it.desk.tickets().size).toBe(0);
    expect(it.desk.waiting()).toHaveLength(1);
    const calls = server.sent.length;
    await later(5 * MINUTE_MS);
    expect(server.sent).toHaveLength(calls);
  });
});

describe('ce que le téléphone garde', () => {
  it('rallumé en pleine soirée, il refuse encore le billet entré et envoie le passage', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const store = new StoreDouble();
    const before = await atTheDoor(server, store);
    server.failures.push('unreachable');
    await enter(before, 't1');
    TestBed.resetTestingModule();
    const it = await phone(server, store);
    expect(it.door.phase()).toBe('open');
    expect(it.door.find('t1').kind).toBe('already_in');
    await later(MINUTE_MS);
    expect(server.passages).toHaveLength(1);
    expect(present(it)).toBe(1);
  });

  it('stockage en panne : la porte continue, le dit, et se remet entière', async () => {
    const server = new ServerDouble([ticket('t1'), ticket('t2')]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    store.broken = true;
    await enter(it, 't1');
    expect(it.desk.storageFailed()).toBe(true);
    await later(SEND_EVERY_MS);
    expect(server.passages).toHaveLength(1);
    store.broken = false;
    await enter(it, 't2');
    expect(it.desk.storageFailed()).toBe(false);
    expect((await store.load()).passages).toHaveLength(2);
    expect((await store.load()).access?.cursor).toBe(it.desk.access()?.cursor);
  });

  it('un téléphone rendu pendant un appel ne se remplit pas de nouveau', async () => {
    const server = new ServerDouble([ticket('t1')]);
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    server.change(ticket('t9', { holderName: 'Nom Tardif' }));
    const reading = it.sync.refresh('changes', null);
    await it.door.giveBack();
    await reading;
    expect(it.door.phase()).toBe('closed');
    expect(await store.load()).toEqual(NOTHING_KEPT);
  });

  it('l’heure fausse du téléphone ne finit pas la séance', () => {
    const access = { ...opened(MINUTE_MS), accessId: 'a', state: 'open', cursor: '0' } as const;
    const desk = TestBed.inject(DoorDesk);
    expect(desk.isOver({ ...access, clockOffset: 0 })).toBe(false);
  });
});

describe('les clés des billets', () => {
  const KEY = { kid: 'k1', spki: 'AAAA' };
  const NEXT = { kid: 'k2', spki: 'BBBB' };
  const KEYS = { verificationKeys: [KEY], withdrawnKids: [] };
  const OLD_QR = 'k1.t1.AAAA';

  function withKeys(): ServerDouble {
    const server = new ServerDouble([ticket('t1')]);
    server.keys = KEYS;
    return server;
  }

  it('un retrait arrive avec les changements, sans que rien d’autre ait bougé', async () => {
    const server = withKeys();
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    expect(it.desk.session()).toMatchObject(KEYS);
    server.keys = { verificationKeys: [NEXT], withdrawnKids: ['k1'] };
    await later(READ_EVERY_MS);
    expect(it.desk.session()).toMatchObject(server.keys);
    expect((await store.load()).session).toMatchObject(server.keys);
    // Un scan refuse, et ne recharge pas la liste à chaque fois.
    const { loads } = server;
    expect((await it.door.read(OLD_QR)).kind).toBe('withdrawn');
    expect((await it.door.read(OLD_QR)).kind).toBe('withdrawn');
    expect(server.loads).toBe(loads);
    await enter(it, 't1');
  });

  it('un envoi de passage les apporte aussi', async () => {
    const server = withKeys();
    const it = await atTheDoor(server);
    server.keys = { verificationKeys: [], withdrawnKids: ['k1'] };
    await it.door.count('walk_in');
    await later(SEND_EVERY_MS);
    expect(it.desk.session()?.withdrawnKids).toEqual(['k1']);
  });

  it('un serveur qui ne sait pas les dire laisse au téléphone les siennes', async () => {
    const server = withKeys();
    const it = await atTheDoor(server);
    server.keysUnread = true;
    server.change(ticket('t2'));
    await later(READ_EVERY_MS);
    expect(it.desk.tickets().size).toBe(2);
    expect(it.desk.session()).toMatchObject(KEYS);
  });

  it('les mêmes clés, relues, n’écrivent rien sur le téléphone', async () => {
    const server = withKeys();
    const store = new StoreDouble();
    const it = await atTheDoor(server, store);
    const write = vi.spyOn(store, 'write');
    server.keys = { verificationKeys: [{ ...KEY }], withdrawnKids: [] };
    await it.sync.refresh('changes', null);
    expect(write).not.toHaveBeenCalled();
  });

  it('une séance gardée avant ces champs s’ouvre, puis les apprend', async () => {
    const server = withKeys();
    const store = new StoreDouble();
    await atTheDoor(server, store);
    const kept = await store.load();
    if (kept.session === null) {
      throw new Error('Une séance est attendue.');
    }
    const older: Kept = { ...kept, session: { ...kept.session, withdrawnKids: undefined } };
    TestBed.resetTestingModule();
    server.failures.push('unreachable');
    const it = await phone(server, new StoreDouble(older));
    await enter(it, 't1');
    expect((await it.door.read(OLD_QR)).kind).not.toBe('withdrawn');
    server.keys = { verificationKeys: [], withdrawnKids: ['k1'] };
    await later(MINUTE_MS);
    expect((await it.door.read(OLD_QR)).kind).toBe('withdrawn');
  });
});

describe('Door : venir de « Scanner »', () => {
  const asked = { code: 'code', sessionId: 'session' };

  it('ouvre la séance demandée ; un code refusé se dit, et n’ouvre rien', async () => {
    const server = new ServerDouble([ticket('a')]);
    const first = await phone(server);
    await first.door.arrive(asked);
    expect(first.door.phase()).toBe('open');
    expect(first.door.arrivalRefusal()).toBeNull();

    const refused = new ServerDouble();
    refused.failures.push('not_found');
    const second = await phone(refused);
    await second.door.arrive(asked);
    expect(second.door.phase()).toBe('closed');
    expect(second.door.arrivalRefusal()).toBe('not_found');
    expect(second.door.arriving()).toBe(false);
  });

  it('un téléphone déjà à la porte la garde, et le dit si on en voulait une autre', async () => {
    const held = await atTheDoor(new ServerDouble([ticket('a')]));
    const sessionId = held.desk.session()?.session.id ?? '';
    await held.door.arrive({ code: 'neuf', sessionId });
    expect(held.door.arrivalRefusal()).toBeNull();
    await held.door.arrive({ code: 'neuf', sessionId: 'une-autre' });
    expect(held.door.arrivalRefusal()).toBe('other_session');
    expect(held.desk.session()?.session.id).toBe(sessionId);
  });
});
