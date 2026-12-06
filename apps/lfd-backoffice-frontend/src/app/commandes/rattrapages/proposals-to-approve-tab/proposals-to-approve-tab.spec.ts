import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import type { AdjustmentProposalApprovalView, AdjustmentProposalView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import {
  AccountingAdjustmentsService,
  type AdjustmentProposalsRequest,
} from '../../../comptabilite/accounting-adjustments.service';
import {
  CORRECTION_ACT,
  proposal,
  proposalsPage,
  SUPPLEMENT_ACT,
} from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { RejectProposalDialog } from '../reject-proposal-dialog/reject-proposal-dialog';
import { ProposalsToApproveTab } from './proposals-to-approve-tab';

/**
 * Ce que ces cas tiennent : les validations en cours d'abord, avec « Valider
 * de nouveau pour l'achever » et sans « Refuser » ; le compteur rendu à la
 * page à chaque lecture ; le vide et l'échec dits par fold ; sans le droit de
 * valider, aucun geste et une phrase le dit ; une proposition de l'appelant ne
 * se valide qu'avec le droit propre, ne se refuse jamais, et l'écran le dit ;
 * « Valider » part sous une clé d'intention, « déjà validée » se dit sans
 * erreur, un refus du serveur s'affiche tel quel ; « Refuser » ouvre son
 * dialogue et relit. La confirmation et l'annonce suivent le geste : un
 * livré corrigé ou un complément ne se disent jamais « annulés ».
 */

const APPROVER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments_approval:write',
];

interface Setup {
  readonly executing?: readonly AdjustmentProposalView[];
  readonly pending?: readonly AdjustmentProposalView[] | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly approval?: AdjustmentProposalApprovalView | string;
  readonly rejected?: boolean;
}

async function render(setup: Setup) {
  const reads: AdjustmentProposalsRequest[] = [];
  const approved: { id: string; key: string }[] = [];
  const opened: { component: unknown; data: unknown }[] = [];
  const toasts: string[] = [];
  const counts: number[] = [];
  TestBed.configureTestingModule({
    imports: [ProposalsToApproveTab],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          proposals: (request: AdjustmentProposalsRequest) => {
            reads.push(request);
            if (request.status === 'executing') {
              return Promise.resolve(proposalsPage(setup.executing ?? []));
            }
            return setup.pending === 'fail'
              ? Promise.reject(new Error('down'))
              : Promise.resolve(proposalsPage(setup.pending ?? []));
          },
          approveProposal: (id: string, key: string) => {
            approved.push({ id, key });
            const outcome = setup.approval ?? {
              adjustmentId: 'adj_1',
              alreadyApproved: false,
              result: {},
            };
            return typeof outcome === 'string'
              ? Promise.reject(
                  new HttpErrorResponse({ status: 409, error: { code: 'x', message: outcome } }),
                )
              : Promise.resolve(outcome);
          },
        },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => setup.permissions.includes(p) },
      },
      {
        provide: NotifyService,
        useValue: { success: (message: string) => toasts.push(message), error: () => undefined },
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: { data: unknown }) => {
            opened.push({ component, data: options.data });
            return { closed: Promise.resolve(setup.rejected) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProposalsToApproveTab);
  fixture.componentInstance.countChange.subscribe((count) => counts.push(count));
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const confirm = async (id: string): Promise<void> => {
    const host = fixture.debugElement.query(By.css(`[data-approve-proposal="${id}"]`));
    (host.componentInstance as FoldInlineConfirmComponent).confirmed.emit('');
    await settle();
  };
  return { fixture, page, reads, approved, opened, toasts, counts, settle, confirm };
}

