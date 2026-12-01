import type { AdminOrderRow, OrderStatus, PaymentStatus } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  groupByYear,
  monthOnly,
  periodDueDate,
  splitForBilling,
  uninvoicedClosed,
  yearOf,
} from '../facturation/billing-periods';

const NOW = new Date('2026-08-15T10:00:00');

function order(
  placedAt: string,
  totalCents: number,
  paymentStatus: PaymentStatus,
  status: OrderStatus = 'fulfilled',
): AdminOrderRow {
  return {
    id: `ord_${placedAt}_${totalCents}`,
    orderNumber: `C-${totalCents}`,
    placedAt,
    status,
    paymentStatus,
    settlement: paymentStatus === 'not_required' ? 'account' : 'paid',
    offPlan: false,
    supply: 'planned',
    shortfallReportedAt: null,
    fulfillmentMethod: 'pickup',
    subtotalCents: totalCents,
    vatCents: 0,
    totalCents,
    customerLabel: 'Café des Halles',
    companyDisplayName: 'Café des Halles',
    companyId: 'cmp_1',
    fulfillmentDay: null,
    clientele: 'pro',
    siteId: null,
    pickupLabel: null,
    fulfillmentWindow: null,
    origin: 'self_service',
    entryOrigin: null,
  };
}

describe('le partage facturation d’un compte', () => {
  it('range au compte ce qui est en not_required, et à la commande tout le reste', () => {
    // `not_required` EST la marque du terme différé : c'est ce statut, et lui
    // seul, qui distingue les deux colonnes.
    const split = splitForBilling(
      [
        order('2026-08-03T09:00:00Z', 5000, 'not_required'),
        order('2026-08-04T09:00:00Z', 2000, 'paid'),
        order('2026-08-05T09:00:00Z', 1000, 'pending'),
      ],
      NOW,
    );

    expect(split.periods).toHaveLength(1);
    expect(split.periods[0]?.totalCents).toBe(5000);
    expect(split.perOrder.map((row) => row.totalCents)).toEqual([1000, 2000]);
  });

  it('marque la période du mois courant comme ouverte, et elle seule', () => {
    const split = splitForBilling(
      [
        order('2026-08-03T09:00:00Z', 5000, 'not_required'),
        order('2026-07-03T09:00:00Z', 3000, 'not_required'),
      ],
      NOW,
    );

    expect(split.periods.map((period) => period.open)).toEqual([true, false]);
    expect(split.openTotalCents).toBe(5000);
    expect(split.closedTotalCents).toBe(3000);
  });

  it('exclut les commandes annulées des deux colonnes', () => {
    // Les laisser gonflerait un total que le commercial annoncerait au téléphone.
    const split = splitForBilling(
      [
        order('2026-08-03T09:00:00Z', 5000, 'not_required', 'cancelled'),
        order('2026-08-04T09:00:00Z', 2000, 'paid', 'cancelled'),
      ],
      NOW,
    );

    expect(split.periods).toEqual([]);
    expect(split.perOrder).toEqual([]);
  });

  it('range les périodes de la plus récente à la plus ancienne', () => {
    const split = splitForBilling(
      [
        order('2026-06-03T09:00:00Z', 100, 'not_required'),
        order('2026-08-03T09:00:00Z', 200, 'not_required'),
        order('2026-07-03T09:00:00Z', 300, 'not_required'),
      ],
      NOW,
    );

    expect(split.periods.map((period) => period.key)).toEqual(['2026-08', '2026-07', '2026-06']);
  });

  it('n’invente pas les mois sans commande', () => {
    // Contrairement à la courbe des stats, où un trou est l'information : sur un
    // relevé, un mois vide n'est pas un fait, c'est un mois sans rien à facturer.
    const split = splitForBilling([order('2026-06-03T09:00:00Z', 100, 'not_required')], NOW);

    expect(split.periods.map((period) => period.key)).toEqual(['2026-06']);
  });

  it('échoit au 1er du mois suivant', () => {
    expect(periodDueDate('2026-08')).toBe('2026-09-01');
    expect(periodDueDate('2026-12')).toBe('2027-01-01');
  });
});

describe('le regroupement par année', () => {
  it('coupe à chaque changement d’année, en préservant l’ordre reçu', () => {
    const split = splitForBilling(
      [
        order('2026-01-03T09:00:00Z', 100, 'not_required'),
        order('2025-12-03T09:00:00Z', 200, 'not_required'),
        order('2026-08-03T09:00:00Z', 300, 'not_required'),
      ],
      NOW,
    );

    const years = groupByYear(split.periods, (period) => yearOf(period.key));

    expect(years.map((group) => group.year)).toEqual(['2026', '2025']);
    expect(years[0]?.items.map((period) => period.key)).toEqual(['2026-08', '2026-01']);
  });

  it('ne crée pas deux groupes pour une même année contiguë', () => {
    const split = splitForBilling(
      [
        order('2026-08-03T09:00:00Z', 100, 'not_required'),
        order('2026-07-03T09:00:00Z', 200, 'not_required'),
      ],
      NOW,
    );

    expect(groupByYear(split.periods, (period) => yearOf(period.key))).toHaveLength(1);
  });

  it('rend le mois seul pour le rail de gauche', () => {
    expect(monthOnly('2026-08')).toBe('août');
  });
});

/**
 * Régression : la tuile disait « 1 mois clos, non facturé » pour tout un mois
 * dont la facture était émise — elle ne regardait que le calendrier.
 */
describe('ce qu’aucune facture ne porte dans les mois clos', () => {
  const invoiced = order('2026-07-28T09:00:00', 4_096, 'not_required');
  const awaitingDelivery = order('2026-07-31T09:00:00', 3_792, 'not_required', 'confirmed');
  const thisMonth = order('2026-08-02T09:00:00', 1_000, 'not_required');
  const byCard = order('2026-07-10T09:00:00', 2_000, 'paid');

  it('ne compte que les commandes au compte des mois clos qu’aucune facture ne cite', () => {
    const split = splitForBilling([invoiced, awaitingDelivery, thisMonth, byCard], NOW);

    expect(uninvoicedClosed(split, new Set([invoiced.id]))).toEqual({
      count: 1,
      totalCents: 3_792,
    });
  });

  it('dit zéro quand tout est facturé', () => {
    const split = splitForBilling([invoiced], NOW);

    expect(uninvoicedClosed(split, new Set([invoiced.id]))).toEqual({ count: 0, totalCents: 0 });
  });
});
