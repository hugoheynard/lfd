import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CatalogItemView,
  DeliveredReviewPreviewView,
  DeliveredReviewStateView,
  PreviewDeliveredReviewPayload,
  ProposeDeliveredReviewPayload,
} from '@lfd/contracts';
import type {
  DeliveredReviewDraftView,
  SaveDeliveredReviewDraftPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldCheckboxComponent,
  FoldChoiceGroupComponent,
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
import { DeliveredReviewExtras } from '../delivered-review-extras/delivered-review-extras';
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

/** L'état du bon à l'ouverture : aucun geste, rien à ramener. */
const STATE: DeliveredReviewStateView = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  noteNumber: 'BL-1',
  lines: [],
  noteGestures: [],
  movableGestureOrders: [],
};

/** Le même aperçu, `offered` pièces offertes restant sur chaque article. */
function withOfferedLeft(offered: number): DeliveredReviewPreviewView {
  if (POSSIBLE.kind !== 'possible' || POSSIBLE.figures === undefined) {
    return POSSIBLE;
  }
  const lines = POSSIBLE.figures.lines.map((line) => ({ ...line, offeredQuantity: offered }));
  return { ...POSSIBLE, figures: { ...POSSIBLE.figures, lines } };
}

/** Le même remplacement, dont 2 des 6 remplaçants remplacent des articles offerts. */
function withOfferedReplacement(): DeliveredReviewPreviewView {
  const line = {
    sku: 'CER-1',
    productName: 'Pain aux céréales',
    saleUnit: 'piece',
    quantity: 4,
    unitPriceMillicents: 100_000,
    vatRate: 5.5,
    lineTotalCents: 400,
  } as const;
  return WITH_REPLACEMENT.kind !== 'possible'
    ? WITH_REPLACEMENT
    : {
        ...WITH_REPLACEMENT,
        supplementLines: [
          line,
          { ...line, quantity: 2, unitPriceMillicents: 0, lineTotalCents: 0, gift: true },
        ],
      };
}

interface Setup {
  readonly state?: Partial<DeliveredReviewStateView>;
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
        state: () => Promise.resolve({ ...STATE, ...setup.state }),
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

