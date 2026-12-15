import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  OBSERVED_CANCELLATION_CAUSE_LABELS,
  type AdjustmentProposalView,
  type DeliveredReviewActView,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import {
  CORRECTION_ACT,
  OBSERVED_ACT,
  proposal,
  SUBSTITUTION_ACT,
  SUPPLEMENT_ACT,
} from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { ProposalCard } from './proposal-card';

/** Un montant tel que l'écran l'écrit (l'espace avant « € » est insécable). */
const E = euros(4_250);
/**
 * Ce que ces cas tiennent : la carte dit la cause, l'auteur et l'instant, le
 * sort, la commande (lien), la jumelle d'un doublon, le motif saisi (ou son
 * absence), le silence envers le client, et l'avant et l'après de `seen` ;
 * le client qui paie, le motif d'un geste du livré, l'atelier et la
 * marchandise figés d'une annulation, l'acte de chaque geste article par
 * article, et la commande de complément d'une validation.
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

  it('une offerte corrigée dit « sans argent » au lieu de 0 € → 0 €', () => {
    const page = render(proposal({ act: CORRECTION_ACT, withoutMoney: 'offered' }));

    expect(page.querySelector('[data-proposal-without-money]')?.textContent).toContain(
      'Sans argent — commande offerte',
    );
    expect(page.querySelector('[data-proposal-before]')).toBeNull();
    expect(page.querySelector('[data-proposal-after]')).toBeNull();
  });

  it('une commande qui paie garde son avant et son après', () => {
    const page = render(proposal({ act: CORRECTION_ACT }));

    expect(page.querySelector('[data-proposal-without-money]')).toBeNull();
    expect(page.querySelector('[data-proposal-before]')).not.toBeNull();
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

  it('dit le client qui paie, ou son absence', () => {
    expect(render(proposal()).querySelector('[data-proposal-payer]')?.textContent).toBe(
      'Boulangerie du Port SARL',
    );
    TestBed.resetTestingModule();
    expect(render(proposal({ payerName: null })).querySelector('[data-proposal-payer]')).toBeNull();
  });

  it('le client : l’enseigne en gras, la raison sociale dessous', () => {
    const page = render(
      proposal({ payerTradeName: 'Le Comptoir', payerName: 'Café du Port SARL' }),
    );

    expect(page.querySelector('[data-proposal-trade-name]')?.textContent?.trim()).toBe(
      'Le Comptoir',
    );
    expect(page.querySelector('[data-proposal-payer]')?.textContent?.trim()).toBe(
      'Café du Port SARL',
    );
  });

  it('une annulation dit l’atelier et la marchandise figés à la proposition', () => {
    const page = render(proposal());

    expect(page.querySelector('[data-proposal-stage]')?.textContent).toBe('Produite, pas colisée.');
    expect(page.querySelector('[data-proposal-goods]')?.textContent).toContain('revient au stock');
    // Une annulation se titre par sa cause : pas de second « Motif ».
    expect(page.querySelector('[data-proposal-reason-label]')).toBeNull();
  });

  it('une annulation d’avant ne dit ni l’atelier ni la marchandise', () => {
    const page = render(proposal({ act: { ...OBSERVED_ACT, workshopStage: null, goods: null } }));

    expect(page.querySelector('[data-proposal-stage]')).toBeNull();
    expect(page.querySelector('[data-proposal-goods]')).toBeNull();
  });

  it('un livré corrigé dit son motif et ce qui est vraiment parti, article par article', () => {
    const page = render(
      proposal({
        act: CORRECTION_ACT,
        reasonCode: 'shortfall_not_declared',
        reasonLabel: 'Manque non déclaré au départ',
      }),
    );

    expect(page.querySelector('[data-proposal-reason-label]')?.textContent).toBe(
      'Manque non déclaré au départ',
    );
    expect(page.querySelector('[data-proposal-detail="Vraiment parti"]')?.textContent).toContain(
      'VIE-001-1 — 3',
    );
    expect(page.querySelector('[data-proposal-stage]')).toBeNull();
  });

  it('un complément dit ses articles et ses totaux, et validé, renvoie à sa commande', () => {
    const page = render(
      proposal({
        act: SUPPLEMENT_ACT,
        status: 'approved',
        result: { supplementOrderId: 'ord_9', supplementOrderNumber: 'CMD-2026-0050' },
      }),
    );

    expect(page.textContent).toContain('Articles en plus');
    expect(page.querySelector('[data-proposal-detail="Livré en plus"]')?.textContent).toContain(
      'VIE-001-1 — 2',
    );
    expect(page.querySelector('[data-proposal-after]')?.textContent).toBe(
      `Complément — ${euros(1_319)} TTC`,
    );
    const link = page.querySelector('[data-proposal-supplement]');
    expect(link?.getAttribute('href')).toBe('/commandes/ord_9');
    expect(link?.textContent).toContain('CMD-2026-0050');
  });

  it('un remplacement dit l’article remplacé, son remplaçant, le plafond et le prix choisi', () => {
    const page = render(proposal({ act: SUBSTITUTION_ACT }));

    expect(page.querySelector('[data-proposal-detail="Remplacement"]')?.textContent).toContain(
      'BAG-001-1 — 2, remplacé par PAI-002-1 — 2',
    );
    expect(page.querySelector('[data-proposal-detail="Plafond"]')?.textContent).toContain(
      `−${euros(60)} HT`,
    );
    expect(page.querySelector('[data-proposal-before]')?.textContent).toBe(`Bon remis — ${E}`);
    expect(page.querySelector('[data-proposal-supplement]')).toBeNull();
    expect(page.querySelector('[data-proposal-detail="Prix"]')?.textContent).toContain(
      'Au prix de l’article d’origine',
    );
  });

  it('un remplacement au prix du remplaçant le dit', () => {
    const page = render(
      proposal({
        act: { ...SUBSTITUTION_ACT, seen: { ...SUBSTITUTION_ACT.seen, pricing: 'replacement' } },
      }),
    );

    expect(page.querySelector('[data-proposal-detail="Prix"]')?.textContent).toContain(
      'Au prix de l’article de remplacement',
    );
  });

  it('un remplacement rangé avant le choix du prix se relit, sans prix', () => {
    const page = render(
      proposal({
        act: {
          ...SUBSTITUTION_ACT,
          seen: { ...SUBSTITUTION_ACT.seen, pricing: 'legacy_ceiling' },
        },
      }),
    );

    expect(page.querySelector('[data-proposal-detail="Remplacement"]')).not.toBeNull();
    expect(page.querySelector('[data-proposal-detail="Plafond"]')?.textContent).toContain(
      `−${euros(60)} HT`,
    );
    expect(page.querySelector('[data-proposal-detail="Prix"]')).toBeNull();
    expect(page.querySelector('[data-proposal-before]')?.textContent).toBe(`Bon remis — ${E}`);
  });

  it('une revue dit les gestes avant et après, et la commande ramenée avec son total', () => {
    const offered = {
      sku: 'PAI-001',
      quantity: 10,
      mode: 'offered',
      value: null,
      reasonCode: 'other',
      reasonNote: 'écrasés',
      chainUnitMillicents: 95_200,
      unitPriceMillicents: 0,
    } as const;
    const act: DeliveredReviewActView = {
      gesture: 'delivered_review',
      corrections: [],
      replacements: [],
      extras: [],
      replacementPricing: null,
      seen: {
        correction: { billableBeforeCents: 4_250, billableAfterCents: 5_000 },
        supplement: null,
        extrasSupplement: null,
        gestureSupplement: null,
        noteGestures: { before: [], after: [offered] },
        movedGestureOrders: [
          { orderId: 'ord_788', orderNumber: 'ORD-788', totalHtCents: 2_380, totalCents: 2_511 },
        ],
        ceilingCents: 0,
        replacementPricing: null,
      },
    };
    const page = render(proposal({ act }));
    const detail = (label: string) =>
      page.querySelector(`[data-proposal-detail="${label}"]`)?.textContent?.trim();

    expect(detail('Gestes commerciaux, avant')).toBe('Aucun');
    expect(detail('Gestes commerciaux, après')).toBe('PAI-001 — 10 offerts (Autre : écrasés)');
    expect(detail('Ramenées sur ce bon')).toBe(
      `ORD-788 — ${euros(2_511)} TTC, annulée à la validation`,
    );
    expect(page.querySelector('[data-proposal-before]')?.textContent).toBe(
      `Bon remis — ${E}, ORD-788 — ${euros(2_511)}`,
    );
  });

  it('un motif vide ne s’écrit pas', () => {
    const page = render(proposal({ reason: '' }));

    expect(page.querySelector('[data-proposal-reason]')).toBeNull();
  });
});
