import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  AdjustmentDraftView,
  DeliveredCorrectionPreviewView,
  DeliveredQuantitiesPayload,
  ProposeDeliveredCorrectionPayload,
} from '@lfd/contracts';
import type {
  DeliveredCorrectionDraftPayload,
  SaveDeliveredCorrectionDraftPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import { correctablePreview } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import type { HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { DeliveredCorrectionDialog } from './delivered-correction-dialog';

/**
 * Ce que ces cas tiennent : chaque article pré-rempli au bon remis ; le
 * brouillon qui ne range que les écarts (un champ vidé est `null`), jamais
 * écrit à l'ouverture, relu et rejoué sur le bon — un bon changé le dit, un
 * article disparu est nommé, une quantité devenue trop haute reste saisie et
 * retient la simulation —, « Repartir du bon », un 409 qui recharge ;
 * l'aperçu relu sous la saisie après une pause, sans bouton ; « Proposer »
 * grisé tant qu'il se recalcule, qu'il est refusé ou que le motif manque, qui
 * envoie le `seen` affiché et le brouillon sous une clé gardée au réessai.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

const NOTE: HandedOverNote = {
  noteNumber: 'CMD-2026-0042-1',
  articles: [
    { sku: 'VIE-001-1', productName: 'Croissant', saleUnit: 'piece', ordered: 5, handedOver: 5 },
    { sku: 'SAU-001-1', productName: 'Saumon', saleUnit: 'weight', ordered: 500, handedOver: 500 },
  ],
};

type DraftView = AdjustmentDraftView<DeliveredCorrectionDraftPayload>;

const DRAFT: DraftView = {
  id: 'draft_1',
  revision: 3,
  payload: { changes: [{ sku: 'VIE-001-1', quantity: 2 }], reasonCode: 'shortfall_not_declared' },
  noteChanged: false,
  updatedAt: '2026-11-30T13:32:00.000Z',
  updatedByStaffId: 'stf_1',
};

interface Setup {
  /** La validation à quatre yeux ; allumée par défaut, comme une ligne absente. */
  readonly fourEyes?: boolean;
  readonly refuseCode?: string;
  readonly note?: () => Promise<HandedOverNote>;
  readonly preview?: () => Promise<DeliveredCorrectionPreviewView>;
  readonly refusePropose?: string;
  readonly draft?: () => Promise<{ draft: DraftView | null }>;
  readonly save?: () => Promise<{ id: string; revision: number }>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function render(setup: Setup = {}) {
  const previews: DeliveredQuantitiesPayload[] = [];
  const proposed: { orderId: string; payload: ProposeDeliveredCorrectionPayload; key: string }[] =
    [];
  const saves: SaveDeliveredCorrectionDraftPayload[] = [];
  const draftReads: number[] = [];
  const abandons: string[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [DeliveredCorrectionDialog],
    providers: [
      { provide: ADJUSTMENT_PAUSES, useValue: { previewMs: 1, draftMs: 2 } },
      {
        provide: HandedOverNoteService,
        useValue: { read: () => (setup.note === undefined ? Promise.resolve(NOTE) : setup.note()) },
      },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          previewDeliveredCorrection: (_orderId: string, departing: DeliveredQuantitiesPayload) => {
            previews.push(departing);
            return setup.preview === undefined
              ? Promise.resolve(correctablePreview())
              : setup.preview();
          },
          adjustmentFourEyes: () => Promise.resolve({ enabled: setup.fourEyes ?? true }),
          proposeDeliveredCorrection: (
            orderId: string,
            payload: ProposeDeliveredCorrectionPayload,
            key: string,
          ) => {
            proposed.push({ orderId, payload, key });
            return setup.refusePropose === undefined
              ? Promise.resolve({ id: 'prop_1', applied: setup.fourEyes === false, approval: null })
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { code: setup.refuseCode ?? 'x', message: setup.refusePropose },
                  }),
                );
          },
          deliveredCorrectionDraft: () => {
            draftReads.push(draftReads.length);
            return setup.draft === undefined ? Promise.resolve({ draft: null }) : setup.draft();
          },
          saveDeliveredCorrectionDraft: (
            _orderId: string,
            payload: SaveDeliveredCorrectionDraftPayload,
          ) => {
            saves.push(payload);
            return setup.save === undefined
              ? Promise.resolve({ id: 'draft_9', revision: payload.revision + 1 })
              : setup.save();
          },
          abandonDeliveredCorrectionDraft: (orderId: string) => {
            abandons.push(orderId);
            return Promise.resolve();
          },
        },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  const fixture = TestBed.createComponent(DeliveredCorrectionDialog);
  fixture.componentRef.setInput('data', DATA);
  const page = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  /** Laisse passer les pauses, les lectures et les enregistrements. */
  const flush = async (): Promise<void> => {
    for (let round = 0; round < 4; round += 1) {
      await settle();
      await wait(10);
    }
    await settle();
  };
  const click = async (selector: string): Promise<void> => {
    page.querySelector<HTMLButtonElement>(selector)?.click();
    await flush();
  };
  await flush();
  return {
    fixture,
    page,
    previews,
    proposed,
    saves,
    draftReads,
    abandons,
    closed,
    settle,
    flush,
    click,
  };
}