  it('la synthèse dit la part offerte d’un remplaçant, lue sur le complément', async () => {
    const { page, flush } = await render({
      draft: DRAFT,
      preview: () => Promise.resolve(withOfferedReplacement()),
    });
    await flush();
    expect(text(page, '[data-review-change]')).toContain(
      'remplacés par 6 pains aux céréales (4 payés, 2 offerts)',
    );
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
    const OFFERED = {
      sku: 'CRO-1',
      quantity: 10,
      mode: 'offered',
      value: null,
      reasonCode: 'damaged_goods',
      reasonNote: '',
      chainUnitMillicents: 170_616,
      unitPriceMillicents: 0,
    } as const;
    const SENT = {
      sku: 'CRO-1',
      quantity: 10,
      mode: 'offered',
      value: null,
      reasonCode: 'damaged_goods',
      reasonNote: '',
    };
    const MOVABLE = {
      orderId: 'ord_788',
      orderNumber: 'ORD-788',
      totalHtCents: 1_234,
      totalCents: 1_302,
      gestures: [OFFERED],
      refusal: null,
    };
    const PREVIEW: DeliveredReviewPreviewView = {
      ...POSSIBLE,
      seen: {
        ...POSSIBLE.seen,
        movedGestureOrders: [
          { orderId: 'ord_788', orderNumber: 'ORD-788', totalHtCents: 1_234, totalCents: 1_302 },
        ],
      },
      figures: {
        ...POSSIBLE.figures!,
        gestureCents: -285,
        lines: [
          {
            ...POSSIBLE.figures!.lines[0]!,
            sku: 'CRO-1',
            productName: 'Croissant',
            deliveredQuantity: 37,
            orderPriceQuantity: 26,
            noteGestures: [{ ...OFFERED, amountCents: 0 }],
          },
        ],
      },
    };
    const click = (page: HTMLElement, selector: string): void =>
      page.querySelector<HTMLButtonElement>(selector)?.click();

    it('avec le droit, l’icône ouvre un geste, et la synthèse dit la somme du serveur', async () => {
      const { page, fixture, flush, previews } = await render({
        granted: [GESTURE_RIGHT],
        preview: () => Promise.resolve(PREVIEW),
      });
      click(page, '[data-review-line="CRO-1"] [data-review-gesture-open] button');
      await flush();
      expect(page.querySelector('[data-review-gestures="CRO-1"]')).not.toBeNull();
      // Sans motif, le geste ne part pas encore à l'aperçu, et le pied dit pourquoi.
      expect(previews).toHaveLength(0);
      expect(text(page, '[data-review-blocker]')).toContain('Complétez le geste commercial');
      instance<FoldListboxComponent<string>>(
        fixture,
        '[data-review-gesture-reason]',
      ).selectionChange.emit('damaged_goods');
      await flush();
      expect(previews.at(-1)?.noteGestures).toEqual([{ ...SENT, quantity: 1 }]);
      expect(previews.at(-1)).not.toHaveProperty('gestures');
      expect(text(page, '[data-review-gesture-total]')).toContain('Gestes commerciaux');
      expect(text(page, '[data-review-gesture-total]')).toMatch(/−2,85\s€ HT/u);
      expect(text(page, '[data-review-departed]')).toBe(
        '37 partis : 26 au prix normal, 10 offerts',
      );
    });

    it('les gestes en place s’ouvrent avec le bon ; retirer le dernier envoie un tableau vide', async () => {
      const { page, flush, previews, saves } = await render({
        granted: [GESTURE_RIGHT],
        state: { noteGestures: [OFFERED] },
      });
      expect(text(page, '[data-review-gesture-origin]')).toContain('déjà sur le bon');
      expect(text(page, '[data-review-departed]')).toBe('40 partis, dont 10 offerts');
      // Ouvrir n'écrit rien et ne demande aucun aperçu.
      expect(previews).toHaveLength(0);
      expect(saves).toHaveLength(0);
      click(page, '[data-review-gesture-remove]');
      await flush();
      expect(previews.at(-1)).toHaveProperty('noteGestures', []);
      expect(saves.at(-1)?.payload).toEqual({ noteGestures: [] });
    });

    it('sans le droit : les gestes se lisent, sans bouton, et l’envoi les tait', async () => {
      const { page, fixture, flush, previews } = await render({
        state: { noteGestures: [OFFERED], movableGestureOrders: [MOVABLE] },
      });
      expect(text(page, '[data-review-gesture-label]')).toBe('10 offerts');
      for (const action of ['open', 'add', 'edit', 'remove']) {
        expect(page.querySelector(`[data-review-gesture-${action}]`)).toBeNull();
      }
      expect(page.querySelector('[data-review-movable="ord_788"]')).not.toBeNull();
      expect(page.querySelector('[data-review-bring-back]')).toBeNull();
      await setDelivered(fixture, 1, 26);
      await flush();
      expect(previews.at(-1)?.corrections).toHaveLength(1);
      expect(previews.at(-1)).not.toHaveProperty('noteGestures');
    });

    it('sans le droit, les gestes d’un collègue au brouillon retiennent la validation et restent rangés', async () => {
      const { page, fixture, flush, previews, saves } = await render({
        state: { noteGestures: [OFFERED] },
        draft: {
          ...DRAFT,
          payload: {
            noteGestures: [],
            movedGestureOrders: ['ord_parti'],
            reasonCode: 'other',
            reason: 'x',
          },
        },
      });
      expect(text(page, '[data-review-held-gestures]')).toContain(
        'demandez à quelqu’un qui en a le droit de le valider, ou abandonnez le brouillon',
      );
      expect(text(page, '[data-review-gesture-label]')).toBe('10 offerts');
      await setDelivered(fixture, 1, 26);
      await flush();
      expect(previews.at(-1)).not.toHaveProperty('noteGestures');
      // Recopié tel quel, même une commande que le bon n'offre plus de ramener.
      expect(saves.at(-1)?.payload).toMatchObject({
        corrections: [{ sku: 'PAC-1', delivered: 26 }],
        noteGestures: [],
        movedGestureOrders: ['ord_parti'],
      });
      expect(page.querySelector<HTMLButtonElement>('[data-review-submit]')?.disabled).toBe(true);
      expect(text(page, '[data-review-blocker]')).toContain('vous ne pouvez pas le valider');
    });

    it('sans le droit, le verrou du prix d’origine ne libère pas la validation', async () => {
      const { page, fixture, flush, saves } = await render({
        state: { noteGestures: [OFFERED] },
        draft: { ...DRAFT, payload: { noteGestures: [] } },
        preview: () =>
          Promise.resolve({ kind: 'refused', code: ORIGINAL_PRICE_LOCKED, message: 'Base figée.' }),
      });
      await setDelivered(fixture, 1, 26);
      await flush();
      expect(page.querySelector('[data-review-locked]')).not.toBeNull();
      expect(page.querySelector('[data-review-held-gestures]')).not.toBeNull();
      expect(saves.at(-1)?.payload).toEqual({ noteGestures: [] });
    });

    it('que des gestes : pas de motif commun, et l’envoi dit « Geste commercial »', async () => {
      const { page, flush, proposed, saves } = await render({
        granted: [GESTURE_RIGHT],
        state: { noteGestures: [OFFERED] },
      });
      expect(page.querySelector('[data-review-reason-section]')).not.toBeNull();
      click(page, '[data-review-gesture-remove]');
      await flush();
      expect(page.querySelector('[data-review-reason-section]')).toBeNull();
      expect(page.querySelector('[data-review-blocker]')).toBeNull();
      click(page, '[data-review-submit]');
      await flush();
      expect(proposed[0]?.payload).toMatchObject({
        noteGestures: [],
        reasonCode: 'other',
        reason: 'Geste commercial',
      });
      // Le motif automatique n'est pas une saisie : le brouillon ne le connaît pas.
      expect(saves.map((save) => save.payload)).toEqual([{ noteGestures: [] }]);
    });

    it('une reprise seule nomme sa commande ; un livré changé rend le motif, vide et obligatoire', async () => {
      const { page, fixture, flush, proposed } = await render({
        granted: [GESTURE_RIGHT],
        state: { movableGestureOrders: [MOVABLE] },
        preview: () => Promise.resolve(PREVIEW),
      });
      click(page, '[data-review-bring-back]');
      await flush();
      expect(page.querySelector('[data-review-reason-section]')).toBeNull();
      await setDelivered(fixture, 1, 26);
      await flush();
      expect(
        instance<FoldListboxComponent<string>>(fixture, '[data-review-reason-code]').value(),
      ).toBeNull();
      expect(page.querySelector<HTMLInputElement>('[data-review-reason] input')?.value).toBe('');
      expect(text(page, '[data-review-blocker]')).toContain('Choisissez un motif');
      expect(page.querySelector<HTMLButtonElement>('[data-review-submit]')?.disabled).toBe(true);
      await setDelivered(fixture, 1, 30);
      await flush();
      click(page, '[data-review-submit]');
      await flush();
      expect(proposed[0]?.payload).toMatchObject({
        movedGestureOrders: ['ord_788'],
        reasonCode: 'other',
        reason: 'Geste commercial ramené de ORD-788',
      });
    });

    it('ramener : le livré rendu et les deux commandes viennent du serveur ; laisser défait tout', async () => {
      const { page, fixture, flush, previews } = await render({
        granted: [GESTURE_RIGHT],
        state: { movableGestureOrders: [MOVABLE] },
        preview: () => Promise.resolve(PREVIEW),
      });
      click(page, '[data-review-bring-back]');
      await flush();
      expect(previews.at(-1)).toMatchObject({
        corrections: [],
        movedGestureOrders: ['ord_788'],
      });
      expect(previews.at(-1)).not.toHaveProperty('noteGestures');
      expect(text(page, '[data-review-gesture-origin]')).toContain('repris d’ORD-788');
      const stepper = instance<FoldNumberInputComponent>(fixture, '[data-review-delivered]');
      expect(stepper.value()).toBe(37);
      expect(stepper.disabled()).toBe(true);
      expect(text(page, '[data-review-moved-before]')).toMatch(
        /dont ORD-788, ramenée ici ?12,34\s€/u,
      );
      click(page, '[data-review-leave]');
      await flush();
      expect(page.querySelector('[data-review-gestures]')).toBeNull();
      expect(text(page, '[data-review-no-change]')).toContain('Aucun changement');
    });

    /**
     * Régression : 10 tapé puis « Pourcentage » cliqué avant un rendu, la seconde
     * sortie repartait de l'entrée périmée et le nombre revenait à 1.
     */
    it('deux saisies sans rendu entre elles sont gardées : nombre puis forme, puis « Terminé »', async () => {
      const { page, fixture, flush, previews } = await render({
        granted: [GESTURE_RIGHT],
        state: { noteGestures: [OFFERED] },
      });
      click(page, '[data-review-gesture-add]');
      await flush();
      const quantity = () =>
        instance<FoldNumberInputComponent>(fixture, '[data-review-gesture-quantity]');
      quantity().value.set(12);
      instance<FoldChoiceGroupComponent>(fixture, '[data-review-gesture-mode]').value.set(
        'percent',
      );
      instance<FoldListboxComponent<string>>(
        fixture,
        '[data-review-gesture-reason]',
      ).selectionChange.emit('goodwill');
      await flush();
      instance<FoldNumberInputComponent>(fixture, '[data-review-gesture-percent]').value.set(50);
      click(page, '[data-review-gesture-done]');
      await flush();
      expect(page.querySelector('app-delivered-review-gesture')).toBeNull();
      expect(previews.at(-1)?.noteGestures?.[1]).toEqual({
        ...SENT,
        quantity: 12,
        mode: 'percent',
        value: 5_000,
        reasonCode: 'goodwill',
      });
      click(page, '[data-review-gesture="2"] [data-review-gesture-edit]');
      await flush();
      quantity().value.set(14);
      click(page, '[data-review-gesture-done]');
      await flush();
      expect(previews.at(-1)?.noteGestures?.[1]?.quantity).toBe(14);
    });

    it('parti puis geste, parti puis remplacement, quantité puis article en plus : rien ne se perd', async () => {
      const { page, fixture, flush, saves } = await render({ granted: [GESTURE_RIGHT] });
      const delivered = (at: number) =>
        instance<FoldNumberInputComponent>(fixture, '[data-review-delivered]', at);
      delivered(0).value.set(35);
      click(page, '[data-review-line="CRO-1"] [data-review-gesture-open] button');
      delivered(1).value.set(26);
      click(page, '[data-review-line="PAC-1"] [data-review-replace] button');
      click(page, '[data-review-extra-add]');
      await flush();
      const extras = instance<DeliveredReviewExtras>(fixture, 'app-delivered-review-extras');
      const { key } = extras.extras()[0]!;
      extras.extraChange.emit({ key, patch: { quantity: 4 } });
      extras.extraChange.emit({ key, patch: { sku: 'CER-1' } });
      await flush();
      expect(saves.at(-1)?.payload).toMatchObject({
        corrections: [
          { sku: 'CRO-1', delivered: 35 },
          { sku: 'PAC-1', delivered: 26 },
        ],
        noteGestures: [{ sku: 'CRO-1', quantity: 1 }],
        replacements: [{ replacedSku: 'PAC-1' }],
        extras: [{ sku: 'CER-1', quantity: 4 }],
      });
    });

    it('un refus se redit sous la ligne qu’il nomme, et elle seule', async () => {
      const message =
        'La limite de prix permet au plus −35 % sur « Croissant » : réduisez le geste.';
      const { page, flush } = await render({
        granted: [GESTURE_RIGHT],
        state: { noteGestures: [OFFERED, { ...OFFERED, sku: 'PAC-1' }] },
        preview: () =>
          Promise.resolve({
            kind: 'refused',
            code: 'delivery_notes.gesture.below_price_limit',
            message,
          }),
      });
      click(page, '[data-review-line="PAC-1"] [data-review-gesture-remove]');
      await flush();
      expect(text(page, '[data-review-line="CRO-1"] [data-review-gesture-refused]')).toBe(message);
      expect(page.querySelectorAll('[data-review-gesture-refused]')).toHaveLength(1);
      expect(text(page, '[data-review-simulation] [data-review-refused]')).toBe(message);
    });
  });

