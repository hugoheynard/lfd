import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CatalogItemView,
  PreviewSubstitutionPayload,
  ProposeSubstitutionPayload,
  SubstitutionPreviewView,
  SubstitutionPricing,
} from '@lfd/contracts';
import type {
  SaveSubstitutionDraftPayload,
  SubstitutionDraftView,
} from '@lfd/backoffice-contracts';
import {
  FoldCheckboxComponent,
  FoldComboboxComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCatalogService } from '../../catalog.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import {
  possibleSubstitution,
  SUBSTITUTION_SEEN,
} from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import type { DeliveredGestureDialogData } from '../delivered-gesture';
import type { HandedOverNote } from '../handed-over-note';
import { HandedOverNoteService } from '../handed-over-note.service';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import { SUBSTITUTION_PAUSES } from '../substitution-lines';
import { SubstitutionDialog } from './substitution-dialog';

/**
 * Ce que ces cas tiennent : une liste de lignes — l'article remplacé parmi
 * les lignes parties du bon remis, le remplaçant cherché au catalogue,
 * « Remplacement complet », « Retirer la ligne » —, le prix et le motif une
 * fois ; la simulation relue sous la saisie après une pause, « Proposer »
 * grisé tant qu'elle se recalcule ou qu'elle est refusée, qui envoie le
 * `seen` affiché sous une clé d'intention ; le brouillon relu, enregistré
 * après une pause, rechargé sur un 409, le bon changé, l'abandon.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

const NOTE: HandedOverNote = {
  noteNumber: 'CMD-2026-0042-1',
  articles: [
    { sku: 'BAG-001-1', productName: 'Baguette', saleUnit: 'piece', ordered: 4, handedOver: 4 },
    { sku: 'VIE-001-1', productName: 'Croissant', saleUnit: 'piece', ordered: 2, handedOver: 0 },
    { sku: 'GAT-001-1', productName: 'Gâteau', saleUnit: 'weight', ordered: 500, handedOver: 500 },
  ],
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
  item('PAI-002-1', 'Pain de campagne', 'piece'),
  item('GRAV-1', 'Saumon gravlax', 'weight'),
];

const DRAFT: SubstitutionDraftView = {
  id: 'draft_1',
  revision: 3,
  payload: {
    lines: [
      {
        replaced: { sku: 'BAG-001-1', quantity: 4 },
        replacement: { sku: 'PAI-002-1', quantity: 4, saleUnit: 'piece' },
      },
    ],
    pricing: 'replacement',
    reasonCode: 'substitution_not_declared',
  },
  noteChanged: false,
  updatedAt: '2026-11-30T13:32:00.000Z',
  updatedByStaffId: 'stf_1',
};

interface Setup {
  /** La validation à quatre yeux ; allumée par défaut, comme une ligne absente. */
  readonly fourEyes?: boolean;
  readonly catalog?: () => Promise<readonly CatalogItemView[]>;
  readonly note?: () => Promise<HandedOverNote>;
  readonly preview?: () => Promise<SubstitutionPreviewView>;
  readonly draft?: () => Promise<{ draft: SubstitutionDraftView | null }>;
  readonly save?: () => Promise<{ id: string; revision: number }>;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function render(setup: Setup = {}) {
  const previews: PreviewSubstitutionPayload[] = [];
  const proposed: { payload: ProposeSubstitutionPayload; key: string }[] = [];
  const saves: SaveSubstitutionDraftPayload[] = [];
  const draftReads: number[] = [];
  const abandons: string[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [SubstitutionDialog],
    providers: [
      { provide: SUBSTITUTION_PAUSES, useValue: { previewMs: 1, draftMs: 2 } },
      {
        provide: HandedOverNoteService,
        useValue: { read: () => (setup.note === undefined ? Promise.resolve(NOTE) : setup.note()) },
      },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          previewSubstitution: (_orderId: string, articles: PreviewSubstitutionPayload) => {
            previews.push(articles);
            return setup.preview === undefined
              ? Promise.resolve(possibleSubstitution())
              : setup.preview();
          },
          adjustmentFourEyes: () => Promise.resolve({ enabled: setup.fourEyes ?? true }),
          proposeSubstitution: (
            _orderId: string,
            payload: ProposeSubstitutionPayload,
            key: string,
          ) => {
            proposed.push({ payload, key });
            return Promise.resolve({
              id: 'prop_1',
              applied: setup.fourEyes === false,
              approval: null,
            });
          },
          substitutionDraft: () => {
            draftReads.push(draftReads.length);
            return setup.draft === undefined ? Promise.resolve({ draft: null }) : setup.draft();
          },
          saveSubstitutionDraft: (_orderId: string, payload: SaveSubstitutionDraftPayload) => {
            saves.push(payload);
            return setup.save === undefined
              ? Promise.resolve({ id: 'draft_9', revision: payload.revision + 1 })
              : setup.save();
          },
          abandonSubstitutionDraft: (orderId: string) => {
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
  const fixture = TestBed.createComponent(SubstitutionDialog);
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

function instances<T>(fixture: ComponentFixture<SubstitutionDialog>, selector: string): T[] {
  return fixture.debugElement.queryAll(By.css(selector)).map((node) => node.componentInstance as T);
}

function instance<T>(fixture: ComponentFixture<SubstitutionDialog>, selector: string, at = 0): T {
  const found = instances<T>(fixture, selector)[at];
  if (found === undefined) {
    throw new Error(`${selector} #${at} absent`);
  }
  return found;
}

/** Remplit la ligne `at` : l'article remplacé, sa quantité, le remplaçant et sa quantité. */
async function fillLine(
  fixture: ComponentFixture<SubstitutionDialog>,
  settle: () => Promise<void>,
  at: number,
  replacedSku: string,
  replacedQuantity: number,
  replacementSku: string,
  replacementQuantity: number,
): Promise<void> {
  instance<FoldListboxComponent<string>>(
    fixture,
    '[data-substitution-replaced]',
    at,
  ).selectionChange.emit(replacedSku);
  await settle();
  instance<FoldNumberInputComponent>(
    fixture,
    '[data-substitution-replaced-quantity]',
    at,
  ).value.set(replacedQuantity);
  instance<FoldComboboxComponent<string>>(
    fixture,
    '[data-substitution-replacement-search]',
    at,
  ).selectionChange.emit(replacementSku);
  await settle();
  instance<FoldNumberInputComponent>(
    fixture,
    '[data-substitution-replacement-quantity]',
    at,
  ).value.set(replacementQuantity);
  await settle();
}

async function fill(
  fixture: ComponentFixture<SubstitutionDialog>,
  settle: () => Promise<void>,
  replacedQuantity = 2,
  pricing: SubstitutionPricing | null = 'as_ordered',
): Promise<void> {
  await fillLine(fixture, settle, 0, 'BAG-001-1', replacedQuantity, 'PAI-002-1', 2);
  if (pricing !== null) {
    instance<FoldListboxComponent<SubstitutionPricing>>(
      fixture,
      '[data-substitution-pricing]',
    ).selectionChange.emit(pricing);
  }
  instance<FoldListboxComponent<string>>(
    fixture,
    '[data-substitution-reason-code]',
  ).selectionChange.emit('substitution_not_declared');
  await settle();
}

function proposeButton(page: HTMLElement): HTMLButtonElement | null {
  return page.querySelector<HTMLButtonElement>('[data-substitution-propose]');
}

const text = (page: HTMLElement, selector: string): string | undefined =>
  page.querySelector(selector)?.textContent?.trim();

const ONE_LINE = {
  replaced: { sku: 'BAG-001-1', quantity: 2 },
  replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
};

describe('SubstitutionDialog — la saisie', () => {
  it('propose les seules lignes parties du bon remis', async () => {
    const { fixture } = await render();

    const values = (
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-replaced]').options() ??
      []
    ).flatMap((item) => ('value' in item ? [item.value] : []));
    expect(values).toEqual(['BAG-001-1', 'GAT-001-1']);
  });

  it('un bon remis dont rien n’est parti le dit', async () => {
    const { page } = await render({
      note: () =>
        Promise.resolve({
          noteNumber: 'CMD-2026-0042-1',
          articles: [
            {
              sku: 'VIE-001-1',
              productName: 'Croissant',
              saleUnit: 'piece',
              ordered: 2,
              handedOver: 0,
            },
          ],
        }),
    });

    expect(page.querySelector('[data-substitution-no-line]')).not.toBeNull();
    expect(proposeButton(page)?.disabled).toBe(true);
  });

  it('une quantité remplacée au-delà du bon remis ne se simule pas', async () => {
    const { fixture, page, previews, settle, flush } = await render();

    await fill(fixture, settle, 5);
    await flush();

    expect(previews).toEqual([]);
    expect(proposeButton(page)?.disabled).toBe(true);
  });

  it('le prix n’a pas de défaut : sans lui, rien ne se simule et « Proposer » attend', async () => {
    const { fixture, page, previews, settle, flush } = await render();
    await fill(fixture, settle, 2, null);
    await flush();

    expect(
      instance<FoldListboxComponent<SubstitutionPricing>>(
        fixture,
        '[data-substitution-pricing]',
      ).value(),
    ).toBeNull();
    expect(previews).toEqual([]);
    expect(proposeButton(page)?.disabled).toBe(true);
  });

  it('deux lignes : la simulation lit les deux, et « Retirer la ligne » en ôte une', async () => {
    const { fixture, page, previews, settle, flush, click } = await render();
    await fill(fixture, settle);
    await click('[data-substitution-add-line]');
    expect(page.querySelectorAll('[data-substitution-line]')).toHaveLength(2);

    await fillLine(fixture, settle, 1, 'GAT-001-1', 200, 'GRAV-1', 150);
    await flush();

    expect(previews.at(-1)).toEqual({
      lines: [
        ONE_LINE,
        {
          replaced: { sku: 'GAT-001-1', quantity: 200 },
          replacement: { sku: 'GRAV-1', quantity: 150, saleUnit: 'weight' },
        },
      ],
      pricing: 'as_ordered',
    });

    page.querySelectorAll<HTMLButtonElement>('[data-substitution-remove-line]')[1]?.click();
    await flush();

    expect(page.querySelectorAll('[data-substitution-line]')).toHaveLength(1);
    expect(previews.at(-1)).toEqual({ lines: [ONE_LINE], pricing: 'as_ordered' });
  });

  it('« Remplacement complet » prend tout le bon, et une quantité changée la décoche', async () => {
    const { fixture, settle } = await render();
    await fillLine(fixture, settle, 0, 'BAG-001-1', 1, 'PAI-002-1', 1);

    instance<FoldCheckboxComponent>(fixture, '[data-substitution-complete]').checked.set(true);
    await settle();

    expect(
      instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value(),
    ).toBe(4);
    expect(
      instance<FoldNumberInputComponent>(
        fixture,
        '[data-substitution-replacement-quantity]',
      ).value(),
    ).toBe(4);

    instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value.set(
      3,
    );
    await settle();

    expect(instance<FoldCheckboxComponent>(fixture, '[data-substitution-complete]').checked()).toBe(
      false,
    );
  });

  it('« Remplacement complet » d’unités différentes ne remplit que la quantité remplacée', async () => {
    const { fixture, settle } = await render();
    await fillLine(fixture, settle, 0, 'BAG-001-1', 1, 'GRAV-1', 120);

    instance<FoldCheckboxComponent>(fixture, '[data-substitution-complete]').checked.set(true);
    await settle();

    expect(
      instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value(),
    ).toBe(4);
    expect(
      instance<FoldNumberInputComponent>(
        fixture,
        '[data-substitution-replacement-quantity]',
      ).value(),
    ).toBe(120);
  });

  it('le remplaçant se cherche dans le catalogue, et son unité de vente se pose', async () => {
    const { fixture, settle } = await render();
    const search = instance<FoldComboboxComponent<string>>(
      fixture,
      '[data-substitution-replacement-search]',
    );

    expect(search.options().map((option) => option.label)).toEqual([
      'Pain de campagne (PAI-002-1)',
      'Saumon gravlax (GRAV-1)',
    ]);
    search.selectionChange.emit('GRAV-1');
    await settle();

    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-unit]').value(),
    ).toBe('weight');
  });

  it('un catalogue illisible laisse taper la référence', async () => {
    const { page } = await render({ catalog: () => Promise.reject(new Error('403')) });

    expect(page.querySelector('[data-substitution-replacement-search]')).toBeNull();
    expect(page.querySelector('[data-substitution-replacement]')).not.toBeNull();
  });

  it('un bon remis illisible se dit', async () => {
    const { page } = await render({
      note: () =>
        Promise.reject(new HttpErrorResponse({ status: 404, error: { message: 'Inconnue.' } })),
    });

    expect(page.querySelector('fold-empty-state')?.textContent).toContain('Inconnue.');
  });
});

describe('SubstitutionDialog — la simulation', () => {
  it('au prix d’origine, la simulation suit la saisie : le bon, le complément, la remise, le client', async () => {
    const { fixture, page, previews, settle, flush } = await render();
    await fill(fixture, settle);
    await flush();

    expect(previews).toEqual([{ lines: [ONE_LINE], pricing: 'as_ordered' }]);
    expect(text(page, '[data-substitution-note-change]')).toBe(
      `${euros(4_250)} → ${euros(3_800)} TTC`,
    );
    expect(text(page, '[data-supplement-ceiling]')).toContain(
      `Ramené au prix de l'article remplacé : −${euros(60)} HT`,
    );
    expect(text(page, '[data-substitution-pricing-label]')).toBe('Au prix de l’article d’origine');
    expect(text(page, '[data-substitution-client-change]')).toBe(
      'Le client paie la même chose sur sa facture du mois',
    );
    expect(page.querySelector('[data-substitution-guard]')).not.toBeNull();
    expect(proposeButton(page)?.disabled).toBe(false);

    instance<FoldNumberInputComponent>(
      fixture,
      '[data-substitution-replacement-quantity]',
    ).value.set(3);
    await settle();
    // La saisie a changé : l'aperçu d'avant n'est plus montré, « Proposer » attend.
    expect(page.querySelector('[data-substitution-preview]')).toBeNull();
    expect(proposeButton(page)?.disabled).toBe(true);
    await flush();
    expect(previews).toHaveLength(2);
    expect(proposeButton(page)?.disabled).toBe(false);
  });

  it('une commande interne : ni facturable ni « ce que le client paie », sa valeur et le récapitulatif', async () => {
    const { fixture, page, settle, flush } = await render({
      preview: () =>
        Promise.resolve(
          possibleSubstitution({
            totalAfterCents: 0,
            withoutMoney: { regime: 'in_house', valueBeforeCents: 4_250, valueAfterCents: 4_190 },
          }),
        ),
    });
    await fill(fixture, settle);
    await flush();

    expect(page.querySelector('[data-substitution-note-change]')).toBeNull();
    expect(page.querySelector('[data-substitution-client-change]')).toBeNull();
    expect(page.querySelector('[data-supplement-total]')).toBeNull();
    expect(text(page, '[data-without-money-before]')).toBe(`${euros(4_250)} TTC`);
    expect(text(page, '[data-without-money-after]')).toBe(`${euros(4_190)} TTC`);
    expect(text(page, '[data-substitution-without-money]')).toContain(
      'le récapitulatif du restaurant sera à réémettre',
    );
    expect(text(page, '[data-substitution-guard]')).toContain('rien n’est facturé ni encaissé');
  });

  it('pendant le recalcul, « Proposer » est grisé', async () => {
    let resolve: (view: SubstitutionPreviewView) => void = () => undefined;
    const { fixture, page, settle, flush } = await render({
      preview: () => new Promise((done) => (resolve = done)),
    });
    await fill(fixture, settle);
    await flush();

    expect(page.querySelector('[data-substitution-simulating]')).not.toBeNull();
    expect(proposeButton(page)?.disabled).toBe(true);

    resolve(possibleSubstitution());
    await flush();
    expect(proposeButton(page)?.disabled).toBe(false);
  });

  it('au prix du remplacement, la simulation dit le prix et l’écart à la hausse', async () => {
    const { fixture, page, previews, settle, flush } = await render({
      preview: () =>
        Promise.resolve(
          possibleSubstitution({
            seen: { ...SUBSTITUTION_SEEN, ceilingCents: 0, pricing: 'replacement' },
            discountCents: 0,
            totalAfterCents: 4_316,
          }),
        ),
    });
    await fill(fixture, settle, 2, 'replacement');
    await flush();

    expect(previews[0]?.pricing).toBe('replacement');
    expect(text(page, '[data-substitution-client-change]')).toBe(
      `${euros(4_250)} → ${euros(4_316)} TTC (écart +${euros(66)})`,
    );
  });

  it('un refus s’affiche tel quel, et « Proposer » reste grisé', async () => {
    const refusal = 'Au prix de l’article d’origine, un remplacement ne mêle pas deux taux de TVA.';
    const { fixture, page, settle, flush } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await fill(fixture, settle);
    await flush();

    expect(text(page, '[data-substitution-refused]')).toBe(refusal);
    expect(page.querySelector('[data-substitution-preview]')).toBeNull();
    expect(proposeButton(page)?.disabled).toBe(true);
  });

  it('« Proposer » envoie le `seen` affiché sous une clé d’intention, avec le brouillon, puis se ferme', async () => {
    const { fixture, proposed, saves, closed, settle, flush, click } = await render();
    await fill(fixture, settle);
    await flush();

    await click('[data-substitution-propose]');

    expect(proposed[0]?.payload).toEqual({
      lines: [ONE_LINE],
      pricing: 'as_ordered',
      reasonCode: 'substitution_not_declared',
      reason: '',
      seen: SUBSTITUTION_SEEN,
      // La révision du dernier enregistrement du brouillon.
      draft: { id: 'draft_9', revision: saves.length },
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual(['proposed']);
  });
});

describe('SubstitutionDialog — le brouillon', () => {
  it('à l’ouverture, le brouillon préremplit la saisie, case « complète » relue', async () => {
    const { fixture, page, saves } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-replaced]').value(),
    ).toBe('BAG-001-1');
    expect(
      instance<FoldNumberInputComponent>(
        fixture,
        '[data-substitution-replacement-quantity]',
      ).value(),
    ).toBe(4);
    expect(
      instance<FoldListboxComponent<SubstitutionPricing>>(
        fixture,
        '[data-substitution-pricing]',
      ).value(),
    ).toBe('replacement');
    expect(instance<FoldCheckboxComponent>(fixture, '[data-substitution-complete]').checked()).toBe(
      true,
    );
    expect(text(page, '[data-substitution-draft-status]')).toMatch(
      /^Brouillon enregistré à \d\d:\d\d$/,
    );
    expect(page.querySelector('[data-substitution-note-changed]')).toBeNull();
    expect(saves).toEqual([]);
  });

  it('une saisie s’enregistre après une pause, avec la révision lue', async () => {
    const { fixture, saves, settle, flush } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value.set(
      3,
    );
    await settle();
    await flush();

    expect(saves).toHaveLength(1);
    expect(saves[0]?.revision).toBe(3);
    expect(saves[0]?.payload.lines?.[0]?.replaced).toEqual({ sku: 'BAG-001-1', quantity: 3 });
  });

  it('un 409 recharge le brouillon du collègue et dit pourquoi', async () => {
    const colleague: SubstitutionDraftView = {
      ...DRAFT,
      revision: 5,
      payload: { ...DRAFT.payload, pricing: 'as_ordered' },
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

    instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value.set(
      2,
    );
    await settle();
    await flush();

    expect(draftReads).toHaveLength(2);
    expect(text(page, '[data-substitution-draft-error]')).toBe(
      'Un collègue a modifié ce brouillon : il est rechargé.',
    );
    expect(
      instance<FoldListboxComponent<SubstitutionPricing>>(
        fixture,
        '[data-substitution-pricing]',
      ).value(),
    ).toBe('as_ordered');
  });

  it('un bon changé depuis le brouillon se signale', async () => {
    const { page } = await render({
      draft: () => Promise.resolve({ draft: { ...DRAFT, noteChanged: true } }),
    });

    expect(text(page, '[data-substitution-note-changed]')).toBe(
      'Le bon a changé depuis ce brouillon : vérifiez les lignes.',
    );
  });

  it('« Abandonner le brouillon » vide la saisie', async () => {
    const { fixture, page, abandons, saves, click } = await render({
      draft: () => Promise.resolve({ draft: DRAFT }),
    });

    await click('[data-substitution-abandon-draft]');

    expect(abandons).toEqual(['ord_1']);
    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-replaced]').value(),
    ).toBeNull();
    expect(page.querySelector('[data-substitution-abandon-draft]')).toBeNull();
    expect(saves).toEqual([]);
  });
});
