import type { InHouseOrderView, InHousePointageView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { inHouseMonthCsv, inHouseMonthFileName } from '../in-house-csv';

const order = (over: Partial<InHouseOrderView> = {}): InHouseOrderView => ({
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0101',
  companyId: 'co_resto',
  servedOn: '2026-11-12',
  receivedOn: '2026-11-13',
  settledOn: null,
  totalCents: 0,
  gaps: [],
  heldForPointage: false,
  pointage: null,
  draftGestures: [],
  offeredValueCents: 3_600,
  offeredVatCents: 188,
  offeredVatByRate: [{ rate: 5.5, vatCents: 188 }],
  ...over,
});

const VIEW: InHousePointageView = {
  month: '2026-11',
  restaurants: [
    {
      companyId: 'co_resto',
      legalName: 'Bistrot SAS',
      tradeName: 'Le Bistrot',
      toPoint: 0,
      orders: [
        order(),
        order({
          orderId: 'ord_2',
          orderNumber: 'CMD-2026-0102',
          receivedOn: null,
          site: { tradeName: null, legalName: 'Bistrot; Gare' },
          offeredValueCents: 2_400,
          offeredVatCents: 300,
          offeredVatByRate: [
            { rate: 5.5, vatCents: 100 },
            { rate: 20, vatCents: 200 },
          ],
        }),
        order({
          orderId: 'ord_3',
          orderNumber: 'CMD-2026-0103',
          offeredValueCents: null,
          offeredVatCents: null,
          offeredVatByRate: [],
        }),
      ],
      monthValue: {
        htCents: 5_512,
        vatByRate: [
          { rate: 5.5, vatCents: 288 },
          { rate: 20, vatCents: 200 },
        ],
        ttcCents: 6_000,
      },
    },
  ],
};

function linesOf(csv: string): string[] {
  return csv.slice(1).trimEnd().split('\r\n');
}

describe('inHouseMonthCsv', () => {
  it('commence par le BOM UTF-8 et une colonne par taux du mois', () => {
    const csv = inHouseMonthCsv(VIEW);
    expect(csv.startsWith('﻿')).toBe(true);
    expect(linesOf(csv)[0]).toBe(
      'Restaurant;Commande;Servie le;Remise le;Site;HT;TVA 5,5 %;TVA 20 %;TTC',
    );
  });

  it('une ligne par commande, HT = TTC − TVA, un taux absent à zéro', () => {
    const [, first, second] = linesOf(inHouseMonthCsv(VIEW));
    expect(first).toBe('Le Bistrot;CMD-2026-0101;12/11/2026;13/11/2026;;34,12;1,88;0,00;36,00');
    expect(second).toBe(
      'Le Bistrot;CMD-2026-0102;12/11/2026;;"Bistrot; Gare";21,00;1,00;2,00;24,00',
    );
  });

  it('une valeur non gardée laisse ses montants vides, sans rien inventer', () => {
    expect(linesOf(inHouseMonthCsv(VIEW))[3]).toBe(
      'Le Bistrot;CMD-2026-0103;12/11/2026;13/11/2026;;;;;',
    );
  });

  it('termine le restaurant par son total du mois, tel que le serveur le rend', () => {
    expect(linesOf(inHouseMonthCsv(VIEW))[4]).toBe(
      'Le Bistrot;Total du mois;;;;55,12;2,88;2,00;60,00',
    );
  });

  it('un mois vide ne rend que l’en-tête', () => {
    expect(linesOf(inHouseMonthCsv({ month: '2026-11', restaurants: [] }))).toEqual([
      'Restaurant;Commande;Servie le;Remise le;Site;HT;TTC',
    ]);
  });

  it('nomme le fichier par le mois', () => {
    expect(inHouseMonthFileName('2026-11')).toBe('restaurants-2026-11.csv');
  });
});