type Fixture = ComponentFixture<DeliveredCorrectionDialog>;

function quantityField(fixture: Fixture, sku: string): FoldNumberInputComponent {
  return fixture.debugElement.query(By.css(`[data-delivered-quantity="${sku}"]`))
    .componentInstance as FoldNumberInputComponent;
}

async function setQuantity(
  fixture: Fixture,
  flush: () => Promise<void>,
  sku: string,
  quantity: number | null,
): Promise<void> {
  quantityField(fixture, sku).value.set(quantity);
  await flush();
}

function reasonCode(fixture: Fixture): FoldListboxComponent<string> {
  return fixture.debugElement.query(By.css('[data-delivered-reason-code]'))
    .componentInstance as FoldListboxComponent<string>;
}

async function chooseReason(fixture: Fixture, flush: () => Promise<void>): Promise<void> {
  reasonCode(fixture).selectionChange.emit('shortfall_not_declared');
  await flush();
}

const submit = (page: HTMLElement): HTMLButtonElement | null =>
  page.querySelector<HTMLButtonElement>('[data-delivered-submit]');

const text = (page: HTMLElement, selector: string): string | undefined =>
  page.querySelector(selector)?.textContent?.trim();

const DEPARTING_3 = [
  { sku: 'VIE-001-1', quantity: 3 },
  { sku: 'SAU-001-1', quantity: 500 },
];

