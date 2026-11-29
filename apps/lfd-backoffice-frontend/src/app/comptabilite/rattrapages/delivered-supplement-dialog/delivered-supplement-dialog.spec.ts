import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  DeliveredSupplementPreviewView,
  ProposeDeliveredSupplementPayload,
  SupplementLinesPayload,
} from '@lfd/contracts';
import {
  FoldInputComponent,
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { possibleSupplement } from '../../__tests__/adjustment-proposal-fixture';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import { DeliveredSupplementDialog } from './delivered-supplement-dialog';

/**
 * Ce que ces cas tiennent : l'article se désigne par sa référence, son unité
 * et sa quantité ; l'aperçu ne se lit qu'avec les trois, et dit le prix au
 * jour de la passation de l'origine, sans port, ses lignes — ou le refus tel
 * que le serveur le rédige ; une saisie changée cache l'aperçu ; « Proposer »
 * attend un aperçu et un motif (« Autre » exige sa précision), envoie le
 * `seen` affiché sous une clé gardée sur un réessai, et ferme sur un succès.
 */

const DATA: DeliveredGestureDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
};

interface Setup {
  readonly preview?: () => Promise<DeliveredSupplementPreviewView>;
  readonly refusePropose?: string;
}

async function render(setup: Setup = {}) {
  const previews: SupplementLinesPayload[] = [];
  const proposed: { payload: ProposeDeliveredSupplementPayload; key: string }[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [DeliveredSupplementDialog],
    providers: [
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          previewSupplement: (_orderId: string, lines: SupplementLinesPayload) => {
            previews.push(lines);
            return setup.preview === undefined
              ? Promise.resolve(possibleSupplement())
              : setup.preview();
          },
          proposeSupplement: (
            _orderId: string,
            payload: ProposeDeliveredSupplementPayload,
            key: string,
          ) => {
            proposed.push({ payload, key });
            return setup.refusePropose === undefined
              ? Promise.resolve({ id: 'prop_1' })
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { code: 'x', message: setup.refusePropose },
                  }),
                );
          },
        },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  const fixture = TestBed.createComponent(DeliveredSupplementDialog);
  fixture.componentRef.setInput('data', DATA);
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

function instance<T>(fixture: ComponentFixture<DeliveredSupplementDialog>, selector: string): T {
  return fixture.debugElement.query(By.css(selector)).componentInstance as T;
}

async function fill(
  fixture: ComponentFixture<DeliveredSupplementDialog>,
  settle: () => Promise<void>,
): Promise<void> {
  instance<FoldInputComponent>(fixture, '[data-supplement-sku]').value.set('  VIE-001-1 ');
  instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(2);
  await settle();
}

async function chooseReason(
  fixture: ComponentFixture<DeliveredSupplementDialog>,
  code: string,
  settle: () => Promise<void>,
): Promise<void> {
  instance<FoldListboxComponent<string>>(
    fixture,
    '[data-supplement-reason-code]',
  ).selectionChange.emit(code);
  await settle();
}

function submit(page: HTMLElement): HTMLButtonElement | null {
  return page.querySelector<HTMLButtonElement>('[data-supplement-submit]');
}

describe('DeliveredSupplementDialog', () => {
  it('ne lit l’aperçu qu’avec la référence et une quantité', async () => {
    const { fixture, page, settle } = await render();
    const read = (): HTMLButtonElement | null =>
      page.querySelector<HTMLButtonElement>('[data-supplement-read-preview]');
    expect(read()?.disabled).toBe(true);

    await fill(fixture, settle);
    expect(read()?.disabled).toBe(false);
    expect(submit(page)?.disabled).toBe(true);
  });

  it('l’aperçu dit le prix au jour de la passation, sans port, et ses lignes', async () => {
    const { fixture, page, previews, settle, click } = await render();
    await fill(fixture, settle);

    await click('[data-supplement-read-preview]');

    expect(previews).toEqual([[{ sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' }]]);
    expect(page.querySelector('[data-supplement-priced]')?.textContent).toContain(
      'Au prix du 10 novembre 2026',
    );
    expect(page.querySelector('[data-supplement-day]')?.textContent).toContain(
      'Remis le 12 novembre 2026',
    );
    expect(page.querySelector('[data-supplement-fee]')?.textContent).toContain(
      'Sans frais de port.',
    );
    expect(page.querySelector('[data-supplement-preview]')?.textContent).toContain('Croissant');
    expect(page.querySelector('[data-supplement-guard]')?.textContent).toContain(
      'sur la même facture',
    );
  });

  it('un article au poids part en grammes', async () => {
    const { fixture, previews, settle, click } = await render();
    await fill(fixture, settle);
    instance<FoldListboxComponent<string>>(fixture, '[data-supplement-unit]').selectionChange.emit(
      'weight',
    );
    await settle();

    await click('[data-supplement-read-preview]');

    expect(previews[0]).toEqual([{ sku: 'VIE-001-1', quantity: 2, saleUnit: 'weight' }]);
  });

  it('le refus de l’aperçu s’affiche tel quel', async () => {
    const refusal = 'Le tarif de Croissant au 10 novembre 2026 est inconnu.';
    const { fixture, page, settle, click } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await fill(fixture, settle);

    await click('[data-supplement-read-preview]');

    expect(page.querySelector('[data-supplement-refused]')?.textContent).toContain(refusal);
    expect(submit(page)?.disabled).toBe(true);
  });

  it('une quantité changée cache l’aperçu', async () => {
    const { fixture, page, settle, click } = await render();
    await fill(fixture, settle);
    await click('[data-supplement-read-preview]');
    expect(page.querySelector('[data-supplement-priced]')).not.toBeNull();

    instance<FoldNumberInputComponent>(fixture, '[data-supplement-quantity]').value.set(3);
    await settle();

    expect(page.querySelector('[data-supplement-priced]')).toBeNull();
  });

  it('« Autre » exige sa précision avant « Proposer »', async () => {
    const { fixture, page, settle, click } = await render();
    await fill(fixture, settle);
    await click('[data-supplement-read-preview]');

    await chooseReason(fixture, 'other', settle);

    expect(submit(page)?.disabled).toBe(true);
  });

  it('« Proposer » envoie le `seen` de l’aperçu sous une clé gardée, puis se ferme', async () => {
    const refusal = 'La commande d’origine a changé depuis la proposition.';
    const { fixture, page, proposed, closed, settle, click } = await render({
      refusePropose: refusal,
    });
    await fill(fixture, settle);
    await click('[data-supplement-read-preview]');
    await chooseReason(fixture, 'surplus_not_declared', settle);

    submit(page)?.click();
    await settle();
    submit(page)?.click();
    await settle();

    expect(proposed[0]?.payload).toEqual({
      lines: [{ sku: 'VIE-001-1', quantity: 2, saleUnit: 'piece' }],
      reasonCode: 'surplus_not_declared',
      reason: '',
      seen: {
        totalHtCents: 250,
        totalCents: 264,
        unitPrices: [{ sku: 'VIE-001-1', unitPriceMillicents: 125_000 }],
      },
    });
    expect(page.querySelector('[data-supplement-error]')?.textContent).toContain(refusal);
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
    expect(closed).toEqual([]);
  });

  it('un succès ferme le dialogue sur `true`', async () => {
    const { fixture, page, closed, settle, click } = await render();
    await fill(fixture, settle);
    await click('[data-supplement-read-preview]');
    await chooseReason(fixture, 'surplus_not_declared', settle);

    submit(page)?.click();
    await settle();

    expect(closed).toEqual([true]);
  });
});
