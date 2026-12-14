import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  ObservedCancellationCause,
  ObservedCancellationPreviewView,
  ProposeObservedCancellationPayload,
} from '@lfd/contracts';
import {
  FoldCheckboxComponent,
  FoldListboxComponent,
  FoldPanelRef,
  FoldTextareaComponent,
} from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { closablePreview } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { euros } from '../../../comptabilite/invoice-dossier-format';
import {
  ObservedCancellationDialog,
  type ObservedCancellationDialogData,
} from './observed-cancellation-dialog';

/** Un montant tel que l'écran l'écrit (l'espace avant « € » est insécable). */
const E = euros(4_250);
/**
 * Ce que ces cas tiennent : l'aperçu se relit à chaque cause et à chaque
 * commande gardée, et seulement quand la cible est complète ; il dit l'étape
 * de l'atelier, la marchandise et l'argent, ou le refus du serveur tel quel ;
 * « Proposer » n'est cliquable que sur un aperçu qui le permet, envoie le
 * `seen` de l'aperçu affiché, la case décochée par défaut, sous une clé gardée
 * sur un réessai ; un refus reste dans le dialogue ; un succès le ferme.
 */

const DATA: ObservedCancellationDialogData = {
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  payerName: 'Café des Arts',
  keptChoices: [{ orderId: 'ord_2', label: `CMD-2026-0043 — livré le 12 nov. 2026 — ${E}` }],
};

interface PreviewCall {
  readonly cause: ObservedCancellationCause;
  readonly kept: string | null;
}

interface Setup {
  /** La validation à quatre yeux ; allumée par défaut, comme une ligne absente. */
  readonly fourEyes?: boolean;
  readonly refuseCode?: string;
  readonly preview?: (call: PreviewCall) => Promise<ObservedCancellationPreviewView>;
  readonly refusePropose?: string;
  readonly data?: ObservedCancellationDialogData;
}

