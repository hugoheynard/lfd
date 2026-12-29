import type { BillableArticlePricesView } from '@lfd/backoffice-contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BillableBuyer } from './billable-articles.service';
import { askedLinesOf, BillablePrices, PRICES_DELAY_MS, withPrices } from './billable-prices';
import { blankLine, type DraftEntry, type DraftLine } from './manual-invoice-draft';

const BUYER: BillableBuyer = { kind: 'company', companyId: 'c1' };

function line(over: Partial<DraftLine> = {}): DraftEntry {
  return {
    kind: 'line',
    line: {
      ...blankLine('l1'),
      label: 'Croissant',
      quantity: '100',
      catalogue: { reference: 'VIE-001-1', priceOrigin: 'buyer' },
      ...over,
    },
  };
}

const PRICED: BillableArticlePricesView = {
  prices: [
    {
      status: 'priced',
      source: 'folie_coffee',
      reference: 'VIE-001-1',
      label: 'Croissant',
      unitCode: 'H87',
      vatRatePercent: 5.5,
      unitPriceMillicents: 108_000,
      listPriceMillicents: 120_000,
    },
  ],
};

const lineOf = (entries: readonly DraftEntry[]): DraftLine | null =>
  entries[0]?.kind === 'line' ? entries[0].line : null;

describe('les prix de l’acheteur', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('pose le prix, le taux et l’unité ; un prix tapé ne bouge pas', () => {
    expect(lineOf(withPrices([line()], PRICED))).toMatchObject({ unitPrice: '1,08', vatRate: 5.5 });
    const typed = line({
      unitPrice: '1',
      catalogue: { reference: 'VIE-001-1', priceOrigin: 'manual' },
    });
    expect(withPrices([typed], PRICED)).toEqual([typed]);
    expect(askedLinesOf([typed])).toEqual([]);
  });

  it('rend la main avec la raison quand l’article ne se tarife pas', () => {
    const answer: BillableArticlePricesView = {
      prices: [{ status: 'unpriced', reference: 'VIE-001-1', reason: 'Pas proposé.' }],
    };
    expect(lineOf(withPrices([line({ unitPrice: '1,2' })], answer))).toMatchObject({
      unitPrice: '1,2',
      priceNote: 'Pas proposé.',
      catalogue: { priceOrigin: 'manual' },
    });
  });

  it('ne redemande que si l’acheteur, l’article ou la quantité change', async () => {
    const read = vi.fn(() => Promise.resolve(PRICED));
    const apply = vi.fn();
    const prices = new BillablePrices(read, apply);

    prices.schedule(BUYER, [line()]);
    expect(prices.pending()).toBe(true);
    await vi.advanceTimersByTimeAsync(PRICES_DELAY_MS);
    expect(prices.pending()).toBe(false);
    prices.schedule(BUYER, [line({ label: 'Autre intitulé', unitPrice: '1,08' })]);
    await vi.advanceTimersByTimeAsync(PRICES_DELAY_MS);
    expect(read).toHaveBeenCalledTimes(1);

    prices.schedule(BUYER, [line({ quantity: '50' })]);
    await vi.advanceTimersByTimeAsync(PRICES_DELAY_MS);
    expect(read).toHaveBeenCalledTimes(2);
    expect(apply).toHaveBeenCalledTimes(2);
  });

  it('garde les prix d’un brouillon rouvert', async () => {
    const read = vi.fn(() => Promise.resolve(PRICED));
    const prices = new BillablePrices(read, vi.fn());
    prices.adopt(BUYER, [line({ unitPrice: '1' })]);
    prices.schedule(BUYER, [line({ unitPrice: '1' })]);
    await vi.advanceTimersByTimeAsync(PRICES_DELAY_MS);
    expect(read).not.toHaveBeenCalled();
  });
});
