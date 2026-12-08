import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { ShopItemView, ShopQuotePayload } from '@lfd/contracts';
import type {
  OpenPlannedColumnPayload,
  PlannerView,
  PutPlannedColumnPayload,
} from '@lfd/shop-contracts';

import { OrderContextStore, type ServiceChoice } from '../order-context.store';
import { ShopCatalogue } from '../shop/shop-catalogue.store';
import { ClientPlanner } from './client-planner.service';
import { PlannerBoard } from './planner-board.store';
import { cellKey, columnKey, draftCell, quotePayload } from './planner-grid';
import {
  lineCheck,
  plannedColumn,
  plannerView,
  PLANNER_DAY,
  PLANNER_NEXT_DAY,
} from './planner.fixture';

const SLOT = { start: '07:00', end: '09:00' };
const LATE = { start: '11:00', end: '12:00' };
const DELIVERY = {
  method: 'delivery' as const,
  deliveryAddress: {
    label: '',
    ligne1: '3 quai Vallin',
    ligne2: '',
    codePostal: '74000',
    ville: 'Annecy',
    pays: 'France',
  },
  pickupAddressId: null,
};

const PICKUP: ServiceChoice = {
  mode: 'pickup',
  pickupAddressId: 'pt_labo',
  place: 'Le Labo',
  at: 'au Labo',
  address: '',
  slot: '7 h – 9 h',
  window: SLOT,
  date: PLANNER_DAY,
};

/** Le croissant se prend par six au moins (minimum pro). */
const ITEMS: Readonly<Record<string, Partial<ShopItemView>>> = {
  'VIE-001': { sku: 'VIE-001', name: 'Croissant', minQuantity: 6 },
  'PAI-001': { sku: 'PAI-001', name: 'Baguette' },
};

let views: PlannerView[];
let opened: OpenPlannedColumnPayload[];
let written: { id: string; payload: PutPlannedColumnPayload; keepalive: boolean }[];
let quoted: ShopQuotePayload[];
let writeFails: unknown;
let withdrawn: string[];
let withdrawFails: unknown;
const choice = signal<ServiceChoice | null>(PICKUP);

function boardWith(first: PlannerView): PlannerBoard {
  views = [first];
  opened = [];
  written = [];
  quoted = [];
  writeFails = null;
  withdrawn = [];
  withdrawFails = null;
  choice.set(PICKUP);
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      PlannerBoard,
      { provide: OrderContextStore, useValue: { choice } },
      {
        provide: ShopCatalogue,
        useValue: { itemOf: (sku: string) => ITEMS[sku] ?? null },
      },
      {
        provide: ClientPlanner,
        useValue: {
          read: () => Promise.resolve(views.at(-1)),
          open: (payload: OpenPlannedColumnPayload) => {
            opened.push(payload);
            return Promise.resolve({ id: 'col_new', version: 1 });
          },
          write: (id: string, payload: PutPlannedColumnPayload, keepalive = false) => {
            written.push({ id, payload, keepalive });
            return writeFails === null
              ? Promise.resolve({ version: payload.version + 1 })
              : Promise.reject(writeFails);
          },
          withdraw: (id: string) => {
            withdrawn.push(id);
            return withdrawFails === null ? Promise.resolve() : Promise.reject(withdrawFails);
          },
          quote: (payload: ShopQuotePayload) => {
            quoted.push(payload);
            return Promise.resolve(8420);
          },
        },
      },
    ],
  });
  return TestBed.inject(PlannerBoard);
}

