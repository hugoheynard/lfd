import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { FoldChoiceCardComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { ManualInvoiceSettlement } from './manual-invoice-settlement';

/**
 * « Au compte » n'est offert qu'à un client de l'annuaire ; une facture par
 * virement a son échéance, un devis sa validité, chacune avec le délai de
 * l'entité en indice.
 */

async function render(inputs: Record<string, unknown>) {
  TestBed.configureTestingModule({ imports: [ManualInvoiceSettlement] });
  const fixture = TestBed.createComponent(ManualInvoiceSettlement);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture;
}

function paymentValues(fixture: Awaited<ReturnType<typeof render>>): readonly string[] {
  return fixture.debugElement
    .queryAll(By.css('fold-choice-card'))
    .map((card) => (card.componentInstance as { value: () => string }).value());
}

describe('ManualInvoiceSettlement', () => {
  it('n’offre « au compte » qu’à un client de l’annuaire', async () => {
    expect(paymentValues(await render({ onAccount: false }))).toEqual(['transfer', 'offered']);
    TestBed.resetTestingModule();
    expect(paymentValues(await render({ onAccount: true }))).toEqual([
      'transfer',
      'on_account',
      'offered',
    ]);
  });

  it('ferme « au compte » avec le motif du serveur, sauf pour un devis', async () => {
    const accountTerms = { means: 'sepa_debit', collectionDay: null, refusal: 'Aucun mandat.' };
    const card = async (quote: boolean) => {
      TestBed.resetTestingModule();
      const fixture = await render({ onAccount: true, accountTerms, quote });
      return fixture.debugElement
        .queryAll(By.css('fold-choice-card'))
        .map((node) => node.componentInstance as FoldChoiceCardComponent)
        .find((candidate) => candidate.value() === 'on_account');
    };

    expect((await card(false))?.disabled()).toBe(true);
    expect((await card(false))?.description()).toBe('Aucun mandat.');
    expect((await card(true))?.disabled()).toBe(false);
  });

  it('montre l’échéance d’un virement, avec le délai de l’entité', async () => {
    const fixture = await render({ dueDays: 30 });
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-due-on]')).not.toBeNull();
    expect(host.querySelector('[data-quote-valid-until]')).toBeNull();
    expect(host.textContent).toContain("Laissez vide pour 30 jours après l'émission.");
  });

  it('montre la validité d’un devis à la place de l’échéance', async () => {
    const fixture = await render({ quote: true, validityDays: 15 });
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-quote-valid-until]')).not.toBeNull();
    expect(host.querySelector('[data-due-on]')).toBeNull();
    expect(host.textContent).toContain('Laissez vide pour 15 jours.');
  });
});
