import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CatalogItemView,
  ProposeSubstitutionPayload,
  SubstitutionArticlesPayload,
  SubstitutionPreviewView,
} from '@lfd/contracts';
import {
  FoldComboboxComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { AdminCatalogService } from '../../../commandes/catalog.service';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import {
  possibleSubstitution,
  SUBSTITUTION_ACT,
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
 * déduisent ; la saisie du SKU reste en repli si le catalogue ne se lit pas) ; l'aperçu dit la baisse
 * du bon remis, le complément, la remise de plafond et ce que le client paie
 * avant et après — ou le refus tel que le serveur le rédige ; « Proposer »
 * envoie le `seen` affiché sous une clé d'intention et ferme sur un succès.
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
  const previews: SubstitutionArticlesPayload[] = [];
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
          previewSubstitution: (_orderId: string, articles: SubstitutionArticlesPayload) => {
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
  await settle();
}

function readButton(page: HTMLElement): HTMLButtonElement | null {
  return page.querySelector<HTMLButtonElement>('[data-substitution-read-preview]');
}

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
    expect(readButton(page)?.disabled).toBe(true);
  });

  it('une quantité remplacée au-delà du bon remis ne se lit pas', async () => {
    const { fixture, page, settle } = await render();

    await fill(fixture, settle, 5);

    expect(readButton(page)?.disabled).toBe(true);
  });

  it('l’aperçu se lit de lui-même une fois la saisie complète, et le pied dit ce qui manque', async () => {
    const { fixture, page, previews, settle } = await render();
    const waiting = (): string | undefined =>
      page.querySelector('[data-substitution-waiting]')?.textContent?.trim();

    expect(waiting()).toContain('Choisissez l’article remplacé');
    await fill(fixture, settle);

    await vi.waitFor(() => expect(previews).toHaveLength(1));
    await settle();
    expect(waiting()).toBe('Choisissez un motif.');

    instance<FoldListboxComponent<string>>(
      fixture,
      '[data-substitution-reason-code]',
    ).selectionChange.emit('substitution_not_declared');
    await settle();
    expect(page.querySelector('[data-substitution-waiting]')).toBeNull();
    expect(page.querySelector<HTMLButtonElement>('[data-substitution-submit]')?.disabled).toBe(
      false,
    );
  });

  it('l’aperçu dit la baisse du bon, le complément, le plafond et ce que paie le client', async () => {
    const { fixture, page, previews, settle, click } = await render();
    await fill(fixture, settle);

    await click('[data-substitution-read-preview]');

    expect(previews).toEqual([
      {
        replaced: { sku: 'BAG-001-1', quantity: 2 },
        replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
      },
    ]);
    expect(page.querySelector('[data-substitution-note-change]')?.textContent).toBe(
      `${euros(4_250)} → ${euros(3_800)} TTC`,
    );
    expect(page.querySelector('[data-substitution-client-change]')?.textContent).toBe(
      `${euros(4_250)} → ${euros(4_250)} TTC`,
    );
    expect(page.querySelector('[data-supplement-ceiling]')?.textContent).toContain(
      `−${euros(60)} HT`,
    );
    expect(page.querySelector('[data-supplement-priced]')?.textContent).toContain(
      'Au prix du 10 novembre 2026',
    );
    expect(page.querySelector('[data-substitution-guard]')?.textContent).toContain(
      'jamais plus cher',
    );
  });

  it('le refus de l’aperçu s’affiche tel quel', async () => {
    const refusal = 'Le remplaçant n’a pas le taux de TVA de l’article remplacé.';
    const { fixture, page, settle, click } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await fill(fixture, settle);

    await click('[data-substitution-read-preview]');

    expect(page.querySelector('[data-substitution-refused]')?.textContent).toContain(refusal);
    expect(page.querySelector('[data-substitution-preview]')).toBeNull();
  });

  it('« Proposer » envoie le `seen` de l’aperçu sous une clé d’intention, puis se ferme', async () => {
    const { fixture, proposed, closed, settle, click } = await render();
    await fill(fixture, settle);
    await click('[data-substitution-read-preview]');
    instance<FoldListboxComponent<string>>(
      fixture,
      '[data-substitution-reason-code]',
    ).selectionChange.emit('substitution_not_declared');
    await settle();

    await click('[data-substitution-submit]');

    expect(proposed[0]?.payload).toEqual({
      replaced: { sku: 'BAG-001-1', quantity: 2 },
      replacement: { sku: 'PAI-002-1', quantity: 2, saleUnit: 'piece' },
      reasonCode: 'substitution_not_declared',
      reason: '',
      seen: SUBSTITUTION_ACT.seen,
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
