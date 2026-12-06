import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { AdjustmentProposalView } from '@lfd/contracts';
import type { StaffPermission } from '@lfd/backoffice-contracts';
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
  SUBSTITUTION_ACT,
} from '../../../comptabilite/__tests__/adjustment-proposal-fixture';
import { MyProposalsTab } from './my-proposals-tab';

/**
 * Ce que ces cas tiennent : la liste demande les propositions de l'appelant,
 * tous sorts confondus ; chacune dit son sort (la note d'un refus, le message
 * d'un échec) ; « Retirer » ne s'offre que sur une proposition en attente et
 * avec le droit d'écrire, part sous une clé d'intention et relit ; un refus
 * du serveur s'affiche tel quel ; le vide et l'échec sont dits par fold. Le
 * sort suit le geste : un livré corrigé validé n'est pas « annulé ».
 */

const WRITER: readonly StaffPermission[] = [
  'b2b_accounting_adjustments:read',
  'b2b_accounting_adjustments:write',
];

const DECIDED = { decidedByName: 'Léa Roux', decidedAt: '2026-11-29T10:00:00.000Z' };

interface Setup {
  readonly proposals: readonly AdjustmentProposalView[] | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly refuseWithdraw?: string;
}

async function render(setup: Setup) {
  const reads: AdjustmentProposalsRequest[] = [];
  const withdrawn: { id: string; key: string }[] = [];
  const toasts: string[] = [];
  TestBed.configureTestingModule({
    imports: [MyProposalsTab],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          proposals: (request: AdjustmentProposalsRequest) => {
            reads.push(request);
            return setup.proposals === 'fail'
              ? Promise.reject(new Error('down'))
              : Promise.resolve(proposalsPage(setup.proposals));
          },
          withdrawProposal: (id: string, key: string) => {
            withdrawn.push({ id, key });
            return setup.refuseWithdraw === undefined
              ? Promise.resolve()
              : Promise.reject(
                  new HttpErrorResponse({
                    status: 409,
                    error: { code: 'x', message: setup.refuseWithdraw },
                  }),
                );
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
    ],
  });
  const fixture = TestBed.createComponent(MyProposalsTab);
  await fixture.whenStable();
  fixture.detectChanges();
  const page = fixture.nativeElement as HTMLElement;
  const click = async (selector: string): Promise<void> => {
    page.querySelector<HTMLElement>(selector)?.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return { fixture, page, reads, withdrawn, toasts, click };
}

describe('MyProposalsTab', () => {
  it('une recherche de la page part au serveur et relit depuis la page 1', async () => {
    const { fixture, reads } = await render({ proposals: [], permissions: WRITER });

    fixture.componentRef.setInput('search', 'cafe');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(reads.at(-1)).toEqual({
      status: null,
      mine: true,
      page: 1,
      pageSize: 50,
      search: 'cafe',
    });
  });

  it('demande les propositions de l’appelant, et dit le sort de chacune', async () => {
    const { page, reads } = await render({
      proposals: [
        proposal({ mine: true }),
        proposal({
          id: 'prop_2',
          mine: true,
          status: 'rejected',
          decisionNote: 'Elle est partie',
          ...DECIDED,
        }),
        proposal({
          id: 'prop_3',
          mine: true,
          status: 'failed',
          failureMessage: 'Déchargez le bac au dépôt, puis recommencez.',
          ...DECIDED,
        }),
      ],
      permissions: WRITER,
    });

    expect(reads[0]).toEqual({ status: null, mine: true, page: 1, pageSize: 50, search: '' });
    expect(page.querySelector('[data-proposal-fate="prop_1"]')?.textContent).toContain(
      'En attente',
    );
    expect(page.querySelector('[data-proposal-fate="prop_2"]')?.textContent).toContain(
      'Refusée par Léa Roux, le 29 novembre 2026 à 11 h 00 — « Elle est partie »',
    );
    expect(page.querySelector('[data-proposal-fate="prop_3"]')?.textContent).toContain(
      'Déchargez le bac au dépôt, puis recommencez.',
    );
  });

  it('« Retirer » ne s’offre que sur une proposition en attente', async () => {
    const { page } = await render({
      proposals: [
        proposal({ mine: true }),
        proposal({ id: 'prop_2', mine: true, status: 'approved', ...DECIDED }),
      ],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-withdraw-proposal="prop_1"]')).not.toBeNull();
    expect(page.querySelector('[data-withdraw-proposal="prop_2"]')).toBeNull();
  });

  it('sans le droit d’écrire, pas de « Retirer »', async () => {
    const { page } = await render({
      proposals: [proposal({ mine: true })],
      permissions: ['b2b_accounting_adjustments:read'],
    });

    expect(page.querySelector('[data-withdraw-proposal]')).toBeNull();
  });

  it('« Retirer » part sous une clé d’intention, le dit et relit', async () => {
    const { withdrawn, toasts, reads, click } = await render({
      proposals: [proposal({ mine: true })],
      permissions: WRITER,
    });

    await click('[data-withdraw-proposal="prop_1"]');

    expect(withdrawn).toHaveLength(1);
    expect(withdrawn[0]?.key).toMatch(/[0-9a-f-]{36}/);
    expect(toasts).toEqual(['Proposition de la commande CMD-2026-0042 retirée.']);
    expect(reads).toHaveLength(2);
  });

  it('un refus du serveur s’affiche tel quel', async () => {
    const refusal = 'Cette proposition vient d’être décidée par quelqu’un d’autre.';
    const { page, click } = await render({
      proposals: [proposal({ mine: true })],
      permissions: WRITER,
      refuseWithdraw: refusal,
    });

    await click('[data-withdraw-proposal="prop_1"]');

    expect(page.querySelector('[data-withdraw-refusal]')?.textContent).toContain(refusal);
  });

  it('le vide et l’échec se disent', async () => {
    const empty = await render({ proposals: [], permissions: WRITER });
    expect(empty.page.textContent).toContain('Aucune proposition');

    TestBed.resetTestingModule();
    const failed = await render({ proposals: 'fail', permissions: WRITER });
    expect(failed.page.textContent).toContain('Impossible de lire vos propositions');
  });

  it('le sort suit le geste de la proposition', async () => {
    const { page } = await render({
      proposals: [
        proposal({ act: CORRECTION_ACT, mine: true, status: 'approved', ...DECIDED }),
        proposal({ id: 'prop_2', act: SUBSTITUTION_ACT, mine: true, status: 'failed', ...DECIDED }),
      ],
      permissions: WRITER,
    });

    const approved = page.querySelector('[data-proposal-fate="prop_1"]')?.textContent ?? '';
    expect(approved).toContain('le bon remis est corrigé, et la facture suit.');
    expect(approved).not.toContain('annulée');
    expect(page.querySelector('[data-proposal-fate="prop_2"]')?.textContent).toContain(
      'rien n’a été remplacé.',
    );
  });

  it('le vide nomme les gestes qui se proposent', async () => {
    const { page } = await render({ proposals: [], permissions: WRITER });

    expect(page.textContent).toContain('« Corriger le livré »');
  });
});
