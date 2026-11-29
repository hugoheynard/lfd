import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  DeliveredCorrectionPreviewView,
  DeliveredQuantitiesPayload,
  ProposeDeliveredCorrectionPayload,
} from '@lfd/contracts';
import {
  FoldListboxComponent,
  FoldNumberInputComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { correctablePreview } from '../../__tests__/adjustment-proposal-fixture';
import type { DeliveredGestureDialogData } from '../../delivered-gesture';
import type { HandedOverNote } from '../../handed-over-note';
import { HandedOverNoteService } from '../../handed-over-note.service';
import { euros } from '../../invoice-dossier-format';
import { DeliveredCorrectionDialog } from './delivered-correction-dialog';

/**
 * Ce que ces cas tiennent : chaque article de la commande est pré-rempli à sa
 * quantité sur le bon remis ; l'aperçu se lit à la demande, avec le livré de
 * chaque article, et dit le bon remis et le bon corrigé ligne à ligne, le
 * facturable avant et après — ou le refus, ou l'échec, tels que le serveur
 * les rédige ; une quantité changée cache l'aperçu, et une réponse arrivée
 * après est jetée ; « Proposer » attend un aperçu et un motif, envoie le
 * `seen` affiché sous une clé gardée sur un réessai, et ferme sur un succès.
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

interface Setup {
  readonly note?: () => Promise<HandedOverNote>;
  readonly preview?: (
    departing: DeliveredQuantitiesPayload,
  ) => Promise<DeliveredCorrectionPreviewView>;
  readonly refusePropose?: string;
}

async function render(setup: Setup = {}) {
  const previews: DeliveredQuantitiesPayload[] = [];
  const proposed: { orderId: string; payload: ProposeDeliveredCorrectionPayload; key: string }[] =
    [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [DeliveredCorrectionDialog],
    providers: [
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
              : setup.preview(departing);
          },
          proposeDeliveredCorrection: (
            orderId: string,
            payload: ProposeDeliveredCorrectionPayload,
            key: string,
          ) => {
            proposed.push({ orderId, payload, key });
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
  const fixture = TestBed.createComponent(DeliveredCorrectionDialog);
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

function quantityField(
  fixture: ComponentFixture<DeliveredCorrectionDialog>,
  sku: string,
): FoldNumberInputComponent {
  return fixture.debugElement.query(By.css(`[data-delivered-quantity="${sku}"]`))
    .componentInstance as FoldNumberInputComponent;
}

async function chooseReason(
  fixture: ComponentFixture<DeliveredCorrectionDialog>,
  settle: () => Promise<void>,
): Promise<void> {
  (
    fixture.debugElement.query(By.css('[data-delivered-reason-code]'))
      .componentInstance as FoldListboxComponent<string>
  ).selectionChange.emit('shortfall_not_declared');
  await settle();
}

function submit(page: HTMLElement): HTMLButtonElement | null {
  return page.querySelector<HTMLButtonElement>('[data-delivered-submit]');
}

describe('DeliveredCorrectionDialog', () => {
  it('pré-remplit chaque article au bon remis, et ne lit rien avant qu’on le demande', async () => {
    const { fixture, page, previews } = await render();

    expect(quantityField(fixture, 'VIE-001-1').value()).toBe(5);
    expect(quantityField(fixture, 'SAU-001-1').value()).toBe(500);
    expect(quantityField(fixture, 'SAU-001-1').label()).toBe('Saumon, en grammes');
    expect(page.querySelector('[data-delivered-intro]')?.textContent).toContain(
      'pré-rempli au bon remis CMD-2026-0042-1',
    );
    expect(previews).toEqual([]);
    expect(submit(page)?.disabled).toBe(true);
  });

  it('l’aperçu dit le bon remis et le bon corrigé, et « Proposer » attend le motif', async () => {
    const { fixture, page, previews, settle, click } = await render();
    quantityField(fixture, 'VIE-001-1').value.set(3);
    await settle();

    await click('[data-delivered-read-preview]');

    expect(previews).toEqual([
      [
        { sku: 'VIE-001-1', quantity: 3 },
        { sku: 'SAU-001-1', quantity: 500 },
      ],
    ]);
    const preview = page.querySelector('[data-delivered-preview]')?.textContent ?? '';
    expect(preview).toContain('Croissant');
    expect(page.querySelector('[data-delivered-before]')?.textContent).toBe(`${euros(4_250)} TTC`);
    expect(page.querySelector('[data-delivered-after]')?.textContent).toBe(`${euros(2_550)} TTC`);
    expect(page.querySelector('[data-delivered-guard]')?.textContent).toContain(
      'Le bon remis prendra une nouvelle version',
    );
    expect(submit(page)?.disabled).toBe(true);

    await chooseReason(fixture, settle);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('le refus de l’aperçu s’affiche tel quel, et « Proposer » reste fermé', async () => {
    const refusal = 'Rien ne change par rapport au bon remis.';
    const { fixture, page, settle, click } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });
    await chooseReason(fixture, settle);

    await click('[data-delivered-read-preview]');

    expect(page.querySelector('[data-delivered-refused]')?.textContent).toContain(refusal);
    expect(page.querySelector('[data-delivered-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('un aperçu refusé en 400 se dit avec la phrase du serveur', async () => {
    const { page, click } = await render({
      preview: () =>
        Promise.reject(
          new HttpErrorResponse({
            status: 400,
            error: { message: 'Le livré dépasse la commande pour VIE-001-1.' },
          }),
        ),
    });

    await click('[data-delivered-read-preview]');

    expect(page.querySelector('[data-delivered-preview-error]')?.textContent).toContain(
      'Le livré dépasse la commande pour VIE-001-1.',
    );
  });

  it('une quantité changée cache l’aperçu, et une réponse arrivée après est jetée', async () => {
    let release: (view: DeliveredCorrectionPreviewView) => void = () => undefined;
    const { fixture, page, settle, click } = await render({
      preview: () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    });

    await click('[data-delivered-read-preview]');
    quantityField(fixture, 'VIE-001-1').value.set(2);
    await settle();
    release(correctablePreview());
    await settle();

    expect(page.querySelector('[data-delivered-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('un livré au-delà de la commande ne se lit pas', async () => {
    const { fixture, page, settle } = await render();
    quantityField(fixture, 'VIE-001-1').value.set(6);
    await settle();

    expect(page.querySelector<HTMLButtonElement>('[data-delivered-read-preview]')?.disabled).toBe(
      true,
    );
  });

  it('« Proposer » envoie le `seen` de l’aperçu, puis se ferme', async () => {
    const { fixture, page, proposed, closed, settle, click } = await render();
    quantityField(fixture, 'VIE-001-1').value.set(3);
    await settle();
    await click('[data-delivered-read-preview]');
    await chooseReason(fixture, settle);
    const reason = fixture.debugElement.query(By.directive(FoldTextareaComponent))
      .componentInstance as FoldTextareaComponent;
    reason.value.set('  Deux croissants restés au labo  ');
    await settle();

    submit(page)?.click();
    await settle();

    expect(proposed).toHaveLength(1);
    expect(proposed[0]?.orderId).toBe('ord_1');
    expect(proposed[0]?.payload).toEqual({
      departing: [
        { sku: 'VIE-001-1', quantity: 3 },
        { sku: 'SAU-001-1', quantity: 500 },
      ],
      reasonCode: 'shortfall_not_declared',
      reason: 'Deux croissants restés au labo',
      seen: { billableBeforeCents: 4_250, billableAfterCents: 2_550 },
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual([true]);
  });

  it('un refus reste dans le dialogue, et le réessai garde la clé', async () => {
    const refusal = 'Une proposition attend déjà sur cette commande.';
    const { fixture, page, proposed, closed, settle, click } = await render({
      refusePropose: refusal,
    });
    await click('[data-delivered-read-preview]');
    await chooseReason(fixture, settle);

    submit(page)?.click();
    await settle();
    expect(page.querySelector('[data-delivered-error]')?.textContent).toContain(refusal);
    expect(closed).toEqual([]);

    submit(page)?.click();
    await settle();
    expect(proposed).toHaveLength(2);
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
  });

  it('un bon remis illisible se dit, avec « Réessayer »', async () => {
    const { page } = await render({
      note: () =>
        Promise.reject(new HttpErrorResponse({ status: 403, error: { message: 'Accès refusé.' } })),
    });

    expect(page.querySelector('fold-empty-state')?.textContent).toContain('Accès refusé.');
    expect(page.querySelector('[data-delivered-quantity]')).toBeNull();
  });
});
