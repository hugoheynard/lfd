import { TestBed } from '@angular/core/testing';
import type { FlowRateDetailView } from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { FlowRateDetail } from './flow-rate-detail';

/**
 * Le détail nomme les gestes et les motifs en français, garde la valeur brute
 * de ce qu'il ne connaît pas, et ne dit jamais « 0 % » d'une catégorie sans
 * commande servie.
 */
const NO_COUNTS = { served: 0, adjusted: 0, suffering: 0, passed: 0, rate: null } as const;

const DETAIL: FlowRateDetailView = {
  byGesture: [
    { gesture: 'stop_brought_back', gestures: 3, orders: 3 },
    { gesture: 'handover_recorded', gestures: 2, orders: 1 },
    { gesture: 'stop_teleported', gestures: 1, orders: 1 },
  ],
  byReason: [
    { reasonCode: 'driver_offline', gestures: 4, orders: 3 },
    { reasonCode: 'cosmic_ray', gestures: 2, orders: 2 },
  ],
  byFulfillment: [
    { fulfillment: 'pickup', served: 50, adjusted: 1, suffering: 1, passed: 48, rate: 96 },
    { fulfillment: 'delivery', ...NO_COUNTS },
  ],
  bySettlement: [
    { settlement: 'account', served: 50, adjusted: 1, suffering: 1, passed: 48, rate: 96 },
    { settlement: 'card', ...NO_COUNTS },
    { settlement: 'shop_till', ...NO_COUNTS },
  ],
};

async function render(detail: FlowRateDetailView): Promise<HTMLElement> {
  TestBed.configureTestingModule({ imports: [FlowRateDetail] });
  const fixture = TestBed.createComponent(FlowRateDetail);
  fixture.componentRef.setInput('detail', detail);
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const block = (page: HTMLElement, name: string): string =>
  page.querySelector(`[data-flow-rate-by-${name}]`)?.textContent ?? '';

describe('FlowRateDetail', () => {
  it('nomme les gestes en français, et un geste inconnu par sa valeur brute', async () => {
    const page = await render(DETAIL);

    expect(block(page, 'gesture')).toContain('Arrêt : rapportée au dépôt');
    expect(block(page, 'gesture')).toContain('Retrait enregistré après coup');
    expect(block(page, 'gesture')).toContain('stop_teleported');
  });

  it('nomme les motifs par les libellés du contrat, et un motif inconnu par sa valeur', async () => {
    const page = await render(DETAIL);

    expect(block(page, 'reason')).toContain('Livreur sans réseau');
    expect(block(page, 'reason')).toContain('cosmic_ray');
  });

  it('dit servies, passées et taux par mode et par règlement, sans « 0 % » à vide', async () => {
    const page = await render(DETAIL);

    expect(block(page, 'fulfillment')).toContain('Retrait au comptoir');
    expect(block(page, 'fulfillment')).toContain('96 %');
    expect(block(page, 'fulfillment')).toContain('Livraison en tournée');
    expect(block(page, 'settlement')).toContain('En boutique');
    expect(page.textContent).not.toContain('0 %');
  });

  it('une période sans rattrapage le dit dans ses tables de gestes', async () => {
    const page = await render({ ...DETAIL, byGesture: [], byReason: [] });

    expect(block(page, 'gesture')).toContain('Aucun rattrapage sur la période');
    expect(block(page, 'reason')).toContain('Aucun rattrapage sur la période');
  });
});