describe('ProposalsToApproveTab', () => {
  it('montre les validations en cours d’abord, et rend le compteur à la page', async () => {
    const executing = proposal({
      id: 'prop_x',
      orderReference: 'CMD-2026-0050',
      status: 'executing',
      executingSince: '2026-11-29T10:00:00.000Z',
    });
    const { page, reads, counts } = await render({
      executing: [executing],
      pending: [proposal()],
      permissions: APPROVER,
    });

    const cards = [...page.querySelectorAll('[data-proposal]')].map((card) =>
      card.getAttribute('data-proposal'),
    );
    expect(cards).toEqual(['prop_x', 'prop_1']);
    expect(page.querySelector('[data-proposal-executing="prop_x"]')?.textContent).toContain(
      'rechargez dans un instant',
    );
    expect(page.querySelector('[data-approve-proposal="prop_x"]')?.textContent).toContain(
      'Valider de nouveau pour l’achever',
    );
    expect(page.querySelector('[data-reject-proposal="prop_x"]')).toBeNull();
    expect(page.querySelector('[data-reject-proposal="prop_1"]')).not.toBeNull();
    expect(reads.map((read) => [read.status, read.mine])).toEqual([
      ['executing', false],
      ['pending', false],
    ]);
    expect(counts).toEqual([2]);
  });

  it('le vide se dit', async () => {
    const { page, counts } = await render({ permissions: APPROVER });

    expect(page.textContent).toContain('Rien à valider');
    expect(counts).toEqual([0]);
  });

  it('une lecture refusée se dit, avec « Réessayer »', async () => {
    const { page } = await render({ pending: 'fail', permissions: APPROVER });

    expect(page.textContent).toContain('Impossible de lire les propositions à valider');
    expect(page.querySelector('fold-empty-state button')).not.toBeNull();
  });

  it('sans le droit de valider : aucun geste, et une phrase le dit', async () => {
    const { page } = await render({
      pending: [proposal()],
      permissions: ['b2b_accounting_adjustments:read'],
    });

    expect(page.querySelector('[data-approval-needs-right]')).not.toBeNull();
    expect(page.querySelector('[data-approve-proposal]')).toBeNull();
    expect(page.querySelector('[data-reject-proposal]')).toBeNull();
  });

  it('sa propre proposition, sans le droit propre : ni « Valider » ni « Refuser »', async () => {
    const { page } = await render({ pending: [proposal({ mine: true })], permissions: APPROVER });

    expect(page.querySelector('[data-approve-proposal]')).toBeNull();
    expect(page.querySelector('[data-reject-proposal]')).toBeNull();
    expect(page.querySelector('[data-proposal-mine="prop_1"]')?.textContent).toContain(
      'le droit « Valider ses propres rattrapages »',
    );
  });

  it('sa propre proposition, avec le droit propre : « Valider », jamais « Refuser »', async () => {
    const { page } = await render({
      pending: [proposal({ mine: true })],
      permissions: [...APPROVER, 'b2b_accounting_adjustments_self_approval:write'],
    });

    expect(page.querySelector('[data-approve-proposal="prop_1"]')).not.toBeNull();
    expect(page.querySelector('[data-reject-proposal]')).toBeNull();
    expect(page.querySelector('[data-proposal-mine="prop_1"]')?.textContent).toContain(
      'vous pouvez la valider vous-même',
    );
  });

  it('« Valider » part sous une clé d’intention, le dit, et relit', async () => {
    const { approved, toasts, reads, confirm } = await render({
      pending: [proposal()],
      permissions: APPROVER,
    });

    await confirm('prop_1');

    expect(approved).toHaveLength(1);
    expect(approved[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(toasts).toEqual(['Validée : la commande CMD-2026-0042 est annulée.']);
    expect(reads).toHaveLength(4);
  });

  it('une proposition déjà validée se dit sans erreur', async () => {
    const { toasts, confirm } = await render({
      pending: [proposal()],
      permissions: APPROVER,
      approval: { adjustmentId: 'adj_1', alreadyApproved: true, result: {} },
    });

    await confirm('prop_1');

    expect(toasts).toEqual(['La proposition de la commande CMD-2026-0042 était déjà validée.']);
  });

  it('le refus du serveur s’affiche tel quel, et le réessai garde la clé', async () => {
    const refusal = 'La validation n’a pas abouti : validez de nouveau pour l’achever.';
    const { page, approved, toasts, confirm } = await render({
      pending: [proposal()],
      permissions: APPROVER,
      approval: refusal,
    });

    await confirm('prop_1');
    expect(page.querySelector('[data-proposal-refusal]')?.textContent).toContain(refusal);
    expect(toasts).toEqual([]);

    await confirm('prop_1');
    expect(approved[1]?.key).toBe(approved[0]?.key);
  });

  it('« Refuser » ouvre son dialogue, puis le dit et relit', async () => {
    const { page, opened, toasts, reads, settle } = await render({
      pending: [proposal()],
      permissions: APPROVER,
      rejected: true,
    });

    page.querySelector<HTMLButtonElement>('[data-reject-proposal="prop_1"]')?.click();
    await settle();

    expect(opened[0]?.component).toBe(RejectProposalDialog);
    expect(toasts).toEqual(['Proposition de la commande CMD-2026-0042 refusée.']);
    expect(reads).toHaveLength(4);
  });

  it('la confirmation suit le geste : un livré corrigé n’est pas une annulation', async () => {
    const { fixture, page } = await render({
      pending: [proposal({ act: CORRECTION_ACT })],
      permissions: APPROVER,
    });

    const confirm = fixture.debugElement.query(By.css('[data-approve-proposal="prop_1"]'))
      .componentInstance as FoldInlineConfirmComponent;
    expect(confirm.message()).toBe(
      'Le bon remis de la commande CMD-2026-0042 prendra une nouvelle version, et la facture ' +
        'suivra le livré corrigé.',
    );
    expect(confirm.labels()?.confirm).toBe('Valider la correction');
    expect(page.textContent).not.toContain('sera annulée');
  });

  it('un complément validé se dit avec son numéro', async () => {
    const { toasts, confirm } = await render({
      pending: [proposal({ act: SUPPLEMENT_ACT })],
      permissions: APPROVER,
      approval: {
        adjustmentId: 'adj_1',
        alreadyApproved: false,
        result: { supplementOrderId: 'ord_9', supplementOrderNumber: 'CMD-2026-0050' },
      },
    });

    await confirm('prop_1');

    expect(toasts).toEqual([
      'Validée : le complément CMD-2026-0050 de la commande CMD-2026-0042 est remis.',
    ]);
  });
});
