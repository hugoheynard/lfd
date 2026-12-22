import type {
  FolieEventPriceStepView,
  FolieEventRevenueSimulationView,
} from '@lfd/backoffice-contracts';

/** Les données de test des réglages de vente : l'échelle d'un tarif et la recette simulée. */

export function rankStep(
  id: string,
  fromRank: number,
  priceCents: number,
): FolieEventPriceStepView {
  return { id, fromRank, fromAt: null, priceCents, byHand: false };
}

export function dateStep(id: string, priceCents: number, byHand = false): FolieEventPriceStepView {
  return { id, fromRank: null, fromAt: { day: '2030-01-10', time: '22:00' }, priceCents, byHand };
}

export function simulation(
  change: Partial<FolieEventRevenueSimulationView> = {},
): FolieEventRevenueSimulationView {
  return {
    at: '2030-01-02T10:00:00.000Z',
    revenueCents: 350_000,
    ticketTypes: [
      {
        id: 'tt_1',
        name: 'Entrée',
        seats: 200,
        vatRatePercent: 5.5,
        revenueCents: 350_000,
        slices: [
          { count: 100, priceCents: 1500, rule: 'base' },
          { count: 100, priceCents: 2000, rule: 'step:s_1' },
        ],
      },
    ],
    ...change,
  };
}
