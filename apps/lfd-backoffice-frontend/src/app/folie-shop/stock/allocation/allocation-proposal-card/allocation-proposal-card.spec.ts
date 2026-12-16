import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { AT_WAREHOUSE } from '../../__tests__/stock-fixture';
import { AllocationProposalCard } from './allocation-proposal-card';

const { sku } = AT_WAREHOUSE;

async function render(quantity: number) {
  const fixture = TestBed.createComponent(AllocationProposalCard);
  fixture.componentRef.setInput('proposal', [
    { sku, quantity, available: 11, bins: [{ binId: 'bin_a', binCode: 'A-03-2', quantity: 11 }] },
  ]);
  fixture.componentRef.setInput('source', [AT_WAREHOUSE]);
  fixture.componentRef.setInput('direction', 'allocate');
  await fixture.whenStable();
  const card = fixture.componentInstance;
  const sent: unknown[] = [];
  card.confirmed.subscribe((lines) => sent.push(lines));
  return { fixture, card, root: fixture.nativeElement as HTMLElement, sent };
}

describe('AllocationProposalCard', () => {
  it('rend la proposition corrigée, sans les adresses à zéro', async () => {
    const { fixture, card, root, sent } = await render(11);
    card.take({ key: `bin_a/${sku}` }, 0);
    card.take({ key: `bin_g/${sku}` }, 2);
    await fixture.whenStable();
    expect(root.querySelector('[data-confirm]')?.textContent).toContain('Donner 2 pièces au web');
    expect(root.querySelector('[data-notes]')?.textContent).toContain('2 pièces au lieu de 11');
    card.confirm();
    expect(sent).toEqual([[{ binId: 'bin_g', sku, quantity: 2 }]]);
  });

  it('au-delà du disponible, rien ne part, et la carte dit pourquoi', async () => {
    const { fixture, card, root, sent } = await render(11);
    card.take({ key: `bin_g/${sku}` }, 3);
    await fixture.whenStable();
    expect(root.querySelector('[data-notes]')?.textContent).toContain('11 disponibles');
    card.confirm();
    expect(sent).toEqual([]);
  });

  it('une quantité vide ne part pas', async () => {
    const { card } = await render(11);
    card.take({ key: `bin_g/${sku}` }, null);
    expect(card.canConfirm()).toBe(false);
  });
});
