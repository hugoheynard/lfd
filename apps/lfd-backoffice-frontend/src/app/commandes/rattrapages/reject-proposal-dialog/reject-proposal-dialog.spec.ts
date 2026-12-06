import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type { RejectAdjustmentProposalPayload } from '@lfd/contracts';
import { FoldPanelRef, FoldTextareaComponent } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { proposal } from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { RejectProposalDialog } from './reject-proposal-dialog';

/**
 * Ce que ces cas tiennent : sans note, « Refuser » attend ; la note part
 * nettoyée sous une clé d'intention ; un refus du serveur reste dans le
 * dialogue et le réessai garde la clé ; un succès ferme sur `true`.
 */
async function render(refuse?: string) {
  const rejected: { id: string; payload: RejectAdjustmentProposalPayload; key: string }[] = [];
  const closed: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [RejectProposalDialog],
    providers: [
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          rejectProposal: (id: string, payload: RejectAdjustmentProposalPayload, key: string) => {
            rejected.push({ id, payload, key });
            return refuse === undefined
              ? Promise.resolve()
              : Promise.reject(
                  new HttpErrorResponse({ status: 409, error: { code: 'x', message: refuse } }),
                );
          },
        },
      },
      { provide: FoldPanelRef, useValue: { close: (value?: unknown) => closed.push(value) } },
    ],
  });
  const fixture = TestBed.createComponent(RejectProposalDialog);
  fixture.componentRef.setInput('data', { proposal: proposal() });
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const write = async (note: string): Promise<void> => {
    const textarea = fixture.debugElement.query(By.directive(FoldTextareaComponent))
      .componentInstance as FoldTextareaComponent;
    textarea.value.set(note);
    await settle();
  };
  const submit = async (): Promise<void> => {
    page.querySelector<HTMLButtonElement>('[data-reject-submit]')?.click();
    await settle();
  };
  return { page, rejected, closed, write, submit };
}

describe('RejectProposalDialog', () => {
  it('sans note, « Refuser » attend', async () => {
    const { page, write } = await render();

    expect(page.querySelector<HTMLButtonElement>('[data-reject-submit]')?.disabled).toBe(true);
    await write('   ');
    expect(page.querySelector<HTMLButtonElement>('[data-reject-submit]')?.disabled).toBe(true);
  });

  it('la note part nettoyée, sous une clé d’intention, et le dialogue se ferme', async () => {
    const { rejected, closed, write, submit } = await render();

    await write('  La commande est partie  ');
    await submit();

    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.id).toBe('prop_1');
    expect(rejected[0]?.payload).toEqual({ note: 'La commande est partie' });
    expect(rejected[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(closed).toEqual([true]);
  });

  it('un refus reste dans le dialogue, et le réessai garde la clé', async () => {
    const refusal = 'Cette proposition vient d’être décidée par quelqu’un d’autre.';
    const { page, rejected, closed, write, submit } = await render(refusal);

    await write('Non');
    await submit();
    expect(page.querySelector('[data-reject-error]')?.textContent).toContain(refusal);
    expect(closed).toEqual([]);

    await submit();
    expect(rejected[1]?.key).toBe(rejected[0]?.key);
  });
});
