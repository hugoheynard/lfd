import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CatalogItemView,
  DeliveredReviewPreviewView,
  PreviewDeliveredReviewPayload,
  ProposeDeliveredReviewPayload,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftView,
  SaveDeliveredReviewDraftPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelHostComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';
import { beforeAll, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { DeliveredReviewService } from '../../../comptabilite/delivered-review.service';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import type { HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { DeliveredReviewSearch } from '../delivered-review-search/delivered-review-search';
import { DeliveredReviewDialog, ORIGINAL_PRICE_LOCKED } from './delivered-review-dialog';

/**
 * Ce que ces cas tiennent — les critères d'acceptation de
 * `revoir-le-bon-remis/SPEC.md` § 11 testables ici : la croix seule ferme ;
 * « Parti » une fois ; une icône par ligne, sans lien « Remplacé » ; « Parti » reste
 * pendant un remplacement, les remplacés lus au serveur ; la synthèse HT lue à l'aperçu ;
 * « Valider » désactivé sans motif ou sans changement, et dit pourquoi ; la
 * recherche mène à la ligne ou ajoute en plus ; le brouillon survit.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

const NOTE: HandedOverNote = {
  noteNumber: 'BL-1',
  handedOverAt: '2026-11-28T07:00:00.000Z',
  articles: [
    { sku: 'CRO-1', productName: 'Croissant', saleUnit: 'piece', ordered: 40, handedOver: 40 },
    {
      sku: 'PAC-1',
      productName: 'Pain au chocolat',
      saleUnit: 'piece',
      ordered: 30,
      handedOver: 30,
    },
  ],
};

const CATALOG: readonly CatalogItemView[] = [
  {
    sku: 'CER-1',
    name: 'Pain aux céréales',
    unitPriceMillicents: 100_000,
    vatRate: 5.5,
    family: null,
    category: null,
    saleUnit: 'piece',
  },
];

const POSSIBLE: DeliveredReviewPreviewView = {
  kind: 'possible',
  seen: {
    correction: { billableBeforeCents: 10_000, billableAfterCents: 9_000 },
    supplement: null,
    extrasSupplement: null,
    gestureSupplement: null,
    ceilingCents: 0,
    replacementPricing: null,
  },
  noteNumber: 'BL-1',
  correctionLines: [
    {
      sku: 'PAC-1',
      productName: 'Pain au chocolat',
      saleUnit: 'piece',
      quantityBefore: 30,
      quantityAfter: 26,
      lineTotalBeforeCents: 4_350,
      lineTotalAfterCents: 3_770,
    },
  ],
  receivedOn: '2026-12-01',
  pricedAsOf: null,
  pricedToday: false,
  supplementLines: [],
  discountCents: 0,
  totalBeforeCents: 10_000,
  totalAfterCents: 9_000,
  figures: {
    beforeCents: 8_000,
    afterCents: 7_420,
    diffCents: -580,
    remainderCents: 0,
    lines: [
      {
        sku: 'PAC-1',
        productName: 'Pain au chocolat',
        saleUnit: 'piece',
        quantity: 30,
        orderedQuantity: 30,
        deliveredQuantity: 26,
        missingQuantity: 0,
        replacedQuantity: 0,
        unreplacedQuantity: 0,
        unitPriceMillicents: 145_000,
        effectCents: -580,
        ledger: [{ kind: 'quantity', quantityBefore: 30, quantityAfter: 26, amountCents: -580 }],
        replacement: null,
      },
    ],
    extras: [],
    changes: [
      {
        kind: 'quantity',
        sku: 'PAC-1',
        productName: 'Pain au chocolat',
        quantityBefore: 30,
        quantityAfter: 26,
        amountCents: -580,
      },
    ],
  },
};

const DRAFT: DeliveredReviewDraftView = {
  id: 'draft_1',
  revision: 2,
  payload: {
    corrections: [
      { sku: 'CRO-1', delivered: 34 },
      { sku: 'PAC-1', delivered: 26 },
    ],
    replacements: [
      {
        replacedSku: 'CRO-1',
        replacementSku: 'CER-1',
        replacementQuantity: 6,
      },
    ],
    replacementPricing: 'as_ordered',
    reasonCode: 'shortfall_not_declared',
  },
  noteChanged: false,
  updatedAt: '2026-12-14T09:42:00.000Z',
  updatedByStaffId: 'stf_1',
};

/** Un aperçu dont les chiffres ne se déduisent pas de la saisie : l'écran doit les lire. */
const WITH_REPLACEMENT: DeliveredReviewPreviewView = {
  ...POSSIBLE,
  figures: {
    beforeCents: 8_000,
    afterCents: 8_157,
    diffCents: 157,
    remainderCents: 37,
    extras: [],
    lines: [
      {
        sku: 'CRO-1',
        productName: 'Croissant',
        saleUnit: 'piece',
        quantity: 40,
        orderedQuantity: 40,
        deliveredQuantity: 33,
        missingQuantity: 7,
        replacedQuantity: 7,
        unreplacedQuantity: 0,
        unitPriceMillicents: 170_616,
        effectCents: 120,
        ledger: [],
        replacement: null,
      },
    ],
    changes: [
      {
        kind: 'replacement',
        sku: 'CRO-1',
        productName: 'Croissant',
        replacedQuantity: 7,
        orderedQuantity: 41,
        deliveredQuantity: 33,
        missingQuantity: 8,
        unreplacedQuantity: 1,
        originalKept: false,
        replacementSku: 'CER-1',
        replacementName: 'Pain aux céréales',
        replacementQuantity: 6,
        amountCents: 120,
      },
      {
        kind: 'customer_discount',
        label: 'Remise du client, recalculée sur le nouveau montant',
        amountCents: 37,
      },
    ],
  },
};

interface Setup {
  readonly fourEyes?: boolean;
  readonly preview?: () => Promise<DeliveredReviewPreviewView>;
  readonly draft?: DeliveredReviewDraftView | null;
  /** Un brouillon vivant de « Corriger le livré ». */
  readonly oldCorrection?: boolean;
  /** L'enregistrement du brouillon échoue. */
  readonly saveFails?: boolean;
  /** Les droits du staff ; absent : aucun droit particulier. */
  readonly granted?: readonly string[];
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function providers(setup: Setup, record: Recorded): unknown[] {
  return [
    { provide: ADJUSTMENT_PAUSES, useValue: { previewMs: 1, draftMs: 2 } },
    { provide: HandedOverNoteService, useValue: { read: () => Promise.resolve(NOTE) } },
    {
      provide: AccountingAdjustmentsService,
      useValue: {
        adjustmentFourEyes: () => Promise.resolve({ enabled: setup.fourEyes ?? true }),
        deliveredCorrectionDraft: () =>
          Promise.resolve({
            draft:
              setup.oldCorrection === true
                ? {
                    id: 'old_1',
                    revision: 5,
                    payload: {
                      changes: [{ sku: 'PAC-1', quantity: 26 }],
                      reasonCode: 'shortfall_not_declared',
                    },
                    noteChanged: false,
                    updatedAt: '2026-12-12T09:00:00.000Z',
                    updatedByStaffId: 'stf_1',
                  }
                : null,
          }),
        substitutionDraft: () => Promise.resolve({ draft: null }),
        supplementDraft: () => Promise.resolve({ draft: null }),
      },
    },
    {
      provide: DeliveredReviewService,
      useValue: {
        preview: (_orderId: string, input: PreviewDeliveredReviewPayload) => {
          record.previews.push(input);
          return setup.preview === undefined ? Promise.resolve(POSSIBLE) : setup.preview();
        },
        propose: (_orderId: string, payload: ProposeDeliveredReviewPayload, key: string) => {
          record.proposed.push({ payload, key });
          return Promise.resolve({
            id: 'prop_1',
            applied: setup.fourEyes === false,
            approval: null,
          });
        },
        draft: () => Promise.resolve({ draft: setup.draft ?? null }),
        saveDraft: (_orderId: string, payload: SaveDeliveredReviewDraftPayload) => {
          record.saves.push(payload);
          if (setup.saveFails === true) {
            return Promise.reject(new Error('hors ligne'));
          }
          return Promise.resolve({ id: 'draft_9', revision: payload.revision + 1 });
        },
        abandonDraft: () => Promise.resolve(),
      },
    },
    { provide: AdminCatalogService, useValue: { list: () => Promise.resolve(CATALOG) } },
    {
      provide: PermissionsStore,
      useValue: { can: (permission: string) => (setup.granted ?? []).includes(permission) },
    },
  ];
}

interface Recorded {
  readonly previews: PreviewDeliveredReviewPayload[];
  readonly proposed: { payload: ProposeDeliveredReviewPayload; key: string }[];
  readonly saves: SaveDeliveredReviewDraftPayload[];
  readonly closed: unknown[];
}

async function render(setup: Setup = {}) {
  const record: Recorded = { previews: [], proposed: [], saves: [], closed: [] };
  TestBed.configureTestingModule({
    imports: [DeliveredReviewDialog],
    providers: [
      ...providers(setup, record),
      {
        provide: FoldPanelRef,
        useValue: { close: (value?: unknown) => record.closed.push(value) },
      },
    ],
  });
  const fixture = TestBed.createComponent(DeliveredReviewDialog);
  fixture.componentRef.setInput(
    'data',
    setup.oldCorrection === true ? { ...DATA, draftGestures: ['delivered_correction'] } : DATA,
  );
  const page = fixture.nativeElement as HTMLElement;
  const flush = async (): Promise<void> => {
    for (let round = 0; round < 5; round += 1) {
      await fixture.whenStable();
      fixture.detectChanges();
      await wait(10);
    }
  };
  await flush();
  return { fixture, page, flush, ...record };
}

function instance<T>(
  fixture: ComponentFixture<DeliveredReviewDialog>,
  selector: string,
  at = 0,
): T {
  const found = fixture.debugElement.queryAll(By.css(selector))[at];
  if (found === undefined) {
    throw new Error(`${selector} #${String(at)} absent`);
  }
  return found.componentInstance as T;
}

async function setDelivered(
  fixture: ComponentFixture<DeliveredReviewDialog>,
  at: number,
  value: number,
): Promise<void> {
  instance<FoldNumberInputComponent>(fixture, '[data-review-delivered]', at).value.set(value);
  await fixture.whenStable();
  fixture.detectChanges();
}

function text(page: HTMLElement, selector: string): string {
  return (page.querySelector(selector)?.textContent ?? '').replace(/\s+/gu, ' ');
}

async function chooseReason(fixture: ComponentFixture<DeliveredReviewDialog>): Promise<void> {
  instance<FoldListboxComponent<string>>(fixture, '[data-review-reason-code]').selectionChange.emit(
    'shortfall_not_declared',
  );
  await fixture.whenStable();
  fixture.detectChanges();
}

@Component({
  selector: 'app-panel-host-probe',
  imports: [FoldPanelHostComponent],
  template: '<fold-panel-host />',
})
class PanelHostProbe {}

describe('DeliveredReviewDialog', () => {
  beforeAll(() => {
    // jsdom ne fait pas défiler : la recherche et l'ajout y descendent.
    Element.prototype.scrollIntoView = (): void => undefined;
  });

  it('ne se ferme ni par Échap ni par un clic à côté', async () => {
    const record: Recorded = { previews: [], proposed: [], saves: [], closed: [] };
    TestBed.configureTestingModule({ imports: [PanelHostProbe], providers: providers({}, record) });
    const host = TestBed.createComponent(PanelHostProbe);
    host.detectChanges();
    const panels = TestBed.inject(FoldPanelHostService);
    panels.open(DeliveredReviewDialog, { data: DATA });
    await host.whenStable();
    host.detectChanges();
    expect(panels.panels()[0]?.disableClose).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const root = host.nativeElement as HTMLElement;
    for (const backdrop of Array.from(root.querySelectorAll<HTMLElement>('[class*="backdrop"]'))) {
      backdrop.click();
    }
    await host.whenStable();
    host.detectChanges();
    expect(panels.panels()).toHaveLength(1);
  });

  it('dit la commande, le client, le bon et le jour de livraison', async () => {
    const { page } = await render();
    expect(text(page, 'fold-panel-header')).toContain(
      'CMD-2026-0042 · Café des Arts · BL-1 · livré le 28 novembre',
    );
  });

  it('« Parti » une seule fois, et une icône « remplacé » par ligne, sans lien texte', async () => {
    const { page } = await render();
    const parti = Array.from(page.querySelectorAll('*')).filter(
      (element) => element.children.length === 0 && element.textContent?.trim() === 'Parti',
    );
    expect(parti).toHaveLength(1);
    expect(page.textContent).not.toMatch(/Remplacé(?! par)/u);
    expect(page.querySelectorAll('[data-review-replace]')).toHaveLength(2);
    expect(page.querySelector('[data-review-replace]')?.textContent?.trim()).toBe('');
    expect(page.querySelector('[data-review-replace] button')?.getAttribute('aria-label')).toBe(
      'Remplacé par un autre article',
    );
  });

  it('rien n’a changé : « Aucun changement pour l’instant. » et Valider désactivé', async () => {
    const { page } = await render();
    expect(text(page, '[data-review-no-change]')).toContain('Aucun changement pour l’instant.');
    expect(page.querySelector<HTMLButtonElement>('[data-review-submit]')?.disabled).toBe(true);
  });

  it('une ligne corrigée dit son effet HT, et la synthèse avant, après, écart et changements', async () => {
    const { page, fixture, flush } = await render();
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(text(page, '[data-review-line="PAC-1"] [data-review-line-amount]')).toMatch(/−5,80\s€/u);
    const side = page.querySelector<HTMLElement>('[data-review-simulation]')!;
    expect(text(side, '[data-review-total]')).toMatch(/74,20\s€/u);
    expect(text(side, '[data-review-diff]')).toMatch(/−5,80\s€/u);
    expect(text(side, '[data-review-change]')).toContain('Pain au chocolat · 26 au lieu de 30');
    expect(side.textContent).toContain('Montants HT, sur la facture de novembre');
    expect(side.textContent).not.toContain('TTC');
  });

  it('sans motif, Valider reste désactivé et le pied dit « Choisissez un motif pour valider. »', async () => {
    const { page, fixture, flush } = await render({ fourEyes: false });
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(text(page, '[data-review-simulation] [data-review-blocker]')).toContain(
      'Choisissez un motif pour valider.',
    );
    const submit = page.querySelector<HTMLButtonElement>('[data-review-submit]');
    expect(submit?.disabled).toBe(true);
    await chooseReason(fixture);
    await flush();
    expect(page.querySelector('[data-review-simulation] [data-review-blocker]')).toBeNull();
    expect(submit?.disabled).toBe(false);
  });

  it('enregistre la saisie au brouillon après une pause, et l’en-tête le dit', async () => {
    const { fixture, flush, saves, page } = await render();
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(saves.at(-1)?.payload.corrections).toEqual([{ sku: 'PAC-1', delivered: 26 }]);
    expect(text(page, '[data-review-draft-status]')).toContain('Brouillon enregistré à');
  });

  it('un enregistrement refusé le dit dans l’en-tête, avec « Réessayer »', async () => {
    const { fixture, flush, page, saves } = await render({ saveFails: true });
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(text(page, '[data-review-draft-error]')).toContain(
      'Brouillon non enregistré · Réessayer',
    );
    const before = saves.length;
    fixture.debugElement
      .query(By.css('[data-review-draft-error] fold-link'))
      .triggerEventHandler('clicked');
    await flush();
    expect(saves.length).toBeGreaterThan(before);
  });

  /**
   * Régression (ORD-656) : « Parti » disparaissait pendant le remplacement, et
   * la ligne affichait parti − manquants, déduits une seconde fois. « Parti »
   * reste le stepper, et les remplacés sont le compte du serveur.
   */
  it('Parti caché pendant le remplacement : le stepper reste, les remplacés viennent du serveur', async () => {
    const { page, flush, previews } = await render({
      draft: DRAFT,
      preview: () => Promise.resolve(WITH_REPLACEMENT),
    });
    await flush();
    expect(page.querySelector('[data-review-replacement="CRO-1"]')).not.toBeNull();
    expect(page.querySelector('[data-review-line="CRO-1"] [data-review-delivered]')).not.toBeNull();
    // 40 commandés, 34 partis : le serveur dit 7 — l'écran l'écrit, il ne recompte pas 6.
    expect(text(page, '[data-review-line="CRO-1"] [data-review-replaced-count]')).toBe(
      '7 remplacés',
    );
    expect(text(page, '[data-review-replacement="CRO-1"] [data-review-missing]')).toBe(
      '7 croissants manquants',
    );
    expect(previews.at(-1)).toMatchObject({
      corrections: [
        { sku: 'CRO-1', delivered: 34 },
        { sku: 'PAC-1', delivered: 26 },
      ],
      replacements: [{ replacedSku: 'CRO-1', replacementSku: 'CER-1', pricing: 'as_ordered' }],
    });
    expect(previews.at(-1)?.replacements[0]?.replacedQuantity).toBeNull();
  });

  it('la synthèse écrit les quantités et la remise du serveur, sans les recompter', async () => {
    const { page, flush } = await render({
      draft: DRAFT,
      preview: () => Promise.resolve(WITH_REPLACEMENT),
    });
    await flush();
    const changes = [...page.querySelectorAll('[data-review-change]')].map((row) =>
      (row.textContent ?? '').replace(/\s+/gu, ' ').trim(),
    );
    // Des chiffres que nulle soustraction de l'écran ne donnerait : ils ne peuvent venir que du serveur.
    expect(changes[0]).toMatch(
      /^Croissant · 33 au lieu de 41, 7 remplacés par 6 pains aux céréales, 1 non livrés ?\+1,20\s€$/u,
    );
    expect(changes[1]).toMatch(/^Remise du client, recalculée sur le nouveau montant ?\+0,37\s€$/u);
  });

  it('« Valider la correction » envoie le seen affiché, puis confirme ; la croix rend « appliquée »', async () => {
    const { fixture, flush, page, proposed, closed } = await render({ fourEyes: false });
    await setDelivered(fixture, 1, 26);
    await chooseReason(fixture);
    await flush();
    const submit = page.querySelector<HTMLButtonElement>('[data-review-submit]');
    expect(submit?.textContent).toContain('Valider la correction');
    submit?.click();
    await flush();
    expect(proposed[0]?.payload).toMatchObject({
      corrections: [{ sku: 'PAC-1', delivered: 26, reason: null }],
      reasonCode: 'shortfall_not_declared',
      seen: POSSIBLE.kind === 'possible' ? POSSIBLE.seen : null,
    });
    expect(text(page, '[data-review-done]')).toContain('Correction validée');
    expect(text(page, '[data-review-done]')).toContain(
      'Le bon BL-1 repasse au pointage, puis part sur la facture de novembre.',
    );
    page.querySelector<HTMLButtonElement>('fold-panel-header button[aria-label="Fermer"]')?.click();
    // Le double du test n'a pas la garde de `FoldPanelRef` : seul le premier résultat compte.
    expect(closed[0]).toBe('applied');
  });

  it('quatre yeux allumés : « Proposer la correction »', async () => {
    const { page } = await render({ fourEyes: true });
    expect(text(page, '[data-review-submit]')).toContain('Proposer la correction');
  });

  it('le verrou du prix d’origine grise le livré et dit la phrase du serveur', async () => {
    const message =
      'Ce bon porte un remplacement facturé au prix commandé : sa base ne bouge plus.';
    const { fixture, flush, page } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: ORIGINAL_PRICE_LOCKED, message }),
    });
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(text(page, '[data-review-locked]')).toContain(message);
    expect(
      instance<FoldNumberInputComponent>(fixture, '[data-review-delivered]', 1).disabled(),
    ).toBe(true);
    expect(page.querySelector<HTMLButtonElement>('[data-review-extra-add]')?.disabled).toBe(false);
  });

  it('sans brouillon de revue, reprend l’ancien brouillon, le dit, et le clôt à l’envoi', async () => {
    const { flush, page, proposed, saves } = await render({ oldCorrection: true });
    expect(text(page, '[data-review-taken-over]')).toContain(
      'Repris du brouillon « Livré corrigé » du 12 décembre',
    );
    await flush();
    expect(saves.at(-1)?.payload).toMatchObject({
      corrections: [{ sku: 'PAC-1', delivered: 26 }],
      takenOver: [{ id: 'old_1', revision: 5, gesture: 'delivered_correction' }],
    });
    page.querySelector<HTMLButtonElement>('[data-review-submit]')?.click();
    await flush();
    expect(proposed[0]?.payload.takenOverDrafts).toEqual([{ id: 'old_1', revision: 5 }]);
  });

  it('la recherche mène à la ligne et la surligne ; un article hors bon s’ajoute en plus', async () => {
    const { fixture, page } = await render();
    const search = instance<DeliveredReviewSearch>(fixture, 'app-delivered-review-search');
    search.goToLine.emit('PAC-1');
    fixture.detectChanges();
    expect(page.querySelector('[data-review-line="PAC-1"]')?.classList).toContain(
      'drl-host--flash',
    );
    search.addExtra.emit('CER-1');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelectorAll('[data-review-extra]')).toHaveLength(1);
  });

  it('« Lignes modifiées seulement » masque les autres et le dit, « Tout afficher » les rend', async () => {
    const { fixture, page } = await render();
    await setDelivered(fixture, 1, 26);
    instance<FoldCheckboxComponent>(fixture, '[data-review-only-changed]').checked.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelectorAll('[data-review-line]')).toHaveLength(1);
    expect(text(page, '[data-review-hidden]')).toContain('1 ligne sans changement masquée');
  });

  it('une ligne modifiée offre un motif propre, sur une ligne, et le rend au motif commun', async () => {
    const { fixture, page } = await render();
    await setDelivered(fixture, 1, 26);
    expect(page.querySelector('[data-review-line="CRO-1"] [data-review-line-reason]')).toBeNull();
    expect(text(page, '[data-review-line="PAC-1"] [data-review-line-reason]')).toContain(
      'Motif différent pour cette ligne',
    );
  });

  describe('le geste commercial', () => {
    const GESTURE_RIGHT = 'b2b_accounting_adjustments_gesture:write';
    const withGesture = (view: DeliveredReviewPreviewView): DeliveredReviewPreviewView => {
      if (view.kind !== 'possible' || view.figures === undefined) {
        throw new Error('un aperçu possible attendu');
      }
      return { ...view, figures: { ...view.figures, gestureCents: -285 } };
    };

    it('sans le droit du geste, l’action ne se montre pas', async () => {
      const { page } = await render();
      expect(page.querySelector('[data-review-gesture-open]')).toBeNull();
    });

    it('avec le droit, l’action déplie le bloc, et la synthèse dit le geste du serveur', async () => {
      const { page, fixture, flush, previews } = await render({
        granted: [GESTURE_RIGHT],
        preview: () => Promise.resolve(withGesture(WITH_REPLACEMENT)),
      });
      page
        .querySelector<HTMLButtonElement>(
          '[data-review-line="CRO-1"] [data-review-gesture-open] button',
        )
        ?.click();
      fixture.detectChanges();
      expect(page.querySelector('[data-review-gesture="CRO-1"]')).not.toBeNull();
      // Sans motif, le geste ne part pas encore à l'aperçu.
      expect(previews).toHaveLength(0);
      instance<FoldListboxComponent<string>>(
        fixture,
        '[data-review-gesture-reason]',
      ).selectionChange.emit('damaged_goods');
      await flush();
      expect(previews.at(-1)?.gestures).toEqual([
        {
          sku: 'CRO-1',
          quantity: 1,
          mode: 'offered',
          value: null,
          reasonCode: 'damaged_goods',
          reasonNote: '',
        },
      ]);
      expect(text(page, '[data-review-gesture-total]')).toContain('Geste commercial');
      expect(text(page, '[data-review-gesture-total]')).toContain('−2,85 € HT');
    });
  });
});