describe('PlannerBoard', () => {
  it('lit la vue, range les colonnes en cases, et chiffre chaque case remplie', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    await Promise.resolve();

    const key = cellKey(PLANNER_DAY, SLOT);
    expect(board.status()).toBe('ready');
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.lines).toEqual([
      { sku: 'VIE-001', quantity: 10 },
    ]);
    expect(quoted).toHaveLength(1);
    expect(board.totals().get(key)).toBe(8420);
  });

  it('un échec de la première lecture est un échec de la page', async () => {
    const board = boardWith(plannerView());
    TestBed.inject(ClientPlanner).read = () => Promise.reject(new Error('réseau'));
    await board.load(PLANNER_DAY);

    expect(board.status()).toBe('failed');
  });

  it('un favori déposé dans une case vide l’ouvre, puis l’écrit à la quantité minimale', async () => {
    const board = boardWith(plannerView({ days: [], shownDays: [PLANNER_DAY] }));
    await board.load(PLANNER_DAY);
    board.addDay(PLANNER_NEXT_DAY);
    const key = cellKey(PLANNER_NEXT_DAY, SLOT);

    board.add('VIE-001', key);
    await board.flushNow();

    expect(opened).toEqual([
      {
        day: PLANNER_NEXT_DAY,
        routing: {
          method: 'pickup',
          deliveryAddress: null,
          pickupAddressId: 'pt_labo',
          window: SLOT,
        },
      },
    ]);
    expect(written[0]?.id).toBe('col_new');
    expect(written[0]?.payload.lines).toEqual([{ sku: 'VIE-001', quantity: 6 }]);
  });

  it('à la fermeture de l’onglet, l’écriture part en keepalive', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const key = cellKey(PLANNER_DAY, SLOT);

    board.setQuantity(key, 'VIE-001', 12);
    expect(board.hasUnsavedWrites()).toBe(true);
    await board.flushNow(true);

    expect(written).toHaveLength(1);
    expect(written[0]?.keepalive).toBe(true);
    expect(board.hasUnsavedWrites()).toBe(false);
  });

  it('plusieurs gestes sur une case partent en UNE écriture de la case entière', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const key = cellKey(PLANNER_DAY, SLOT);

    board.add('PAI-001', key);
    board.setQuantity(key, 'VIE-001', 12);
    await board.flushNow();

    expect(opened).toEqual([]);
    expect(written).toHaveLength(1);
    expect(written[0]?.payload).toMatchObject({
      version: 1,
      lines: [
        { sku: 'VIE-001', quantity: 12 },
        { sku: 'PAI-001', quantity: 1 },
      ],
    });
  });

  it('un déplacement vide la case de départ et ajoute à celle d’arrivée', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    board.addDay(PLANNER_NEXT_DAY);
    const from = cellKey(PLANNER_DAY, SLOT);
    const to = cellKey(PLANNER_NEXT_DAY, SLOT);

    board.move('VIE-001', from, to);

    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.lines).toEqual([]);
    expect(board.card(cellKey(PLANNER_NEXT_DAY, SLOT))?.lines).toEqual([
      { sku: 'VIE-001', quantity: 10 },
    ]);
  });

  it('un 409 (jour gelé, ou écrit ailleurs) relit la grille au lieu d’afficher une erreur', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    writeFails = new HttpErrorResponse({ status: 409 });
    views.push(
      plannerView({ days: [{ day: PLANNER_DAY, columns: [plannedColumn({ version: 3 })] }] }),
    );

    board.setQuantity(cellKey(PLANNER_DAY, SLOT), 'VIE-001', 20);
    await board.flushNow();

    expect(board.writeError()).toBeNull();
    expect(board.reloadedAfterConflict()).toBe(true);
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.lines).toEqual([
      { sku: 'VIE-001', quantity: 10 },
    ]);
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.version).toBe(3);
  });

  it('un autre refus s’affiche, et la case garde ce que le client a fait', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    writeFails = new HttpErrorResponse({ status: 400, error: { message: 'Quantité refusée.' } });

    board.setQuantity(cellKey(PLANNER_DAY, SLOT), 'VIE-001', 20);
    await board.flushNow();

    expect(board.writeError()).toBe('Quantité refusée.');
  });

  it('un jour sans commande en montre une vide, préremplie du choix de la boutique, sans rien écrire', async () => {
    const board = boardWith(plannerView({ days: [] }));
    await board.load(PLANNER_DAY);

    const [card] = board.cardsOf(PLANNER_DAY);
    expect(board.cardsOf(PLANNER_DAY)).toHaveLength(1);
    expect(card).toMatchObject({
      key: cellKey(PLANNER_DAY, SLOT),
      window: SLOT,
      routing: { method: 'pickup', pickupAddressId: 'pt_labo' },
      columnId: null,
      lines: [],
    });
    await board.flushNow();
    expect(opened).toEqual([]);
  });

  /**
   * Régression : seul aujourd'hui était tenu pour fermé ; un jour à venir où la
   * boutique ne prend plus rien proposait encore une carte vide et « ＋ Une commande ».
   */
  it('un jour à venir fermé pour tous les favoris n’accepte aucune commande', async () => {
    const closed = { cause: 'deadline_closed' as const, reason: 'Commandes fermées pour ce jour.' };
    const board = boardWith(
      plannerView({
        days: [],
        checks: ['VIE-001', 'PAI-001'].map((sku) =>
          lineCheck({ sku, quantityIndependent: true, blocking: closed }),
        ),
      }),
    );
    await board.load(PLANNER_DAY);

    expect(board.acceptsOrders(PLANNER_DAY)).toBe(false);
    expect(board.cardsOf(PLANNER_DAY)).toEqual([]);
  });

  it('une commande sans mode ni heure s’enregistre dès son premier article, sans devis ; le choix la réécrit', async () => {
    const board = boardWith(plannerView({ days: [] }));
    choice.set(null);
    await board.load(PLANNER_DAY);
    const key = board.cardsOf(PLANNER_DAY)[0]?.key ?? '';

    board.add('VIE-001', key);
    // Le serveur relu rend la colonne ouverte, sans acheminement.
    views.push(
      plannerView({
        days: [
          {
            day: PLANNER_DAY,
            columns: [
              plannedColumn({
                id: 'col_new',
                version: 2,
                routing: null,
                lines: [{ sku: 'VIE-001', quantity: 6 }],
              }),
            ],
          },
        ],
      }),
    );
    await board.flushNow();
    await Promise.resolve();

    expect(opened).toEqual([{ day: PLANNER_DAY, routing: null }]);
    expect(written[0]?.payload).toMatchObject({
      routing: null,
      lines: [{ sku: 'VIE-001', quantity: 6 }],
    });
    expect(quoted).toEqual([]);
    expect(board.hasUnsavedWrites()).toBe(false);
    const saved = board.cardsOf(PLANNER_DAY)[0];
    expect(saved).toMatchObject({
      key: columnKey(PLANNER_DAY, 'col_new'),
      columnId: 'col_new',
      routing: null,
    });

    const chosen = await board.choose(
      saved?.key ?? '',
      { window: LATE, routing: DELIVERY },
      new Date(),
    );

    expect(opened).toHaveLength(1);
    expect(written.at(-1)).toMatchObject({
      id: 'col_new',
      payload: { version: 2, routing: { ...DELIVERY, window: LATE } },
    });
    expect(chosen).toBe(cellKey(PLANNER_DAY, LATE));
  });

  it('au rechargement, une commande enregistrée sans mode ni heure reste là', async () => {
    const board = boardWith(
      plannerView({
        days: [{ day: PLANNER_DAY, columns: [plannedColumn({ id: 'col_9', routing: null })] }],
      }),
    );
    choice.set(null);
    await board.load(PLANNER_DAY);

    expect(board.cardsOf(PLANNER_DAY)).toEqual([
      expect.objectContaining({
        key: columnKey(PLANNER_DAY, 'col_9'),
        window: null,
        routing: null,
      }),
    ]);
  });

  it('« ＋ Une commande » ajoute une carte sans heure, au mode prérempli', async () => {
    const board = boardWith(plannerView());
    choice.set(null);
    await board.load(PLANNER_DAY);

    board.addCard(PLANNER_DAY);

    const cards = board.cardsOf(PLANNER_DAY);
    expect(cards).toHaveLength(2);
    expect(cards[1]).toMatchObject({ window: null, routing: { pickupAddressId: 'pt_labo' } });
  });

  it('chaque commande s’ouvre, s’écrit et se chiffre avec SON acheminement', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const added = board.addCard(PLANNER_DAY);
    const key = await board.choose(added, { window: LATE, routing: DELIVERY }, new Date());

    board.add('PAI-001', key ?? '');
    // Le serveur relu rend la colonne ouverte, sur son acheminement.
    views.push(
      plannerView({
        days: [
          {
            day: PLANNER_DAY,
            columns: [
              plannedColumn(),
              plannedColumn({
                id: 'col_new',
                routing: { ...DELIVERY, window: LATE },
                lines: [{ sku: 'PAI-001', quantity: 1 }],
              }),
            ],
          },
        ],
      }),
    );
    await board.flushNow();
    await Promise.resolve();

    expect(key).toBe(cellKey(PLANNER_DAY, LATE));
    expect(opened[0]?.routing).toEqual({ ...DELIVERY, window: LATE });
    expect(written[0]?.payload.routing).toEqual({ ...DELIVERY, window: LATE });
    expect(quoted.find((q) => q.requestedWindow?.end === '12:00')?.fulfillment).toEqual({
      method: 'delivery',
      codePostal: '74000',
    });
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.routing?.method).toBe('pickup');
  });

  it('changer une commande enregistrée la réécrit tout de suite sur son nouveau mode et sa nouvelle heure', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);

    const key = await board.choose(
      cellKey(PLANNER_DAY, SLOT),
      { window: LATE, routing: DELIVERY },
      new Date(),
    );

    expect(key).toBe(cellKey(PLANNER_DAY, LATE));
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      id: 'col_1',
      payload: {
        version: 1,
        routing: { ...DELIVERY, window: LATE },
        lines: [{ sku: 'VIE-001', quantity: 10 }],
      },
    });
  });

  it('une commande déjà passée ne se change plus', async () => {
    const board = boardWith(
      plannerView({
        days: [{ day: PLANNER_DAY, columns: [plannedColumn({ status: 'placed' })] }],
      }),
    );
    await board.load(PLANNER_DAY);

    const key = await board.choose(
      cellKey(PLANNER_DAY, SLOT),
      { window: LATE, routing: DELIVERY },
      new Date(),
    );

    expect(key).toBeNull();
    expect(written).toEqual([]);
  });

  it('coller une commande ajoute ses lignes et additionne celles déjà là', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    board.addDay(PLANNER_NEXT_DAY);
    const source = cellKey(PLANNER_DAY, SLOT);
    const target = cellKey(PLANNER_NEXT_DAY, SLOT);
    board.add('VIE-001', target);
    board.add('PAI-001', target);

    board.copy(source);
    const outcome = board.paste(target, new Date());

    expect(outcome).toBe('pasted');
    expect(board.card(target)?.lines).toEqual([
      { sku: 'VIE-001', quantity: 16 },
      { sku: 'PAI-001', quantity: 1 },
    ]);
    expect(board.paste(source, new Date())).toBeNull();
  });

  it('collée sur une commande sans mode, elle en prend le mode et l’heure, sauf créneau déjà pris', async () => {
    const board = boardWith(plannerView());
    choice.set(null);
    await board.load(PLANNER_DAY);
    board.addDay(PLANNER_NEXT_DAY);
    board.copy(cellKey(PLANNER_DAY, SLOT));

    // Le lendemain n'a qu'une commande vide, sans mode : elle prend tout.
    const free = board.cardsOf(PLANNER_NEXT_DAY)[0]?.key ?? '';
    expect(board.paste(free, new Date())).toBe('pasted');
    const adopted = board.card(cellKey(PLANNER_NEXT_DAY, SLOT));
    expect(adopted?.routing?.pickupAddressId).toBe('pt_labo');
    expect(adopted?.lines).toEqual([{ sku: 'VIE-001', quantity: 10 }]);

    // Le même jour, le créneau est déjà pris : les lignes seules.
    const added = board.addCard(PLANNER_DAY);
    expect(board.paste(added, new Date())).toBe('linesOnly');
    expect(board.card(added)).toMatchObject({
      window: null,
      lines: [{ sku: 'VIE-001', quantity: 10 }],
    });
  });

  it('une commande déjà passée ne reçoit pas de collage', async () => {
    const board = boardWith(
      plannerView({
        days: [
          {
            day: PLANNER_DAY,
            columns: [
              plannedColumn(),
              plannedColumn({
                id: 'col_2',
                status: 'placed',
                routing: { ...DELIVERY, window: LATE },
              }),
            ],
          },
        ],
      }),
    );
    await board.load(PLANNER_DAY);
    board.copy(cellKey(PLANNER_DAY, SLOT));

    expect(board.paste(cellKey(PLANNER_DAY, LATE), new Date())).toBeNull();
    expect(board.card(cellKey(PLANNER_DAY, LATE))?.lines).toEqual([
      { sku: 'VIE-001', quantity: 10 },
    ]);
  });

  it('un ensemble de plusieurs commandes ne se colle pas sur une commande', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const added = board.addCard(PLANNER_DAY);
    board.setQuantity(added, 'PAI-001', 2);
    board.copySet([cellKey(PLANNER_DAY, SLOT), added]);

    expect(board.clipboard()?.items).toHaveLength(2);
    expect(board.paste(board.addCard(PLANNER_DAY), new Date())).toBeNull();
  });

  it('« Coller ici » crée de nouvelles commandes à l’écart gardé et les écrit', async () => {
    const board = boardWith(
      plannerView({
        days: [
          { day: PLANNER_DAY, columns: [plannedColumn()] },
          {
            day: PLANNER_NEXT_DAY,
            columns: [plannedColumn({ id: 'col_2', day: PLANNER_NEXT_DAY })],
          },
        ],
        shownDays: [PLANNER_DAY, PLANNER_NEXT_DAY],
      }),
    );
    await board.load(PLANNER_DAY);
    board.copySet([cellKey(PLANNER_DAY, SLOT), cellKey(PLANNER_NEXT_DAY, SLOT)]);

    // Le 10 tombe en fin de période : le 11 est hors de la période affichée.
    expect(board.pasteFrom('2031-03-10')).toEqual({ pasted: 1, skipped: 1, skippedLines: 0 });
    expect(board.days()).toContain('2031-03-10');
    expect(board.card(cellKey('2031-03-10', SLOT))?.lines).toEqual([
      { sku: 'VIE-001', quantity: 10 },
    ]);
    // Rien n'est écrasé : les commandes copiées restent.
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.columnId).toBe('col_1');
    expect(board.hasUnsavedWrites()).toBe(true);
    await board.flushNow();
    expect(opened).toHaveLength(1);
  });

  it('supprimer une commande enregistrée la retire au serveur, sans PUT qui la rouvrirait', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const key = cellKey(PLANNER_DAY, SLOT);
    board.setQuantity(key, 'VIE-001', 20);
    board.copy(key);
    views.push(plannerView({ days: [] }));

    expect(await board.remove(key)).toBeNull();
    await board.flushNow();

    expect(withdrawn).toEqual(['col_1']);
    expect(written).toEqual([]);
    expect(board.clipboard()).toBeNull();
    // Le jour garde sa carte vide d'office.
    expect(board.cardsOf(PLANNER_DAY)).toEqual([
      expect.objectContaining({ columnId: null, lines: [] }),
    ]);
  });

  it('supprimer une commande jamais écrite la retire sans appel', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    const added = board.addCard(PLANNER_DAY);

    expect(await board.remove(added)).toBeNull();

    expect(withdrawn).toEqual([]);
    expect(board.card(added)).toBeNull();
  });

  it('un refus de suppression rend sa phrase et relit la grille', async () => {
    const board = boardWith(plannerView());
    await board.load(PLANNER_DAY);
    withdrawFails = new HttpErrorResponse({
      status: 409,
      error: { message: 'Ce jour se commande.' },
    });

    expect(await board.remove(cellKey(PLANNER_DAY, SLOT))).toBe('Ce jour se commande.');
    expect(board.card(cellKey(PLANNER_DAY, SLOT))?.columnId).toBe('col_1');
  });

  it('le devis d’une case porte son jour et son créneau, et le code postal en livraison', () => {
    const cell = {
      ...draftCell('k', PLANNER_DAY, SLOT, null),
      lines: [{ sku: 'VIE-001', quantity: 6 }],
    };
    const payload = quotePayload(
      cell,
      {
        method: 'delivery',
        deliveryAddress: {
          label: '',
          ligne1: '1 rue des Halles',
          ligne2: '',
          codePostal: '75001',
          ville: 'Paris',
          pays: 'France',
        },
        pickupAddressId: null,
      },
      SLOT,
    );

    expect(payload).toEqual({
      lines: [{ sku: 'VIE-001', quantity: 6 }],
      fulfillment: { method: 'delivery', codePostal: '75001' },
      requestedDeliveryDate: PLANNER_DAY,
      requestedWindow: SLOT,
    });
  });
});
