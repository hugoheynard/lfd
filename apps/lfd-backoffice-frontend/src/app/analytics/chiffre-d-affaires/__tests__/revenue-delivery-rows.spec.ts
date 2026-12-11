import type { DeliveryFeeTotals } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { deliveryRowsOf } from '../revenue-delivery-rows';

const NOTHING: DeliveryFeeTotals = {
  orders: 0,
  revenueHtCents: 0,
  feesHtCents: 0,
  offeredOrders: 0,
  offeredClients: 0,
  offeredCompanies: 0,
  waivedHtCents: 0,
  waivedByThresholdHtCents: 0,
  waivedByPromotionHtCents: 0,
};

describe('deliveryRowsOf', () => {
  const rows = new Map(
    deliveryRowsOf({
      current: {
        orders: 53,
        revenueHtCents: 1_000_000,
        feesHtCents: 59_000,
        offeredOrders: 12,
        offeredClients: 8,
        offeredCompanies: 1,
        waivedHtCents: 24_000,
        waivedByThresholdHtCents: 18_000,
        waivedByPromotionHtCents: 6_000,
      },
      previous: NOTHING,
    }).map((row) => [row.key, row]),
  );

  it('rapporte les frais au CA livré, et compte les clients exemptés', () => {
    expect(rows.get('share')?.current.replace(/\s/gu, ' ')).toBe('5,9 %');
    expect(rows.get('offered')?.current).toBe('12 sur 53');
    expect(rows.get('clients')?.current).toBe('8, dont 1 société');
  });

  it("ne répartit le manque à gagner que s'il y en a un", () => {
    expect([...rows.keys()]).toContain('threshold');
    const keys = deliveryRowsOf({ current: NOTHING, previous: NOTHING }).map((row) => row.key);
    expect(keys).not.toContain('threshold');
    expect(keys).toContain('waived');
  });

  it('ne divise pas par une période sans livraison', () => {
    expect(rows.get('share')?.previous).toBe('—');
    expect(rows.get('clients')?.previous).toBe('0');
    expect(rows.get('waived')?.delta).toBe('Rien à comparer');
  });
});
