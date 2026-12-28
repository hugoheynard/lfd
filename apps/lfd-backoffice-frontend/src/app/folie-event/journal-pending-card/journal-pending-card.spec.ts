import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FolieEventLedgerEntityView } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { ledgerEntity, readyPiece } from '../__tests__/fixtures';
import { JournalPendingCard } from './journal-pending-card';

async function render(entity: FolieEventLedgerEntityView, canWrite = true) {
  const fixture = TestBed.createComponent(JournalPendingCard);
  fixture.componentRef.setInput('entity', entity);
  fixture.componentRef.setInput('canWrite', canWrite);
  fixture.componentRef.setInput('enabled', canWrite);
  const generate = vi.fn();
  fixture.componentInstance.generate.subscribe(generate);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, root, generate };
}

const HELD = {
  ...readyPiece('9'),
  reasons: ['Réglez le compte de TVA à 5,5 % dans les réglages du journal de Société le_1.'],
};

describe('JournalPendingCard', () => {
  it('liste les pièces prêtes, leur compte, et l’avoir en négatif', async () => {
    const { root } = await render(
      ledgerEntity('le_1', {
        ready: [readyPiece('1'), readyPiece('2', { kind: 'credit_note', account: 'CLUB' })],
      }),
    );
    const table = root.querySelector('[data-ready]')?.textContent?.replace(/\s/gu, ' ');
    expect(root.textContent).toContain('2 pièces prêtes.');
    expect(table).toContain('CLUB');
    expect(table).toContain('Avoir');
    expect(table).toContain('-12,50 €');
  });

  it('ne génère qu’une fois confirmé, le nombre de pièces et la société sous les yeux', async () => {
    const { fixture, root, generate } = await render(ledgerEntity('le_1'));
    root.querySelector<HTMLButtonElement>('[data-generate]')?.click();
    await fixture.whenStable();
    expect(generate).not.toHaveBeenCalled();
    expect(root.textContent).toContain('2 pièces de Société le_1');
    expect(root.textContent).toContain('C’est définitif');
    fixture.debugElement
      .query(By.directive(FoldInlineConfirmComponent))
      .triggerEventHandler('confirmed', '');
    expect(generate).toHaveBeenCalledOnce();
  });

  it('met les pièces retenues à part, avec leurs raisons, sans retenir les autres', async () => {
    const { root } = await render(ledgerEntity('le_1', { blocked: [HELD] }));
    expect(root.querySelector('[data-blocked-summary]')?.textContent).toContain(
      '1 pièce retenue. Elle n’empêche pas les autres de partir.',
    );
    expect(root.querySelector('[data-blocked]')?.textContent).toContain(HELD.reasons[0]);
    expect(root.querySelector<HTMLButtonElement>('[data-generate]')?.disabled).toBe(false);
  });

  it('n’offre pas de générer sans pièce prête ou sans le droit', async () => {
    const nothing = await render(ledgerEntity('le_1', { ready: [] }));
    expect(nothing.root.textContent).toContain('Rien à exporter');
    expect(nothing.root.querySelector('[data-generate]')).toBeNull();
    const readOnly = await render(ledgerEntity('le_1'), false);
    expect(readOnly.root.querySelector('[data-generate]')).toBeNull();
  });
});