  it('le même article payé et offert : « 30 dont 3 offerts », puis la part de l’aperçu', async () => {
    const { page, fixture, flush } = await render({
      state: {
        lines: [
          {
            sku: 'PAC-1',
            productName: 'Pain au chocolat',
            saleUnit: 'piece',
            orderedQuantity: 30,
            orderedOfferedQuantity: 3,
            deliveredQuantity: 30,
            offeredQuantity: 3,
            unitPriceMillicents: 145_000,
          },
        ],
      },
      preview: () => Promise.resolve(withOfferedLeft(1)),
    });
    const line = (sku: string): string => `[data-review-line="${sku}"]`;
    expect(text(page, `${line('PAC-1')} [data-review-ordered]`).trim()).toBe('30 dont 3 offerts');
    expect(text(page, `${line('PAC-1')} [data-review-departed-offered]`)).toBe('dont 3 offerts');
    // L'article seulement payé ne dit rien de plus.
    expect(text(page, `${line('CRO-1')} [data-review-ordered]`).trim()).toBe('40');
    expect(page.querySelector(`${line('CRO-1')} [data-review-departed-offered]`)).toBeNull();

    await setDelivered(fixture, 1, 26);
    await flush();
    expect(text(page, `${line('PAC-1')} [data-review-departed-offered]`)).toBe('dont 1 offert');
  });
});
