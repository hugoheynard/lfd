import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { COUNT_VALUE } from '../__tests__/approval-fixture';
import { type ApprovalRole, countSheet } from '../data/approval-sheet';
import { ApprovalDecisionCard } from './approval-decision-card';

async function render(role: ApprovalRole) {
  const fixture = TestBed.createComponent(ApprovalDecisionCard);
  fixture.componentRef.setInput('sheet', countSheet(COUNT_VALUE));
  fixture.componentRef.setInput('role', role);
  const refused: string[] = [];
  fixture.componentInstance.refused.subscribe((reason) => refused.push(reason));
  await fixture.whenStable();
  return {
    card: fixture.componentInstance,
    root: fixture.nativeElement as HTMLElement,
    refused,
  };
}

describe('ApprovalDecisionCard', () => {
  it('qui a compté ne peut pas approuver : c’est dit, sans bouton ; renvoyer reste ouvert', async () => {
    const { root } = await render('involved');
    expect(root.querySelector('[data-approve]')).toBeNull();
    expect(root.querySelector('[data-own]')?.textContent).toContain('une autre personne');
    expect(root.querySelector('[data-refuse]')).not.toBeNull();
  });

  it('sans savoir qui a compté, prévient à côté du bouton', async () => {
    const { root } = await render('unknown');
    expect(root.querySelector('[data-unknown]')).not.toBeNull();
    expect(root.querySelector('[data-approve]')).not.toBeNull();
  });

  it('renvoyer demande un motif', async () => {
    const { card, refused } = await render('other');
    card.reason.set('   ');
    card.refuse();
    card.reason.set('a'.repeat(501));
    card.refuse();
    expect(refused).toEqual([]);
    card.reason.set(' Recomptez A-03. ');
    card.refuse();
    expect(refused).toEqual(['Recomptez A-03.']);
  });
});
