import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OBSERVED_CANCELLATION_CAUSE_LABELS, type AdjustmentProposalView } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { OBSERVED_ACT, proposal } from '../../__tests__/adjustment-proposal-fixture';
import { euros } from '../../invoice-dossier-format';
import { ProposalCard } from './proposal-card';

/** Un montant tel que l'écran l'écrit (l'espace avant « € » est insécable). */
const E = euros(4_250);
/**
 * Ce que ces cas tiennent : la carte dit la cause, l'auteur et l'instant, le
 * sort, la commande (lien), la jumelle d'un doublon, le motif saisi (ou son
 * absence), le silence envers le client, et l'avant et l'après de `seen`.
 */
function render(view: AdjustmentProposalView): HTMLElement {
  TestBed.configureTestingModule({ imports: [ProposalCard], providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(ProposalCard);
  fixture.componentRef.setInput('proposal', view);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('ProposalCard', () => {
  it('dit la cause, l’auteur, le sort, la commande, le motif, l’avant et l’après', () => {
    const page = render(proposal());

    expect(page.textContent).toContain('Client absent');
    expect(page.textContent).toContain('Proposée par Camille Martin, le 29 novembre 2026 à 9 h 12');
    expect(page.textContent).toContain('En attente');
    expect(page.querySelector('[data-proposal-order]')?.getAttribute('href')).toBe(
      '/commandes/ord_1',
    );
    expect(page.querySelector('[data-proposal-reason]')?.textContent).toContain(
      'Personne au comptoir de la journée',
    );
    expect(page.textContent).toContain('Non');
    expect(page.querySelector('[data-proposal-before]')?.textContent).toBe(`Au compte — ${E}`);
    expect(page.querySelector('[data-proposal-after]')?.textContent).toContain(
      'la ligne d’encaissement est fermée',
    );
    expect(page.querySelector('[data-proposal-kept]')).toBeNull();
  });

  it('un doublon renvoie à sa commande gardée', () => {
    const page = render(
      proposal({ act: { ...OBSERVED_ACT, cause: 'duplicate', keptOrderId: 'ord_2' } }),
    );

    expect(page.textContent).toContain(OBSERVED_CANCELLATION_CAUSE_LABELS.duplicate);
    expect(page.querySelector('[data-proposal-kept]')?.getAttribute('href')).toBe(
      '/commandes/ord_2',
    );
  });

  it('un livré corrigé dit son titre et ses deux totaux, sans commande gardée ni e-mail', () => {
    const page = render(
      proposal({
        act: {
          gesture: 'delivered_correction',
          departing: [{ sku: 'VIE-001-1', quantity: 3 }],
          seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
        },
      }),
    );

    expect(page.textContent).toContain('Livré corrigé');
    expect(page.querySelector('[data-proposal-before]')?.textContent).toBe(`Bon remis — ${E}`);
    expect(page.querySelector('[data-proposal-after]')?.textContent).toBe(
      `Bon corrigé — ${euros(2_550)}`,
    );
    expect(page.querySelector('[data-proposal-kept]')).toBeNull();
    expect(page.textContent).not.toContain('Prévenir le client');
  });

  it('un motif vide ne s’écrit pas', () => {
    const page = render(proposal({ reason: '' }));

    expect(page.querySelector('[data-proposal-reason]')).toBeNull();
  });
});
