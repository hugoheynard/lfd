import type { DeliveryAddressView, OrderView, PickupAddressView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { NEW_ADDRESS } from '../../nouvelle-commande/draft.store';
import {
  bookAddressIdOf,
  revisedQuantityOf,
  revisionCartOf,
  revisionFloorOf,
  revisionContentOf,
  revisionDraftOf,
  revisionOptionGroupsOf,
} from '../revision-draft';

const POINT = {
  id: 'pk_labo',
  ligne1: '3 rue du Four',
  codePostal: '73000',
} as const;

const BOOK = { id: 'adr_1', ligne1: '1 place Haute', codePostal: '73150' } as const;

const ADDRESS = {
  label: '',
  ligne1: '1 place Haute',
  ligne2: '',
  codePostal: '73150',
  ville: 'Val',
  pays: 'France',
};

const FULFILLMENT: OrderView['fulfillment'] = {
  window: { value: { start: '08:00', end: '09:00' }, source: 'override' },
  contact: { value: null, source: 'default' },
  signatureRequired: { value: true, source: 'override' },
};

// Le point se retrouve par son id ; l'adresse livrée, par sa rue.
const pickups = (): readonly Pick<PickupAddressView, 'id' | 'ligne1' | 'codePostal'>[] => [
  { ...POINT, id: 'pk_meme_rue' },
  POINT,
];
const book = (): readonly Pick<DeliveryAddressView, 'id' | 'ligne1' | 'codePostal'>[] => [BOOK];

describe('la commande passée, remise dans la forme de la saisie', () => {
  it('écarte la ligne offerte, même du même article qu’une ligne payée', () => {
    const paid = {
      sku: 'CID',
      productName: 'Cidre doux',
      unitPriceMillicents: 667_000,
      quantity: 2,
      saleUnit: 'piece' as const,
    };
    const offered = { ...paid, unitPriceMillicents: 0, quantity: 3, gift: true as const };
    expect(revisionCartOf({ lines: [paid, offered] })).toEqual([
      { sku: 'CID', name: 'Cidre doux', unitPriceMillicents: 667_000, quantity: 2 },
    ]);
    expect(revisionCartOf({ lines: [offered] })).toEqual([]);
  });

  it('garde les lignes à leur prix figé', () => {
    const lines = revisionCartOf({
      lines: [
        {
          sku: 'BAG',
          productName: 'Baguette',
          unitPriceMillicents: 95_000,
          quantity: 12,
          saleUnit: 'piece',
        },
      ],
    });
    expect(lines).toEqual([
      { sku: 'BAG', name: 'Baguette', unitPriceMillicents: 95_000, quantity: 12 },
    ]);
  });

  /** P5 (`vente-au-poids.md`) : sans l'unité, le serveur refusait la ligne comme discordante. */
  it('garde l’unité figée d’une ligne au poids, avec le pas et le minimum du catalogue', () => {
    const lines = revisionCartOf(
      {
        lines: [
          {
            sku: 'SAU',
            productName: 'Gravlax',
            unitPriceMillicents: 4_200_000,
            quantity: 1_250,
            saleUnit: 'weight',
          },
        ],
      },
      [
        {
          sku: 'SAU',
          name: 'Gravlax',
          unitPriceMillicents: 4_200_000,
          vatRate: 5.5,
          family: null,
          category: null,
          saleUnit: 'weight',
          weightStepGrams: 50,
          weightMinGrams: 200,
        },
      ],
    );
    expect(lines).toEqual([
      {
        sku: 'SAU',
        name: 'Gravlax',
        unitPriceMillicents: 4_200_000,
        quantity: 1_250,
        saleUnit: 'weight',
        step: 50,
        minimum: 200,
      },
    ]);
  });

  it('reprend le point de retrait que la commande porte, jamais un voisin à la même adresse', () => {
    const draft = revisionDraftOf(
      {
        fulfillmentMethod: 'pickup',
        pickupAddressId: 'pk_labo',
        deliveryAddress: null,
        fulfillment: FULFILLMENT,
        requestedDeliveryDate: '2026-11-02',
        note: 'Sans sel',
      },
      pickups(),
      [],
    );
    expect(draft).toMatchObject({
      method: 'pickup',
      pickupId: 'pk_labo',
      window: { start: '08:00', end: '09:00' },
      requestedDate: '2026-11-02',
      note: 'Sans sel',
    });
  });

  it("laisse le choix vide quand le point n'est plus offert, plutôt que d'en deviner un", () => {
    const draft = revisionDraftOf(
      {
        fulfillmentMethod: 'pickup',
        pickupAddressId: 'pk_ferme',
        deliveryAddress: null,
        fulfillment: FULFILLMENT,
        requestedDeliveryDate: null,
        note: '',
      },
      pickups(),
      [],
    );
    expect(draft.pickupId).toBe('');
    expect(draft.requestedDate).toBe('');
  });

  it('rouvre une adresse livrée sur le carnet, ou sur la saisie garnie', () => {
    const base = {
      fulfillmentMethod: 'delivery' as const,
      pickupAddressId: null,
      fulfillment: FULFILLMENT,
      requestedDeliveryDate: '2026-11-02',
      note: '',
    };
    expect(revisionDraftOf({ ...base, deliveryAddress: ADDRESS }, [], book()).addressId).toBe(
      'adr_1',
    );
    const dictated = revisionDraftOf(
      { ...base, deliveryAddress: { ...ADDRESS, ligne1: '9 chemin Bas' } },
      [],
      book(),
    );
    expect(dictated.addressId).toBe(NEW_ADDRESS);
    expect(dictated.address.ligne1).toBe('9 chemin Bas');
  });
});

describe('la commande voulue, telle que le serveur la reçoit', () => {
  const pickup = {
    method: 'pickup' as const,
    pickupAddressId: 'pk_labo',
    deliveryAddress: null,
    saveToBook: false,
    window: { start: '08:00', end: '09:00' },
    issue: null,
  };

  it('renvoie les choix faits (override) et omet les défauts', () => {
    const content = revisionContentOf(
      { fulfillment: FULFILLMENT, lines: [] },
      {
        fulfillment: pickup,
        bookAddressId: 'adr_1',
        requestedDeliveryDate: '2026-11-03',
        note: 'n',
      },
      [{ sku: 'BAG', name: 'Baguette', unitPriceMillicents: 1, quantity: 3 }],
    );
    expect(content).toEqual({
      fulfillmentMethod: 'pickup',
      deliveryAddress: null,
      deliveryAddressId: null,
      pickupAddressId: 'pk_labo',
      requestedDeliveryDate: '2026-11-03',
      requestedWindow: { start: '08:00', end: '09:00' },
      signatureRequired: true,
      note: 'n',
      lines: [{ sku: 'BAG', quantity: 3 }],
    });
    expect('deliveryContact' in content).toBe(false);
  });

  it('omet la tranche quand aucune n’est convenue, jamais `null`', () => {
    const content = revisionContentOf(
      { fulfillment: FULFILLMENT, lines: [] },
      {
        fulfillment: { ...pickup, method: 'delivery', deliveryAddress: ADDRESS, window: null },
        bookAddressId: 'adr_1',
        requestedDeliveryDate: '2026-11-03',
        note: '',
      },
      [],
    );
    expect('requestedWindow' in content).toBe(false);
    expect(content.pickupAddressId).toBeNull();
    expect(content.deliveryAddressId).toBe('adr_1');
  });

  it("résout l'entrée du carnet comme le sélecteur", () => {
    expect(bookAddressIdOf('', book())).toBe('adr_1');
    expect(bookAddressIdOf('', [])).toBeNull();
    expect(bookAddressIdOf(NEW_ADDRESS, book())).toBeNull();
  });
});

/** Hugo, 2026-10-29 : une ligne gardée ne se CHANGE pas sous le minimum du jour. */
describe('le minimum d’une ligne en révision', () => {
  /** Hugo, 2026-11-23 : l'équipe n'est pas tenue au minimum d'achat d'une pièce. */
  it('🔴 ne porte PAS le minimum de pièces du catalogue sur une ligne gardée', () => {
    const [line] = revisionCartOf(
      {
        lines: [
          {
            sku: 'VIE-001',
            productName: 'Croissant',
            unitPriceMillicents: 120_000,
            quantity: 8,
            saleUnit: 'piece',
          },
        ],
      },
      [
        {
          sku: 'VIE-001',
          name: 'Croissant',
          unitPriceMillicents: 120_000,
          vatRate: 5.5,
          family: null,
          category: null,
          minQuantity: 6,
        },
      ],
    );
    expect(line?.minimum).toBeUndefined();
  });

  it('au-dessus du minimum : le « − » s’arrête au minimum', () => {
    const line = { quantity: 6, minimum: 6 };
    expect(revisionFloorOf(line, 8)).toBe(6);
    expect(revisedQuantityOf({ quantity: 8, minimum: 6 }, 8, 7)).toBe(7);
    expect(revisedQuantityOf(line, 8, 5)).toBe(6);
    expect(revisedQuantityOf(line, 8, 0)).toBe(0);
  });

  it('déjà sous le minimum : gardée telle quelle, aucune baisse, une hausse va au minimum', () => {
    const line = { quantity: 3, minimum: 6 };
    expect(revisionFloorOf(line, 3)).toBe(3);
    expect(revisedQuantityOf(line, 3, 3)).toBe(3);
    expect(revisedQuantityOf(line, 3, 2)).toBe(3);
    expect(revisedQuantityOf(line, 3, 4)).toBe(6);
    expect(revisedQuantityOf(line, 3, 9)).toBe(9);
  });

  /** Régression : montée au minimum par erreur, une ligne d'origine sous le minimum ne pouvait plus revenir. */
  it('montée au minimum, la ligne peut revenir à sa quantité d’origine, pas plus bas', () => {
    const raised = { quantity: 6, minimum: 6 };
    expect(revisionFloorOf(raised, 3)).toBe(3);
    expect(revisedQuantityOf(raised, 3, 5)).toBe(3);
    expect(revisedQuantityOf(raised, 3, 3)).toBe(3);
    expect(revisedQuantityOf({ quantity: 3, minimum: 6 }, 3, 2)).toBe(3);
  });

  it('une ligne ajoutée en révision part du minimum, sans repère d’origine', () => {
    expect(revisionFloorOf({ minimum: 6 }, null)).toBe(6);
    expect(revisedQuantityOf({ quantity: 6, minimum: 6 }, null, 5)).toBe(6);
  });

  it('sans minimum, rien ne change', () => {
    expect(revisionFloorOf({}, 3)).toBe(1);
    expect(revisedQuantityOf({ quantity: 3 }, 3, 1)).toBe(1);
  });
});

describe('les options d’une commande qu’on modifie', () => {
  const SLICED = {
    group: 'g_cut',
    groupName: 'Tranchage',
    choice: 'sliced',
    choiceLabel: 'tranché',
    quantity: 2,
  };

  it('un choix que le catalogue ne propose plus reste visible sous son libellé figé', () => {
    const lines = [{ sku: 'PAIN', optionChoices: [SLICED] }];
    const kept = { key: 'sliced', label: 'tranché' };
    expect(revisionOptionGroupsOf(new Map(), { lines }).get('PAIN')).toEqual([
      { id: 'g_cut', name: 'Tranchage', choices: [kept] },
    ]);
    const thin = { key: 'thin', label: 'fin' };
    const offered = new Map([['PAIN', [{ id: 'g_cut', name: 'Tranchage', choices: [thin] }]]]);
    expect(revisionOptionGroupsOf(offered, { lines }).get('PAIN')).toEqual([
      { id: 'g_cut', name: 'Tranchage', choices: [thin, kept] },
    ]);
  });

  it('un choix encore proposé ne se double pas', () => {
    const groups = [
      { id: 'g_cut', name: 'Tranchage', choices: [{ key: 'sliced', label: 'tranché' }] },
    ];
    const lines = [{ sku: 'PAIN', optionChoices: [SLICED] }];
    expect(revisionOptionGroupsOf(new Map([['PAIN', groups]]), { lines }).get('PAIN')).toEqual(
      groups,
    );
  });
});
