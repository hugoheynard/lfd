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
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelHostComponent,
  FoldPanelHostService,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { DeliveredReviewService } from '../../../comptabilite/delivered-review.service';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import type { HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { DeliveredReviewDialog, ORIGINAL_PRICE_LOCKED } from './delivered-review-dialog';

/**
 * Ce que ces cas tiennent : le panneau ne se ferme ni par Échap ni par un
 * clic à côté ; la saisie s'enregistre au brouillon après une pause, et
 * l'en-tête le dit ; un brouillon rouvert reprend tout ; l'aperçu suit la
 * saisie ; « Appliquer la correction » envoie le `seen` affiché et le motif
 * commun ; le verrou du prix d'origine grise le livré.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

const NOTE: HandedOverNote = {
  noteNumber: 'BL-1',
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
};

const DRAFT: DeliveredReviewDraftView = {
  id: 'draft_1',
  revision: 2,
  payload: {
    corrections: [{ sku: 'PAC-1', delivered: 26 }],
    replacements: [
      {
        replacedSku: 'CRO-1',
        replacedQuantity: 6,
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

interface Setup {
  readonly fourEyes?: boolean;
  readonly preview?: () => Promise<DeliveredReviewPreviewView>;
  readonly draft?: DeliveredReviewDraftView | null;
  /** Un brouillon vivant de « Corriger le livré ». */
  readonly oldCorrection?: boolean;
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
          return Promise.resolve({ id: 'draft_9', revision: payload.revision + 1 });
        },
        abandonDraft: () => Promise.resolve(),
      },
    },
    { provide: AdminCatalogService, useValue: { list: () => Promise.resolve(CATALOG) } },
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

  it('montre chaque article du bon, son commandé et son écart', async () => {
    const { page, fixture } = await render();
    expect(page.querySelectorAll('[data-review-line]')).toHaveLength(2);
    await setDelivered(fixture, 1, 26);
    expect(
      page.querySelector('[data-review-line="PAC-1"] [data-review-gap]')?.textContent,
    ).toContain('−4');
  });

  it('une ligne corrigée dit son effet, et le récapitulatif ce que le client paiera, lus à l’aperçu', async () => {
    const { page, fixture, flush } = await render();
    await setDelivered(fixture, 1, 26);
    await flush();
    const text = (selector: string): string =>
      (page.querySelector(selector)?.textContent ?? '').replace(/\s+/gu, ' ');
    expect(text('[data-review-line="PAC-1"] [data-review-line-effect]')).toContain(
      '4 non partis : le client paiera 5,80 € de moins.',
    );
    expect(text('[data-review-recap-amount]')).toContain('5,80');
    expect(text('[data-review-pays]')).toContain('Le client paiera 10,00 € de moins.');
  });

  it('enregistre la saisie au brouillon après une pause, et l’en-tête le dit', async () => {
    const { fixture, flush, saves, page } = await render();
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(saves.at(-1)?.payload.corrections).toEqual([{ sku: 'PAC-1', delivered: 26 }]);
    expect(page.querySelector('fold-panel-header')?.textContent).toContain(
      'Brouillon enregistré à',
    );
  });

  it('reprend un brouillon rouvert : livré, remplacement et prix', async () => {
    const { page, flush, previews } = await render({ draft: DRAFT });
    await flush();
    expect(page.querySelector('[data-review-replacement="CRO-1"]')).not.toBeNull();
    expect(previews.at(-1)).toMatchObject({
      corrections: [{ sku: 'PAC-1', delivered: 26 }],
      replacements: [{ replacedSku: 'CRO-1', replacedQuantity: 6, replacementSku: 'CER-1' }],
      replacementPricing: 'as_ordered',
    });
  });

  it('un article d’origine laissé : la ligne garde son livré, le prix est celui du remplaçant, sans choix', async () => {
    const [replacement] = DRAFT.payload.replacements ?? [];
    const { page, flush, previews } = await render({
      draft: {
        ...DRAFT,
        payload: {
          replacements: [{ ...replacement, originalKept: true }],
          reasonCode: 'shortfall_not_declared',
        },
      },
    });
    await flush();
    expect(page.querySelector('[data-review-pricing]')).toBeNull();
    expect(page.querySelector('[data-review-kept-pricing]')?.textContent).toContain(
      'resté chez le client',
    );
    expect(previews.at(-1)).toMatchObject({
      corrections: [],
      replacements: [{ replacedSku: 'CRO-1', originalKept: true }],
      replacementPricing: 'replacement',
    });
  });

  it('« Appliquer la correction » envoie le seen affiché et ferme sur « appliquée »', async () => {
    const { fixture, flush, page, proposed, closed } = await render({ fourEyes: false });
    await setDelivered(fixture, 1, 26);
    await chooseReason(fixture);
    await flush();
    const submit = page.querySelector<HTMLButtonElement>('[data-review-submit]');
    expect(submit?.textContent).toContain('Appliquer la correction');
    submit?.click();
    await flush();
    expect(proposed[0]?.payload).toMatchObject({
      corrections: [{ sku: 'PAC-1', delivered: 26, reason: null }],
      reasonCode: 'shortfall_not_declared',
      seen: POSSIBLE.kind === 'possible' ? POSSIBLE.seen : null,
    });
    expect(closed).toEqual(['applied']);
  });

  it('le verrou du prix d’origine grise le livré et dit la phrase du serveur', async () => {
    const message =
      'Ce bon porte un remplacement facturé au prix commandé : sa base ne bouge plus.';
    const { fixture, flush, page } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: ORIGINAL_PRICE_LOCKED, message }),
    });
    await setDelivered(fixture, 1, 26);
    await flush();
    expect(page.querySelector('[data-review-locked]')?.textContent).toContain(message);
    expect(
      instance<FoldNumberInputComponent>(fixture, '[data-review-delivered]', 1).disabled(),
    ).toBe(true);
    expect(page.querySelector<HTMLButtonElement>('[data-review-extra-add]')?.disabled).toBe(false);
  });

  it('sans brouillon de revue, reprend l’ancien brouillon, le dit, et le clôt à l’envoi', async () => {
    const { flush, page, proposed, saves } = await render({ oldCorrection: true });
    expect(page.querySelector('[data-review-taken-over]')?.textContent).toContain(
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
});