describe('DeliveredCorrectionDialog — la saisie et son brouillon', () => {
  it('ouvrir pré-remplit au bon remis, et n’écrit ni ne simule rien', async () => {
    const { fixture, page, previews, saves, draftReads } = await render();

    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(5);
    expect(quantityField(fixture, 'SAU-001-1').value()).toBe(500);
    expect(quantityField(fixture, 'SAU-001-1').label()).toBe('Saumon, en grammes');
    expect(text(page, '[data-delivered-intro]')).toContain(
      'pré-rempli au bon remis CMD-2026-0042-1',
    );
    expect(draftReads).toHaveLength(1);
    expect(saves).toEqual([]);
    expect(previews).toEqual([]);
    expect(text(page, '[data-delivered-draft-status]')).toBe('');
    expect(page.querySelector('[data-delivered-abandon-draft]')).toBeNull();
    expect(page.querySelector('[data-delivered-read-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('le brouillon ne range que les écarts, et un champ vidé y est `null`', async () => {
    const { fixture, saves, flush } = await render();

    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await setQuantity(fixture, flush, 'SAU-001-1', null);

    expect(saves.at(-1)).toEqual({
      revision: saves.length - 1,
      payload: {
        changes: [
          { sku: 'VIE-001-1', quantity: 3 },
          { sku: 'SAU-001-1', quantity: null },
        ],
      },
    });
  });

  it('un brouillon vidé s’enregistre vide : la prochaine ouverture ne rétablit rien', async () => {
    const { fixture, saves, flush } = await render({
      draft: () =>
        Promise.resolve({
          draft: { ...DRAFT, payload: { changes: [{ sku: 'VIE-001-1', quantity: 2 }] } },
        }),
    });

    await setQuantity(fixture, flush, 'VIE-001-1', 5);

    expect(saves).toEqual([{ revision: 3, payload: { changes: [] } }]);
  });

  it('à l’ouverture, le brouillon rejoue ses écarts sur le bon et son motif', async () => {
    const { fixture, page, saves, previews } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(2);
    expect(quantityField(fixture, 'SAU-001-1').value()).toBe(500);
    expect(reasonCode(fixture).value()).toBe('shortfall_not_declared');
    expect(text(page, '[data-delivered-draft-status]')).toMatch(
      /^Brouillon enregistré à \d\d:\d\d$/,
    );
    expect(page.querySelector('[data-delivered-note-changed]')).toBeNull();
    expect(saves).toEqual([]);
    expect(previews).toEqual([
      [
        { sku: 'VIE-001-1', quantity: 2 },
        { sku: 'SAU-001-1', quantity: 500 },
      ],
    ]);
  });

  it('un bon changé : bandeau, article disparu nommé, quantité trop haute gardée sans simulation', async () => {
    const { fixture, page, previews, saves } = await render({
      draft: () =>
        Promise.resolve({
          draft: {
            ...DRAFT,
            noteChanged: true,
            payload: {
              changes: [
                { sku: 'PAI-002-1', quantity: 3 },
                { sku: 'VIE-001-1', quantity: 7 },
              ],
            },
          },
        }),
    });

    expect(text(page, '[data-delivered-note-changed]')).toContain(
      'Le bon a changé depuis ce brouillon',
    );
    expect(text(page, '[data-delivered-dropped]')).toBe(
      'PAI-002-1 n’est plus sur le bon : son écart est retiré.',
    );
    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(7);
    expect(page.querySelector('[data-delivered-quantity="VIE-001-1"]')?.textContent).toContain(
      'Au-delà du commandé (5) : la simulation attend.',
    );
    expect(previews).toEqual([]);
    expect(submit(page)?.disabled).toBe(true);
    expect(saves).toEqual([]);
  });

  it('« Repartir du bon » abandonne le brouillon et pré-remplit au bon', async () => {
    const { fixture, page, abandons, saves, click } = await render({
      draft: () => Promise.resolve({ draft: { ...DRAFT, noteChanged: true } }),
    });

    await click('[data-delivered-restart]');

    expect(abandons).toEqual(['ord_1']);
    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(5);
    expect(reasonCode(fixture).value()).toBeNull();
    expect(page.querySelector('[data-delivered-note-changed]')).toBeNull();
    expect(page.querySelector('[data-delivered-abandon-draft]')).toBeNull();
    expect(saves).toEqual([]);
  });

  it('« Abandonner le brouillon » repart du bon', async () => {
    const { fixture, abandons, click } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    await click('[data-delivered-abandon-draft]');

    expect(abandons).toEqual(['ord_1']);
    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(5);
  });

  it('un 409 à l’enregistrement recharge le brouillon du collègue et le dit', async () => {
    const colleague: DraftView = {
      ...DRAFT,
      revision: 5,
      payload: { changes: [{ sku: 'SAU-001-1', quantity: 450 }] },
    };
    const reads = [DRAFT, colleague];
    const { fixture, page, draftReads, flush } = await render({
      draft: () => Promise.resolve({ draft: reads.shift() ?? colleague }),
      save: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Un collègue a modifié ce brouillon : il est rechargé.' },
          }),
        ),
    });

    await setQuantity(fixture, flush, 'VIE-001-1', 4);

    expect(draftReads).toHaveLength(2);
    expect(text(page, '[data-delivered-draft-error]')).toBe(
      'Un collègue a modifié ce brouillon : il est rechargé.',
    );
    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(5);
    expect(quantityField(fixture, 'SAU-001-1').value()).toBe(450);
  });

  it('un bon remis illisible se dit, avec « Réessayer », et le brouillon n’est pas lu', async () => {
    const { page, draftReads } = await render({
      note: () =>
        Promise.reject(new HttpErrorResponse({ status: 403, error: { message: 'Accès refusé.' } })),
    });

    expect(page.querySelector('fold-empty-state')?.textContent).toContain('Accès refusé.');
    expect(page.querySelector('[data-delivered-quantity]')).toBeNull();
    expect(draftReads).toEqual([]);
  });
});

