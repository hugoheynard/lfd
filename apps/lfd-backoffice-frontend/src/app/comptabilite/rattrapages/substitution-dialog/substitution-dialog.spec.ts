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
import {
  FoldComboboxComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AdminCatalogService } from '../../../commandes/catalog.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import {
  possibleSubstitution,
  SUBSTITUTION_SEEN,
} from '../../__tests__/adjustment-proposal-fixture';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import type { HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros } from '../../invoice-dossier-format';
import { SubstitutionDialog } from './substitution-dialog';

/**
 * Ce que ces cas tiennent : l'article remplacé se choisit parmi les lignes
 * parties du bon remis, sa quantité n'y dépasse pas ; le remplaçant se
 * cherche dans le catalogue (sa référence et son unité de vente s'en
 * déduisent ; la saisie du SKU reste en repli si le catalogue ne se lit pas) ;
 * le prix se choisit, sans défaut ; « Proposer » ouvre le récapitulatif dans
 * le même panneau — la baisse du bon remis, le complément, la remise, le prix
 * choisi et ce que le client paie avant et après, ou le refus tel que le
 * serveur le rédige ; « Modifier » rend la saisie intacte ; « Valider la
 * proposition » envoie le `seen` affiché sous une clé d'intention et ferme.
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

interface Setup {
  readonly catalog?: () => Promise<readonly CatalogItemView[]>;
  readonly note?: () => Promise<HandedOverNote>;
  readonly preview?: () => Promise<SubstitutionPreviewView>;
}

async function render(setup: Setup = {}) {
  const previews: PreviewSubstitutionPayload[] = [];
  const proposed: { payload: ProposeSubstitutionPayload; key: string }[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [SubstitutionDialog],
    providers: [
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
          proposeSubstitution: (
            _orderId: string,
            payload: ProposeSubstitutionPayload,
            key: string,
          ) => {
            proposed.push({ payload, key });
            return Promise.resolve({ id: 'prop_1' });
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
  const click = async (selector: string): Promise<void> => {
    page.querySelector<HTMLButtonElement>(selector)?.click();
    await settle();
  };
  return { fixture, page, previews, proposed, closed, settle, click };
}

function instance<T>(fixture: ComponentFixture<SubstitutionDialog>, selector: string): T {
  return fixture.debugElement.query(By.css(selector)).componentInstance as T;
}

async function fill(
  fixture: ComponentFixture<SubstitutionDialog>,
  settle: () => Promise<void>,
  replacedQuantity = 2,
  pricing: SubstitutionPricing | null = 'as_ordered',
): Promise<void> {
  instance<FoldListboxComponent<string>>(
    fixture,
    '[data-substitution-replaced]',
  ).selectionChange.emit('BAG-001-1');
  await settle();
  instance<FoldNumberInputComponent>(fixture, '[data-substitution-replaced-quantity]').value.set(
    replacedQuantity,
  );
  instance<FoldComboboxComponent<string>>(
    fixture,
    '[data-substitution-replacement-search]',
  ).selectionChange.emit('PAI-002-1');
  instance<FoldNumberInputComponent>(fixture, '[data-substitution-replacement-quantity]').value.set(
    2,
  );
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

describe('SubstitutionDialog', () => {
  it('propose les seules lignes parties du bon remis', async () => {
    const { fixture } = await render();

    const replaced = instance<FoldListboxComponent<string>>(
      fixture,
      '[data-substitution-replaced]',
    );
    const values = (replaced.options() ?? []).flatMap((item) =>
      'value' in item ? [item.value] : [],
    );
    expect(values).toEqual(['BAG-001-1']);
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

  it('une quantité remplacée au-delà du bon remis ne se lit pas', async () => {
    const { fixture, page, settle } = await render();

    await fill(fixture, settle, 5);

    expect(proposeButton(page)?.disabled).toBe(true);
  });

  it('le prix n’a pas de défaut : sans lui, « Proposer » attend et rien ne se lit', async () => {
    const { fixture, page, previews, settle, click } = await render();
    await fill(fixture, settle, 2, null);

    expect(
      instance<FoldListboxComponent<SubstitutionPricing>>(
        fixture,
        '[data-substitution-pricing]',
      ).value(),
    ).toBeNull();
    expect(proposeButton(page)?.disabled).toBe(true);
    await click('[data-substitution-propose]');
    expect(previews).toEqual([]);
    expect(page.querySelector('[data-substitution-read-preview]')).toBeNull();
    expect(page.querySelector('[data-substitution-waiting]')).toBeNull();
  });

  it('au prix d’origine, « Proposer » ouvre le récapitulatif : le bon, le complément, la remise, le prix, le client', async () => {
    const { fixture, page, previews, settle, click } = await render();
    await fill(fixture, settle);

    await click('[data-substitution-propose]');

    expect(previews).toEqual([
      {
        lines: [
          {
            replaced: { sku: 'BAG-001-1', quantity: 2 },
            replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
          },
        ],
        pricing: 'as_ordered',
      },
    ]);
    expect(page.querySelector('[data-substitution-input]')).toBeNull();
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
    expect(text(page, '[data-supplement-priced]')).toContain('Au prix du 10 novembre 2026');
    expect(page.querySelector('[data-substitution-guard]')).not.toBeNull();
    expect(page.querySelector('[data-substitution-edit]')).not.toBeNull();
  });

  it('au prix d’origine, sans remise ni écart, le client paie la même chose', async () => {
    const { fixture, page, settle, click } = await render({
      preview: () =>
        Promise.resolve(
          possibleSubstitution({
            seen: { ...SUBSTITUTION_SEEN, ceilingCents: 0 },
            discountCents: 0,
          }),
        ),
    });
    await fill(fixture, settle);

    await click('[data-substitution-propose]');

    expect(text(page, '[data-substitution-client-change]')).toBe(
      'Le client paie la même chose sur sa facture du mois',
    );
    expect(page.querySelector('[data-supplement-ceiling]')).toBeNull();
  });

  it('au prix d’origine, ramené par la remise : la même chose sur la facture, sans les TTC des bons', async () => {
    const { fixture, page, settle, click } = await render({
      preview: () =>
        Promise.resolve(possibleSubstitution({ seen: { ...SUBSTITUTION_SEEN, ceilingCents: 80 } })),
    });
    await fill(fixture, settle);

    await click('[data-substitution-propose]');

    expect(text(page, '[data-substitution-client-change]')).toBe(
      'Le client paie la même chose sur sa facture du mois',
    );
  });

  it('au prix du remplacement, le récapitulatif dit le prix et l’écart à la hausse', async () => {
    const { fixture, page, previews, settle, click } = await render({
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

    await click('[data-substitution-propose]');

    expect(previews[0]?.pricing).toBe('replacement');
    expect(text(page, '[data-substitution-pricing-label]')).toBe(
      'Au prix de l’article de remplacement',
    );
    expect(text(page, '[data-substitution-client-change]')).toBe(
      `${euros(4_250)} → ${euros(4_316)} TTC (écart +${euros(66)})`,
    );
  });

  it('un refus s’affiche tel quel, et « Modifier » rend la saisie sans rien perdre', async () => {
    const refusal =
      'Au prix de l’article d’origine, le remplaçant ne tient pas : choisissez le prix de l’article de remplacement.';
    const { fixture, page, previews, settle, click } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await fill(fixture, settle);

    await click('[data-substitution-propose]');

    expect(text(page, '[data-substitution-refused]')).toBe(refusal);
    expect(page.querySelector('[data-substitution-preview]')).toBeNull();
    expect(page.querySelector<HTMLButtonElement>('[data-substitution-submit]')?.disabled).toBe(
      true,
    );

    await click('[data-substitution-edit]');

    expect(page.querySelector('[data-substitution-summary]')).toBeNull();
    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-replaced]').value(),
    ).toBe('BAG-001-1');
    expect(
      instance<FoldListboxComponent<SubstitutionPricing>>(
        fixture,
        '[data-substitution-pricing]',
      ).value(),
    ).toBe('as_ordered');
    expect(
      instance<FoldListboxComponent<string>>(fixture, '[data-substitution-reason-code]').value(),
    ).toBe('substitution_not_declared');
    expect(proposeButton(page)?.disabled).toBe(false);
    expect(previews).toHaveLength(1);
  });

  it('« Valider la proposition » envoie le `seen` affiché sous une clé d’intention, puis se ferme', async () => {
    const { fixture, proposed, closed, settle, click } = await render();
    await fill(fixture, settle);
    await click('[data-substitution-propose]');

    await click('[data-substitution-submit]');

    expect(proposed[0]?.payload).toEqual({
      lines: [
        {
          replaced: { sku: 'BAG-001-1', quantity: 2 },
          replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
        },
      ],
      pricing: 'as_ordered',
      reasonCode: 'substitution_not_declared',
      reason: '',
      seen: SUBSTITUTION_SEEN,
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual([true]);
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
