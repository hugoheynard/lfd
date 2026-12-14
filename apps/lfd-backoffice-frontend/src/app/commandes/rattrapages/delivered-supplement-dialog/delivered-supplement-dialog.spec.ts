import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  SUPPLEMENT_DRAFT_LINES_MAX,
  type AdjustmentDraftView,
  type CatalogItemView,
  type DeliveredSupplementPreviewView,
  type ProposeDeliveredSupplementPayload,
  type SupplementLinesPayload,
} from '@lfd/contracts';
import {
  type SaveSupplementDraftPayload,
  type SupplementDraftPayload,
} from '@lfd/backoffice-contracts';
import {
  FoldComboboxComponent,
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { ADJUSTMENT_PAUSES } from '../adjustment-pauses';
import { possibleSupplement } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import { DeliveredSupplementDialog } from './delivered-supplement-dialog';

/**
 * Ce que ces cas tiennent : une ligne par article — cherché au catalogue, son
 * unité, sa quantité, « Retirer la ligne » —, « Ajouter un article » borné,
 * un article qui ne se dit qu'une fois ; l'aperçu relu sous la saisie après
 * une pause, « Proposer » grisé tant qu'il se recalcule, qu'il est refusé ou
 * que le motif manque, qui envoie le `seen` affiché et le brouillon sous une
 * clé d'intention ; le brouillon relu, enregistré après une pause, rechargé
 * sur un 409, le bon changé, l'abandon.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

const item = (sku: string, name: string, saleUnit: 'piece' | 'weight'): CatalogItemView => ({
  sku,
  name,
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  family: null,
  category: null,
  saleUnit,
});

const CATALOG: readonly CatalogItemView[] = [
  item('VIE-001-1', 'Croissant', 'piece'),
  item('PAI-002-1', 'Pain de campagne', 'piece'),
  item('GRAV-1', 'Saumon gravlax', 'weight'),
];

type DraftView = AdjustmentDraftView<SupplementDraftPayload>;

const DRAFT: DraftView = {
  id: 'draft_1',
  revision: 3,
  payload: {
    lines: [
      { sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' },
      { sku: 'GRAV-1', quantity: 150, saleUnit: 'weight' },
    ],
    reasonCode: 'surplus_not_declared',
  },
  noteChanged: false,
  updatedAt: '2026-11-30T13:32:00.000Z',
  updatedByStaffId: 'stf_1',
};

interface Setup {
  /** La validation à quatre yeux ; allumée par défaut, comme une ligne absente. */
  readonly fourEyes?: boolean;
  readonly refuseCode?: string;
  readonly catalog?: () => Promise<readonly CatalogItemView[]>;
  readonly preview?: () => Promise<DeliveredSupplementPreviewView>;
  readonly refusePropose?: string;
  readonly draft?: () => Promise<{ draft: DraftView | null }>;
  readonly save?: () => Promise<{ id: string; revision: number }>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function render(setup: Setup = {}) {
  const previews: SupplementLinesPayload[] = [];
  const proposed: { payload: ProposeDeliveredSupplementPayload; key: string }[] = [];
  const saves: SaveSupplementDraftPayload[] = [];
  const draftReads: number[] = [];
  const abandons: string[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [DeliveredSupplementDialog],
    providers: [
      { provide: ADJUSTMENT_PAUSES, useValue: { previewMs: 1, draftMs: 2 } },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          previewSupplement: (_orderId: string, lines: SupplementLinesPayload) => {
            previews.push(lines);
            return setup.preview === undefined
              ? Promise.resolve(possibleSupplement())
              : setup.preview();
          },
          adjustmentFourEyes: () => Promise.resolve({ enabled: setup.fourEyes ?? true }),
          proposeSupplement: (
            _orderId: string,
            payload: ProposeDeliveredSupplementPayload,
            key: string,
          ) => {
            proposed.push({ payload, key });
            return setup.refusePropose === undefined
              ? Promise.resolve({ id: 'prop_1', applied: setup.fourEyes === false, approval: null })
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { code: setup.refuseCode ?? 'x', message: setup.refusePropose },
                  }),
                );
          },
          supplementDraft: () => {
            draftReads.push(draftReads.length);
            return setup.draft === undefined ? Promise.resolve({ draft: null }) : setup.draft();
          },
          saveSupplementDraft: (_orderId: string, payload: SaveSupplementDraftPayload) => {
            saves.push(payload);
            return setup.save === undefined
              ? Promise.resolve({ id: 'draft_9', revision: payload.revision + 1 })
              : setup.save();
          },
          abandonSupplementDraft: (orderId: string) => {
            abandons.push(orderId);
            return Promise.resolve();
          },
        },
      },
      {
        provide: AdminCatalogService,
        useValue: { list: setup.catalog ?? (() => Promise.resolve(CATALOG)) },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  const fixture = TestBed.createComponent(DeliveredSupplementDialog);
  fixture.componentRef.setInput('data', DATA);
  await fixture.whenStable();
  fixture.detectChanges();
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
  const click = async (selector: string, at = 0): Promise<void> => {
    page.querySelectorAll<HTMLButtonElement>(selector)[at]?.click();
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

type Fixture = ComponentFixture<DeliveredSupplementDialog>;

function instance<T>(fixture: Fixture, selector: string, at = 0): T {
  const found = fixture.debugElement.queryAll(By.css(selector))[at];
  if (found === undefined) {
    throw new Error(`${selector} #${at} absent`);
  }
  return found.componentInstance as T;
}

/** Remplit la ligne `at` : l'article choisi au catalogue, puis sa quantité. */
async function fillLine(
  fixture: Fixture,
  settle: () => Promise<void>,
  at: number,
  sku: string,
  quantity: number,
): Promise<void> {
  instance<FoldComboboxComponent<string>>(
    fixture,
    '[data-supplement-search]',
    at,
  ).selectionChange.emit(sku);
  await settle();
  instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]', at).value.set(quantity);
  await settle();
}

async function chooseReason(fixture: Fixture, code: string, settle: () => Promise<void>) {
  instance<FoldListboxComponent<string>>(
    fixture,
    '[data-supplement-reason-code]',
  ).selectionChange.emit(code);
  await settle();
}

const submit = (page: HTMLElement): HTMLButtonElement | null =>
  page.querySelector<HTMLButtonElement>('[data-supplement-submit]');

const text = (page: HTMLElement, selector: string): string | undefined =>
  page.querySelector(selector)?.textContent?.trim();

const CROISSANTS = { sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' };

describe('DeliveredSupplementDialog — la saisie', () => {
  it('l’article se cherche dans le catalogue, et son unité de vente se pose', async () => {
    const { fixture, settle } = await render();
    const search = instance<FoldComboboxComponent<string>>(fixture, '[data-supplement-search]');

    expect(search.options().map((option) => option.label)).toEqual([
      'Croissant (VIE-001-1)',
      'Pain de campagne (PAI-002-1)',
      'Saumon gravlax (GRAV-1)',
    ]);
    search.selectionChange.emit('GRAV-1');
    await settle();

    expect(instance<FoldListboxComponent<string>>(fixture, '[data-supplement-unit]').value()).toBe(
      'weight',
    );
    expect(instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').label()).toBe(
      'Quantité en plus, en grammes',
    );
  });

  it('deux lignes : l’aperçu lit les deux, et « Retirer la ligne » en ôte une', async () => {
    const { fixture, page, previews, settle, flush, click } = await render();
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await click('[data-supplement-add-line]');
    expect(page.querySelectorAll('[data-supplement-line]')).toHaveLength(2);

    await fillLine(fixture, settle, 1, 'GRAV-1', 150);
    await flush();

    expect(previews.at(-1)).toEqual([
      CROISSANTS,
      { sku: 'GRAV-1', quantity: 150, saleUnit: 'weight' },
    ]);

    await click('[data-supplement-remove-line]', 1);

    expect(page.querySelectorAll('[data-supplement-line]')).toHaveLength(1);
    expect(page.querySelector('[data-supplement-remove-line]')).toBeNull();
    expect(previews.at(-1)).toEqual([CROISSANTS]);
  });

  it('un article choisi deux fois : grisé ailleurs, dit, et l’aperçu ne part pas', async () => {
    const { fixture, page, previews, settle, flush, click } = await render();
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await click('[data-supplement-add-line]');
    const previewsBefore = previews.length;

    const second = instance<FoldComboboxComponent<string>>(fixture, '[data-supplement-search]', 1);
    expect(second.options().find((option) => option.value === 'VIE-001-1')?.disabled).toBe(true);

    second.selectionChange.emit('VIE-001-1');
    await settle();
    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]', 1).value.set(1);
    await flush();

    expect(page.querySelectorAll('[data-supplement-repeated]')).toHaveLength(2);
    expect(previews).toHaveLength(previewsBefore);
    expect(page.querySelector('[data-supplement-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('un catalogue illisible laisse taper la référence', async () => {
    const { fixture, page, previews, settle, flush } = await render({
      catalog: () => Promise.reject(new Error('403')),
    });

    expect(page.querySelector('[data-supplement-search]')).toBeNull();
    instance<FoldInputComponent>(fixture, '[data-supplement-sku]').value.set('  VIE-001-1 ');
    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(2);
    await settle();
    await flush();

    expect(previews).toEqual([[CROISSANTS]]);
  });

  it(`« Ajouter un article » s’arrête à ${SUPPLEMENT_DRAFT_LINES_MAX} lignes`, async () => {
    const lines = Array.from({ length: SUPPLEMENT_DRAFT_LINES_MAX }, (_, index) => ({
      sku: `ART-${index}`,
    }));
    const { page } = await render({
      draft: () => Promise.resolve({ draft: { ...DRAFT, payload: { lines } } }),
    });

    expect(page.querySelectorAll('[data-supplement-line]')).toHaveLength(
      SUPPLEMENT_DRAFT_LINES_MAX,
    );
    expect(page.querySelector<HTMLButtonElement>('[data-supplement-add-line]')?.disabled).toBe(
      true,
    );
    expect(page.querySelector('[data-supplement-lines-max]')).not.toBeNull();
  });
});

describe('DeliveredSupplementDialog — l’aperçu', () => {
  it('suit la saisie sans bouton : le prix de la passation, sans port, et ses lignes', async () => {
    const { fixture, page, previews, settle, flush } = await render();
    expect(page.querySelector('[data-supplement-read-preview]')).toBeNull();

    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await flush();

    expect(previews).toEqual([[CROISSANTS]]);
    expect(text(page, '[data-supplement-priced]')).toContain('Au prix du 10 novembre 2026');
    expect(text(page, '[data-supplement-day]')).toContain('Remis le 12 novembre 2026');
    expect(text(page, '[data-supplement-fee]')).toContain('Sans frais de port.');
    expect(text(page, '[data-supplement-preview]')).toContain('Croissant');
    expect(text(page, '[data-supplement-guard]')).toContain('sur la même facture');
  });

  it('une origine offerte : le complément dit sa valeur offerte, pas un total à 0 €', async () => {
    const { fixture, page, settle, flush } = await render({
      preview: () =>
        Promise.resolve(
          possibleSupplement({
            seen: { ...possibleSupplementSeen(), totalHtCents: 0, totalCents: 0 },
            withoutMoney: { regime: 'offered', valueCents: 264 },
          }),
        ),
    });

    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await flush();

    expect(page.querySelector('[data-supplement-total]')).toBeNull();
    expect(page.querySelector('[data-without-money-before]')).toBeNull();
    expect(text(page, '[data-without-money-after]')).toBe(`${euros(264)} TTC`);
    expect(text(page, '[data-supplement-guard]')).toContain('rien n’est facturé ni encaissé');
    expect(text(page, '[data-supplement-guard]')).not.toContain('sur la même facture');
  });

  it('une saisie changée cache l’aperçu et grise « Proposer » jusqu’à la relecture', async () => {
    const { fixture, page, previews, settle, flush } = await render();
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'surplus_not_declared', settle);
    await flush();
    expect(submit(page)?.disabled).toBe(false);

    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(3);
    await settle();

    expect(page.querySelector('[data-supplement-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
    await flush();
    expect(previews).toHaveLength(2);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('pendant le recalcul, « Proposer » est grisé', async () => {
    let resolve: (view: DeliveredSupplementPreviewView) => void = () => undefined;
    const { fixture, page, settle, flush } = await render({
      preview: () => new Promise((done) => (resolve = done)),
    });
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'surplus_not_declared', settle);
    await flush();

    expect(page.querySelector('[data-supplement-simulating]')).not.toBeNull();
    expect(submit(page)?.disabled).toBe(true);

    resolve(possibleSupplement());
    await flush();
    expect(submit(page)?.disabled).toBe(false);
  });

  it('un refus s’affiche tel quel, et « Proposer » reste grisé', async () => {
    const refusal = 'Le tarif de Croissant au 10 novembre 2026 est inconnu.';
    const { fixture, page, settle, flush } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'surplus_not_declared', settle);
    await flush();

    expect(text(page, '[data-supplement-refused]')).toBe(refusal);
    expect(submit(page)?.disabled).toBe(true);
  });

  it('« Autre » exige sa précision avant « Proposer »', async () => {
    const { fixture, page, settle, flush } = await render();
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'other', settle);
    await flush();

    expect(submit(page)?.disabled).toBe(true);
  });

  it('« Proposer » envoie le `seen` affiché et le brouillon sous une clé, puis se ferme', async () => {
    const { fixture, proposed, saves, closed, settle, flush, click } = await render();
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'surplus_not_declared', settle);
    await flush();

    await click('[data-supplement-submit]');

    expect(proposed[0]?.payload).toEqual({
      lines: [CROISSANTS],
      reasonCode: 'surplus_not_declared',
      reason: '',
      seen: {
        totalHtCents: 250,
        totalCents: 264,
        unitPrices: [{ sku: 'VIE-001-1', unitPriceMillicents: 125_000 }],
      },
      // La révision du dernier enregistrement du brouillon.
      draft: { id: 'draft_9', revision: saves.length },
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual(['proposed']);
  });

  it('un refus de « Proposer » reste affiché, et le réessai garde la même clé', async () => {
    const refusal = 'La commande d’origine a changé depuis la proposition.';
    const { fixture, page, proposed, closed, settle, flush, click } = await render({
      refusePropose: refusal,
    });
    await fillLine(fixture, settle, 0, 'VIE-001-1', 2);
    await chooseReason(fixture, 'surplus_not_declared', settle);
    await flush();

    await click('[data-supplement-submit]');
    await click('[data-supplement-submit]');

    expect(text(page, '[data-supplement-error]')).toBe(refusal);
    expect(proposed).toHaveLength(2);
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
    expect(closed).toEqual([]);
  });
});

describe('DeliveredSupplementDialog — le brouillon', () => {
  it('ouvrir la fenêtre n’écrit rien', async () => {
    const { page, saves, draftReads } = await render();

    expect(draftReads).toHaveLength(1);
    expect(saves).toEqual([]);
    expect(text(page, '[data-supplement-draft-status]')).toBe('');
    expect(page.querySelector('[data-supplement-abandon-draft]')).toBeNull();
  });

  it('à l’ouverture, le brouillon préremplit les lignes et le motif', async () => {
    const { fixture, page, saves } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    expect(page.querySelectorAll('[data-supplement-line]')).toHaveLength(2);
    expect(
      instance<FoldComboboxComponent<string>>(fixture, '[data-supplement-search]', 1).value(),
    ).toBe('GRAV-1');
    expect(
      instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]', 1).value(),
    ).toBe(150);
    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-supplement-reason-code]').value(),
    ).toBe('surplus_not_declared');
    expect(text(page, '[data-supplement-draft-status]')).toMatch(
      /^Brouillon enregistré à \d\d:\d\d$/,
    );
    expect(page.querySelector('[data-supplement-note-changed]')).toBeNull();
    expect(saves).toEqual([]);
  });

  it('une saisie s’enregistre après une pause, avec la révision lue', async () => {
    const { fixture, saves, settle, flush } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(5);
    await settle();
    await flush();

    expect(saves).toHaveLength(1);
    expect(saves[0]?.revision).toBe(3);
    expect(saves[0]?.payload.lines?.[0]).toEqual({
      sku: 'VIE-001-1',
      quantity: 5,
      saleUnit: 'piece',
    });
  });

  it('un 409 recharge le brouillon du collègue et dit pourquoi', async () => {
    const colleague: DraftView = {
      ...DRAFT,
      revision: 5,
      payload: { ...DRAFT.payload, reasonCode: 'other', reason: 'vu au comptoir' },
    };
    const reads = [DRAFT, colleague];
    const { fixture, page, draftReads, settle, flush } = await render({
      draft: () => Promise.resolve({ draft: reads.shift() ?? colleague }),
      save: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 409,
            error: { message: 'Un collègue a modifié ce brouillon : il est rechargé.' },
          }),
        ),
    });

    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(4);
    await settle();
    await flush();

    expect(draftReads).toHaveLength(2);
    expect(text(page, '[data-supplement-draft-error]')).toBe(
      'Un collègue a modifié ce brouillon : il est rechargé.',
    );
    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-supplement-reason-code]').value(),
    ).toBe('other');
  });

  it('un bon changé depuis le brouillon se signale', async () => {
    const { page } = await render({
      draft: () => Promise.resolve({ draft: { ...DRAFT, noteChanged: true } }),
    });

    expect(text(page, '[data-supplement-note-changed]')).toBe(
      'Le bon a changé depuis ce brouillon : vérifiez les lignes.',
    );
  });

  it('« Abandonner le brouillon » vide la saisie', async () => {
    const { fixture, page, abandons, saves, click } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    await click('[data-supplement-abandon-draft]');

    expect(abandons).toEqual(['ord_1']);
    expect(page.querySelectorAll('[data-supplement-line]')).toHaveLength(1);
    expect(
      instance<FoldComboboxComponent<string>>(fixture, '[data-supplement-search]').value(),
    ).toBeNull();
    expect(page.querySelector('[data-supplement-abandon-draft]')).toBeNull();
    expect(saves).toEqual([]);
  });
});

/** Le `seen` de l'aperçu ordinaire du complément. */
function possibleSupplementSeen() {
  const view = possibleSupplement();
  if (view.kind !== 'possible') {
    throw new Error('aperçu attendu');
  }
  return view.seen;
}