async function render(setup: Setup = {}) {
  const previews: PreviewCall[] = [];
  const proposed: { orderId: string; payload: ProposeObservedCancellationPayload; key: string }[] =
    [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [ObservedCancellationDialog],
    providers: [
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          previewObservedCancellation: (
            _orderId: string,
            cause: ObservedCancellationCause,
            kept: string | null,
          ) => {
            previews.push({ cause, kept });
            return setup.preview === undefined
              ? Promise.resolve(closablePreview())
              : setup.preview({ cause, kept });
          },
          adjustmentFourEyes: () => Promise.resolve({ enabled: setup.fourEyes ?? true }),
          proposeObservedCancellation: (
            orderId: string,
            payload: ProposeObservedCancellationPayload,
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
        },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  const fixture = TestBed.createComponent(ObservedCancellationDialog);
  fixture.componentRef.setInput('data', setup.data ?? DATA);
  fixture.detectChanges();
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return {
    fixture,
    page: fixture.nativeElement as HTMLElement,
    previews,
    proposed,
    closed,
    settle,
  };
}

function listbox<T>(fixture: ComponentFixture<ObservedCancellationDialog>, selector: string) {
  return fixture.debugElement.query(By.css(selector)).componentInstance as FoldListboxComponent<T>;
}

async function chooseCause(
  fixture: ComponentFixture<ObservedCancellationDialog>,
  cause: ObservedCancellationCause,
  settle: () => Promise<void>,
): Promise<void> {
  listbox<ObservedCancellationCause>(fixture, '[data-observed-cause]').selectionChange.emit(cause);
  await settle();
}

function submit(page: HTMLElement): HTMLButtonElement | null {
  return page.querySelector<HTMLButtonElement>('[data-observed-submit]');
}

describe('ObservedCancellationDialog', () => {
  it('ne lit rien tant qu’aucune cause n’est choisie, et « Proposer » attend', async () => {
    const { page, previews } = await render();

    expect(previews).toEqual([]);
    expect(submit(page)?.disabled).toBe(true);
    expect(page.querySelector('[data-observed-irreversible]')).toBeNull();
  });

  it('une cause choisie lit l’aperçu et dit l’atelier, la marchandise et l’argent', async () => {
    const { fixture, page, previews, settle } = await render();

    await chooseCause(fixture, 'customer_absent', settle);

    expect(previews).toEqual([{ cause: 'customer_absent', kept: null }]);
    expect(page.querySelector('[data-observed-stage]')?.textContent).toContain(
      'Produite, pas colisée.',
    );
    expect(page.querySelector('[data-observed-goods]')?.textContent).toContain('revient au stock');
    expect(page.querySelector('[data-observed-settlement]')?.textContent).toContain(
      `Au compte — ${E}`,
    );
    expect(page.querySelector('[data-observed-money]')?.textContent).toContain(
      'La ligne d’encaissement est fermée',
    );
    expect(page.querySelector('[data-observed-irreversible]')?.textContent).toContain(
      'Une annulation ne se défait pas.',
    );
    expect(submit(page)?.disabled).toBe(false);
  });

  it('un doublon attend sa commande gardée, puis relit l’aperçu avec elle', async () => {
    const { fixture, page, previews, settle } = await render();

    await chooseCause(fixture, 'duplicate', settle);
    expect(previews).toEqual([]);
    expect(submit(page)?.disabled).toBe(true);

    listbox<string>(fixture, '[data-observed-kept]').selectionChange.emit('ord_2');
    await settle();

    expect(previews).toEqual([{ cause: 'duplicate', kept: 'ord_2' }]);
    expect(submit(page)?.disabled).toBe(false);
  });

  it('un doublon sans autre bon du client le dit, et ne propose rien', async () => {
    const { fixture, page, previews, settle } = await render({
      data: { ...DATA, keptChoices: [] },
    });

    await chooseCause(fixture, 'duplicate', settle);

    expect(page.querySelector('[data-observed-no-kept]')).not.toBeNull();
    expect(page.querySelector('[data-observed-kept]')).toBeNull();
    expect(previews).toEqual([]);
    expect(submit(page)?.disabled).toBe(true);
  });

  it('depuis « À constater », le doublon sans autre bon le dit sans renvoyer à une clôture', async () => {
    const { fixture, page, settle } = await render({
      data: { ...DATA, keptChoices: [], keptScope: 'unconfirmed' },
    });

    await chooseCause(fixture, 'duplicate', settle);

    const callout = page.querySelector('[data-observed-no-kept]')?.textContent ?? '';
    expect(callout).toContain('Aucun autre bon de ce client n’attend d’être constaté');
    expect(callout).not.toContain('clôture');
  });

  it('le refus de l’aperçu s’affiche tel quel, et « Proposer » reste fermé', async () => {
    const refusal = 'Un bac de livraison est chargé : déchargez le bac au dépôt, puis recommencez.';
    const { fixture, page, settle } = await render({
      preview: () => Promise.resolve({ kind: 'refused', code: 'x', message: refusal }),
    });

    await chooseCause(fixture, 'not_delivered_by_us', settle);

    expect(page.querySelector('[data-observed-refused]')?.textContent).toContain(refusal);
    expect(page.querySelector('[data-observed-preview]')).toBeNull();
    expect(submit(page)?.disabled).toBe(true);
  });

  it('un aperçu illisible se dit et se relit', async () => {
    let calls = 0;
    const { fixture, page, settle } = await render({
      preview: () => {
        calls += 1;
        return calls === 1
          ? Promise.reject(
              new HttpErrorResponse({ status: 404, error: { message: 'Commande inconnue.' } }),
            )
          : Promise.resolve(closablePreview());
      },
    });

    await chooseCause(fixture, 'customer_absent', settle);
    expect(page.querySelector('[data-observed-preview-error]')?.textContent).toContain(
      'Commande inconnue.',
    );

    page.querySelector<HTMLButtonElement>('[data-observed-preview-error] button')?.click();
    await settle();
    expect(page.querySelector('[data-observed-preview]')).not.toBeNull();
  });

  it('une réponse arrivée après un autre choix ne s’affiche pas', async () => {
    let releaseFirst: (view: ObservedCancellationPreviewView) => void = () => undefined;
    const { fixture, page, settle } = await render({
      preview: ({ cause }) =>
        cause === 'customer_absent'
          ? new Promise((resolve) => {
              releaseFirst = resolve;
            })
          : Promise.resolve(closablePreview({ workshopStage: 'not_produced' })),
    });

    await chooseCause(fixture, 'customer_absent', settle);
    listbox<ObservedCancellationCause>(fixture, '[data-observed-cause]').selectionChange.emit(
      'not_delivered_by_us',
    );
    await settle();
    releaseFirst(closablePreview({ workshopStage: 'packed', packedAt: null }));
    await settle();

    expect(page.querySelector('[data-observed-stage]')?.textContent).toContain(
      'Pas encore produite.',
    );
  });

  it('« Proposer » envoie le `seen` de l’aperçu, la case décochée, puis se ferme', async () => {
    const { fixture, page, proposed, closed, settle } = await render();
    await chooseCause(fixture, 'customer_absent', settle);
    const reason = fixture.debugElement.query(By.directive(FoldTextareaComponent))
      .componentInstance as FoldTextareaComponent;
    reason.value.set('  Personne au comptoir  ');
    await settle();

    submit(page)?.click();
    await settle();

    expect(proposed).toHaveLength(1);
    expect(proposed[0]?.orderId).toBe('ord_1');
    expect(proposed[0]?.payload).toEqual({
      cause: 'customer_absent',
      keptOrderId: null,
      reason: 'Personne au comptoir',
      notifyCustomer: false,
      seen: { regime: 'account', totalCents: 4_250, capturedCents: 0 },
    });
    expect(proposed[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual(['proposed']);
  });

  it('« Autre » demande sa précision : « Proposer » attend qu’elle soit écrite', async () => {
    const { fixture, page, proposed, settle } = await render();
    await chooseCause(fixture, 'other', settle);
    const reason = fixture.debugElement.query(By.directive(FoldTextareaComponent))
      .componentInstance as FoldTextareaComponent;

    expect(reason.required()).toBe(true);
    expect(submit(page)?.disabled).toBe(true);

    reason.value.set('Chantier fermé ce jour-là');
    await settle();
    submit(page)?.click();
    await settle();

    expect(proposed[0]?.payload).toMatchObject({
      cause: 'other',
      reason: 'Chantier fermé ce jour-là',
    });
  });

  it('« Prévenir le client par e-mail » cochée part dans la proposition', async () => {
    const { fixture, page, proposed, settle } = await render();
    await chooseCause(fixture, 'customer_absent', settle);
    const notify = fixture.debugElement.query(By.directive(FoldCheckboxComponent))
      .componentInstance as FoldCheckboxComponent;
    expect(notify.checked()).toBe(false);
    notify.checked.set(true);
    await settle();

    submit(page)?.click();
    await settle();

    expect(proposed[0]?.payload.notifyCustomer).toBe(true);
  });

  it('un refus reste dans le dialogue, et le réessai garde la clé', async () => {
    const refusal = 'Une proposition attend déjà sur cette commande.';
    const { fixture, page, proposed, closed, settle } = await render({ refusePropose: refusal });
    await chooseCause(fixture, 'customer_absent', settle);

    submit(page)?.click();
    await settle();
    expect(page.querySelector('[data-observed-error]')?.textContent).toContain(refusal);
    expect(closed).toEqual([]);

    submit(page)?.click();
    await settle();
    expect(proposed).toHaveLength(2);
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
  });

  it('validation à quatre yeux éteinte : le bouton dit « Appliquer », et ferme sur « appliquée »', async () => {
    const { fixture, page, closed, settle } = await render({ fourEyes: false });
    await chooseCause(fixture, 'customer_absent', settle);

    expect(submit(page)?.textContent?.trim()).toBe('Appliquer');
    submit(page)?.click();
    await settle();

    expect(closed).toEqual(['applied']);
  });

  it('allumée, le bouton dit « Proposer »', async () => {
    const { page } = await render();

    expect(submit(page)?.textContent?.trim()).toBe('Proposer');
  });

  it('une validation interrompue dit que la correction attend, et le réessai garde la clé', async () => {
    const { fixture, page, proposed, closed, settle } = await render({
      fourEyes: false,
      refusePropose: 'La validation n’a pas abouti : validez de nouveau pour l’achever.',
      refuseCode: 'accounting.proposal.execution_interrupted',
    });
    await chooseCause(fixture, 'customer_absent', settle);

    submit(page)?.click();
    await settle();
    expect(page.querySelector('[data-observed-error]')?.textContent).toContain(
      'La correction est enregistrée mais pas appliquée : réessayez.',
    );
    expect(closed).toEqual([]);

    submit(page)?.click();
    await settle();
    expect(proposed[1]?.key).toBe(proposed[0]?.key);
  });
});