describe('DeliveredCorrectionDialog — la simulation et « Proposer »', () => {
  it('suit la saisie sans bouton : le bon remis et le bon corrigé, puis le motif ouvre « Proposer »', async () => {
    const { fixture, page, previews, flush } = await render();

    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(previews).toEqual([DEPARTING_3]);
    expect(text(page, '[data-delivered-preview]')).toContain('Croissant');
    expect(text(page, '[data-delivered-before]')).toBe(`${euros(4_250)} TTC`);
    expect(text(page, '[data-delivered-after]')).toBe(`${euros(2_550)} TTC`);
    expect(text(page, '[data-delivered-guard]')).toContain(
      'Le bon remis prendra une nouvelle version',
    );
    expect(submit(page)?.disabled).toBe(true);

    await chooseReason(fixture, flush);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('une commande offerte : ni facturable ni facture, la valeur offerte avant et après', async () => {
    const { fixture, page, flush } = await render({
      preview: () =>
        Promise.resolve(
          correctablePreview({
            seen: { billableBeforeCents: 0, billableAfterCents: 0 },
            withoutMoney: { regime: 'offered', valueBeforeCents: 4_250, valueAfterCents: 2_550 },
          }),
        ),
    });

    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(page.querySelector('[data-delivered-before]')).toBeNull();
    expect(text(page, '[data-without-money-before]')).toBe(`${euros(4_250)} TTC`);
    expect(text(page, '[data-without-money-after]')).toBe(`${euros(2_550)} TTC`);
    expect(text(page, '[data-delivered-guard]')).toContain('rien n’est facturé ni encaissé');
    expect(text(page, '[data-delivered-guard]')).not.toContain('facture suivra');
    await chooseReason(fixture, flush);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('une commande interne : le récapitulatif du restaurant sera à réémettre', async () => {
    const { fixture, page, flush } = await render({
      preview: () =>
        Promise.resolve(
          correctablePreview({
            seen: { billableBeforeCents: 0, billableAfterCents: 0 },
            withoutMoney: { regime: 'in_house', valueBeforeCents: 4_250, valueAfterCents: 2_550 },
          }),
        ),
    });

    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(text(page, '[data-delivered-without-money]')).toContain(
      'le récapitulatif du restaurant sera à réémettre',
    );
  });

  it('une saisie changée cache l’aperçu et grise « Proposer » jusqu’à la relecture', async () => {
    const { fixture, page, previews, settle, flush } = await render();
    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await chooseReason(fixture, flush);
    expect(submit(page)?.disabled).toBe(false);

    quantityField(fixture, 'VIE-001-1').value.set(2);
    await settle();

    expect(page.querySelector('[data-delivered-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
    await flush();
    expect(previews).toHaveLength(2);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('pendant le recalcul, « Proposer » est grisé, et une réponse arrivée après un changement est jetée', async () => {
    const releases: ((view: DeliveredCorrectionPreviewView) => void)[] = [];
    const { fixture, page, flush } = await render({
      preview: () => new Promise((resolve) => releases.push(resolve)),
    });
    await chooseReason(fixture, flush);
    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(page.querySelector('[data-delivered-simulating]')).not.toBeNull();
    expect(submit(page)?.disabled).toBe(true);

    await setQuantity(fixture, flush, 'VIE-001-1', 2);
    releases[0]?.(correctablePreview());
    await flush();
    expect(page.querySelector('[data-delivered-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);

    releases[1]?.(correctablePreview());
    await flush();
    expect(submit(page)?.disabled).toBe(false);
  });

  it('un refus s’affiche tel quel, et « Proposer » reste grisé', async () => {
    const refusal = 'Rien ne change par rapport au bon remis.';
    const { fixture, page, flush } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await chooseReason(fixture, flush);
    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(text(page, '[data-delivered-refused]')).toBe(refusal);
    expect(page.querySelector('[data-delivered-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('un aperçu refusé en 400 se dit avec la phrase du serveur', async () => {
    const { fixture, page, flush } = await render({
      preview: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 400,
            error: { message: 'Le livré dépasse la commande pour VIE-001-1.' },
          }),
        ),
    });

    await setQuantity(fixture, flush, 'VIE-001-1', 3);

    expect(text(page, '[data-delivered-preview-error]')).toContain(
      'Le livré dépasse la commande pour VIE-001-1.',
    );
  });

  it('un livré au-delà de la commande ne se simule pas', async () => {
    const { fixture, page, previews, flush } = await render();

    await setQuantity(fixture, flush, 'VIE-001-1', 6);

    expect(previews).toEqual([]);
    expect(page.querySelector('[data-delivered-simulating]')).toBeNull();
  });

  it('« Proposer » envoie le `seen` affiché et le brouillon sous une clé, puis se ferme', async () => {
    const { fixture, page, proposed, saves, closed, flush } = await render();
    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await chooseReason(fixture, flush);
    (
      fixture.debugElement.query(By.directive(FoldTextareaComponent))
        .componentInstance as FoldTextareaComponent
    ).value.set('  Deux croissants restés au labo  ');
    await flush();

    submit(page)?.click();
    await flush();

    expect(proposed).toHaveLength(1);
    expect(proposed[0]?.orderId).toBe('ord_1');
    expect(proposed[0]?.payload).toEqual({
      departing: DEPARTING_3,
      reasonCode: 'shortfall_not_declared',
      reason: 'Deux croissants restés au labo',
      seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
      // La révision du dernier enregistrement du brouillon.
      draft: { id: 'draft_9', revision: saves.length },
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual(['proposed']);
  });

  it('un 409 de « Proposer » reste dans le dialogue, et le réessai garde la clé', async () => {
    const refusal = 'Une proposition attend déjà sur cette commande.';
    const { fixture, page, proposed, closed, flush } = await render({ refusePropose: refusal });
    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await chooseReason(fixture, flush);

    submit(page)?.click();
    await flush();
    expect(text(page, '[data-delivered-error]')).toBe(refusal);
    expect(closed).toEqual([]);

    submit(page)?.click();
    await flush();
    expect(proposed).toHaveLength(2);
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
  });

  it('validation à quatre yeux éteinte : « Appliquer », puis ferme sur « appliquée »', async () => {
    const { fixture, page, closed, flush } = await render({ fourEyes: false });
    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await chooseReason(fixture, flush);

    expect(submit(page)?.textContent?.trim()).toBe('Appliquer');
    submit(page)?.click();
    await flush();

    expect(closed).toEqual(['applied']);
  });

  it('une validation interrompue le dit, et reste dans le dialogue', async () => {
    const { fixture, page, closed, flush } = await render({
      fourEyes: false,
      refusePropose: 'La validation n’a pas abouti.',
      refuseCode: 'accounting.proposal.execution_interrupted',
    });
    await setQuantity(fixture, flush, 'VIE-001-1', 3);
    await chooseReason(fixture, flush);

    submit(page)?.click();
    await flush();

    expect(text(page, '[data-delivered-error]')).toBe(
      'La correction est enregistrée mais pas appliquée : réessayez.',
    );
    expect(closed).toEqual([]);
  });
});
