import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  StaffPermission,
  UnconfirmedDeliveriesView,
  UnconfirmedDeliveryView,
} from '@lfd/backoffice-contracts';
import { By } from '@angular/platform-browser';
import { FoldDataTableComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { AccountingAdjustmentsService } from '../../../comptabilite/accounting-adjustments.service';
import { HandoverAdjustmentDialog } from '../handover-adjustment-dialog/handover-adjustment-dialog';
import {
  HandoverBatchDialog,
  type HandoverBatchOutcome,
} from '../handover-batch-dialog/handover-batch-dialog';
import { ObservedCancellationDialog } from '../observed-cancellation-dialog/observed-cancellation-dialog';
import { OrderSheetPanel } from '../order-sheet-panel/order-sheet-panel';
import { UnconfirmedDeliveriesTab } from './unconfirmed-deliveries-tab';

/**
 * Ce que ces cas tiennent : la liste dit le numéro, le client, le jour, le
 * mode et le total ; le vide le dit en clair ; sans `:write`, aucun geste ;
 * un retrait enregistré fait sortir la ligne et le dit par un toast ;
 * « Constater l'annulation » s'offre sur toute ligne, retrait ou livraison,
 * avec les autres lignes du même client pour la commande gardée, et une
 * proposition faite se dit puis relit l'onglet. En lot : « tout cocher »
 * écarte les lignes « par l'arrêt », la barre remplace le titre, une
 * commande refusée reste cochée avec sa raison, une coupure se dit.
 */

// Des jours seulement affichés : aucun n'est comparé à l'horloge.
const order = (over: Partial<UnconfirmedDeliveryView> = {}): UnconfirmedDeliveryView => ({
  orderId: 'ord_1',
  orderNumber: 'CMD-2026-0042',
  companyId: 'co_1',
  companyName: 'Café des Arts',
  companyTradeName: '',
  serviceDay: '2026-11-27',
  fulfillmentMethod: 'pickup',
  everOnRound: true,
  proposalPendingSince: null,
  totalHtCents: 4_250,
  awaitingRemainder: false,
  remainderPlannedOn: null,
  ...over,
});

const READER: readonly StaffPermission[] = ['b2b_accounting_adjustments:read'];
const WRITER: readonly StaffPermission[] = [...READER, 'b2b_accounting_adjustments:write'];

interface Setup {
  readonly lists: readonly (readonly UnconfirmedDeliveryView[])[] | 'fail';
  readonly permissions: readonly StaffPermission[];
  readonly dialogOutcome?: boolean | undefined;
  /** Ce que rend la boîte du lot. */
  readonly batchOutcome?: HandoverBatchOutcome | undefined;
}

async function render(setup: Setup) {
  const toasts: string[] = [];
  const opened: { component: unknown; data: unknown }[] = [];
  let reads = 0;
  TestBed.configureTestingModule({
    imports: [UnconfirmedDeliveriesTab],
    providers: [
      provideRouter([]),
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          unconfirmedDeliveries: (): Promise<UnconfirmedDeliveriesView> => {
            if (setup.lists === 'fail') {
              return Promise.reject(new Error('down'));
            }
            const orders = setup.lists[Math.min(reads, setup.lists.length - 1)] ?? [];
            reads += 1;
            return Promise.resolve({ before: '2026-11-29', orders });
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
            return {
              closed: Promise.resolve(
                component === HandoverBatchDialog
                  ? setup.batchOutcome
                  : component === ObservedCancellationDialog && setup.dialogOutcome === true
                    ? 'proposed'
                    : setup.dialogOutcome,
              ),
            };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(UnconfirmedDeliveriesTab);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, page: fixture.nativeElement as HTMLElement, toasts, opened };
}

describe('UnconfirmedDeliveriesTab', () => {
  it('liste le numéro, le client, le jour demandé, le mode et le total', async () => {
    const { page } = await render({
      lists: [
        [
          order(),
          order({ orderId: 'ord_2', orderNumber: 'CMD-2026-0043', fulfillmentMethod: 'delivery' }),
        ],
      ],
      permissions: READER,
    });

    const text = page.textContent ?? '';
    expect(text).toContain('CMD-2026-0042');
    expect(text).toContain('Café des Arts');
    expect(text).toContain('27 nov. 2026');
    expect(text).toContain('Retrait');
    expect(text).toContain('Livraison');
    expect(text).toMatch(/42,50\s€/);
  });

  it('se trie par jour demandé (le plus ancien d’abord), puis par client au clic', async () => {
    const { fixture, page } = await render({
      lists: [
        [
          order({ orderId: 'ord_b', companyName: 'Boulangerie', serviceDay: '2026-11-20' }),
          order({ orderId: 'ord_a', companyName: 'Atelier', serviceDay: '2026-11-25' }),
          order({ orderId: 'ord_c', companyName: 'Café', serviceDay: '2026-11-18' }),
        ],
      ],
      permissions: READER,
    });
    const names = (): string[] =>
      [...page.querySelectorAll('[data-client-name]')].map(
        (cell) => cell.textContent?.trim() ?? '',
      );

    expect(names()).toEqual(['Café', 'Boulangerie', 'Atelier']);

    const header = [...page.querySelectorAll<HTMLElement>('th')].find((th) =>
      th.textContent?.includes('Client'),
    );
    header?.querySelector<HTMLButtonElement>('button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(names()).toEqual(['Atelier', 'Boulangerie', 'Café']);
  });

  it('montre tout ce qui attend, tous mois confondus, sans flèches de mois', async () => {
    const { page } = await render({
      lists: [
        [
          order({ orderId: 'ord_oct', orderNumber: 'CMD-OCT', serviceDay: '2026-10-28' }),
          order({ orderId: 'ord_nov', orderNumber: 'CMD-NOV', serviceDay: '2026-11-27' }),
        ],
      ],
      permissions: READER,
    });

    expect(page.textContent).toContain('CMD-OCT');
    expect(page.textContent).toContain('CMD-NOV');
    expect(page.querySelector('[data-month-previous]')).toBeNull();
    expect(page.querySelector('[data-unconfirmed-title]')?.textContent).toContain('2 commandes');
  });

  it('les colonnes suivent la liste des commandes : Pour le, Mode, Client, Commande, Total HT, Actions', async () => {
    const { page } = await render({ lists: [[order()]], permissions: READER });
    const headers = [...page.querySelectorAll('thead th')].map(
      (th) => th.textContent?.trim() ?? '',
    );
    expect(headers).toEqual(['Pour le', 'Mode', 'Client', 'Commande', 'Total HT', 'Actions']);
  });

  it('dit son compte à la page, pour la pastille de l’onglet', async () => {
    const { fixture } = await render({
      lists: [[order(), order({ orderId: 'ord_2', orderNumber: 'CMD-2026-0043' })]],
      permissions: READER,
    });
    const counts: number[] = [];
    fixture.componentInstance.countChange.subscribe((count) => counts.push(count));
    await fixture.componentInstance['load']();
    expect(counts).toEqual([2]);
  });

  it('le numéro ouvre la fiche dans un panneau, et la table se relit à la fermeture', async () => {
    const { fixture, page, opened } = await render({
      lists: [[order()], []],
      permissions: READER,
    });

    page.querySelector<HTMLButtonElement>('[data-open-order="ord_1"] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(opened).toEqual([{ component: OrderSheetPanel, data: { orderId: 'ord_1' } }]);
    expect(page.textContent).not.toContain('CMD-2026-0042');
  });

  it('un retrait partiel dit le jour prévu du reste', async () => {
    const { page } = await render({
      lists: [[order({ awaitingRemainder: true, remainderPlannedOn: '2026-12-03' })]],
      permissions: READER,
    });

    expect(page.querySelector('[data-unconfirmed-remainder]')?.textContent).toContain(
      'retirée en partie, reste prévu le 3 déc. 2026',
    );
  });

  it('le vide le dit en clair', async () => {
    const { page } = await render({ lists: [[]], permissions: READER });

    expect(page.textContent).toContain('Aucun bon à constater');
    expect(page.querySelector('[data-unconfirmed-deliveries]')).toBeNull();
  });

  it('une lecture refusée se dit, avec « Réessayer »', async () => {
    const { page } = await render({ lists: 'fail', permissions: READER });

    expect(page.textContent).toContain('Impossible de lire les bons à constater');
    expect(page.textContent).toContain('Réessayer');
  });

  it('la recherche de la page garde les seuls clients qui répondent, par enseigne ou raison sociale', async () => {
    const { fixture, page } = await render({
      lists: [
        [
          order({ companyTradeName: 'Les Arts' }),
          order({ orderId: 'ord_2', companyName: 'Boulangerie Nord', companyTradeName: '' }),
        ],
      ],
      permissions: READER,
    });

    fixture.componentRef.setInput('search', 'cafe');
    fixture.detectChanges();
    expect(
      [...page.querySelectorAll('[data-client-name]')].map((el) => el.textContent?.trim()),
    ).toEqual(['Les Arts']);
  });

  it('le client : l’enseigne en gras, la raison sociale dessous, « Voir la fiche » en petit', async () => {
    const { page } = await render({
      lists: [[order({ companyTradeName: 'Les Arts' })]],
      permissions: READER,
    });

    expect(page.querySelector('[data-client-name]')?.textContent?.trim()).toBe('Les Arts');
    expect(page.querySelector('[data-client-legal]')?.textContent?.trim()).toBe('Café des Arts');
    expect(page.querySelector('[data-client-sheet]')?.getAttribute('href')).toBe(
      '/comptes-clients/co_1',
    );
  });

  it('un sous-compte dit son compte principal sous sa raison sociale', async () => {
    const { page } = await render({
      lists: [[order({ companyTradeName: 'Chalet Tutelière', parentCompanyName: 'Hip Hideout' })]],
      permissions: READER,
    });

    expect(page.querySelector('[data-sub-account-of]')?.textContent).toContain(
      'Sous-compte de Hip Hideout',
    );
  });

  it('un particulier se lit par son nom, « Particulier » dessous, sans fiche de compte', async () => {
    const { page } = await render({
      lists: [[order({ companyId: null, companyName: 'Camille Martin' })]],
      permissions: WRITER,
    });
    expect(page.querySelector('[data-client-name]')?.textContent).toBe('Camille Martin');
    expect(page.querySelector('[data-client-legal]')?.textContent).toBe('Particulier');
    expect(page.querySelector('[data-client-sheet]')).toBeNull();
    expect(page.querySelector('[data-record-handover]')?.textContent).toContain(
      'Enregistrer le retrait',
    );
  });

  it('la commande gardée d’un particulier ne se choisit pas chez un autre particulier', async () => {
    const { fixture, page, opened } = await render({
      lists: [
        [
          order({ companyId: null, companyName: 'Camille Martin' }),
          order({ orderId: 'ord_2', companyId: null, companyName: 'Camille Martin' }),
          order({ orderId: 'ord_3', companyId: null, companyName: 'Sacha Petit' }),
        ],
      ],
      permissions: WRITER,
    });
    page.querySelector<HTMLButtonElement>('[data-propose-cancellation="ord_1"] button')?.click();
    await fixture.whenStable();
    const data = opened[0]?.data as { keptChoices: readonly { orderId: string }[] };
    expect(data.keptChoices.map((choice) => choice.orderId)).toEqual(['ord_2']);
  });

  it('sans enseigne, toujours trois lignes : la raison sociale en gras, puis dessous', async () => {
    const { page } = await render({ lists: [[order()]], permissions: READER });

    expect(page.querySelector('[data-client-name]')?.textContent?.trim()).toBe('Café des Arts');
    expect(page.querySelector('[data-client-legal]')?.textContent?.trim()).toBe('Café des Arts');
    expect(page.querySelector('[data-client-sheet]')).not.toBeNull();
  });

  it('une ligne enregistrée ne revient pas sur une relecture faite avant que la commande soit soldée', async () => {
    const { fixture, page, toasts } = await render({
      lists: [[order()], [order()]],
      permissions: WRITER,
      dialogOutcome: true,
    });

    page.querySelector<HTMLButtonElement>('[data-record-handover="ord_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toasts).toEqual(['Retrait de la commande CMD-2026-0042 enregistré.']);
    expect(page.textContent).toContain('Aucun bon à constater');
  });

  it('le total se dit HT, comme dans la liste des commandes', async () => {
    const { page } = await render({ lists: [[order()]], permissions: READER });

    expect(page.textContent).toContain('Total HT');
  });

  it('une livraison jamais mise sur une tournée s’enregistre depuis sa ligne', async () => {
    const { page } = await render({
      lists: [[order({ fulfillmentMethod: 'delivery', everOnRound: false })]],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-delivery-by-stop]')).toBeNull();
    expect(page.querySelector('[data-record-handover="ord_1"]')?.textContent).toContain(
      'Enregistrer la livraison',
    );
  });

  it('sans le droit d’écrire, aucun bouton « Enregistrer le retrait »', async () => {
    const { page } = await render({ lists: [[order()]], permissions: READER });

    expect(page.querySelector('[data-record-handover]')).toBeNull();
  });

  it('une livraison n’a pas de bouton : elle se rattrape par l’arrêt de sa tournée', async () => {
    const { page } = await render({
      lists: [[order(), order({ orderId: 'ord_2', fulfillmentMethod: 'delivery' })]],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-record-handover="ord_1"]')).not.toBeNull();
    expect(page.querySelector('[data-record-handover="ord_2"]')).toBeNull();
    expect(page.querySelector('[data-delivery-by-stop]')?.textContent).toContain(
      "Par l'arrêt de sa tournée",
    );
  });

  it('« Par l’arrêt de sa tournée » demande l’onglet « Arrêts ouverts »', async () => {
    const { fixture, page } = await render({
      lists: [[order({ fulfillmentMethod: 'delivery' })]],
      permissions: READER,
    });
    let asked = 0;
    fixture.componentInstance.openStops.subscribe(() => (asked += 1));

    page.querySelector<HTMLButtonElement>('[data-delivery-by-stop] button')?.click();

    expect(asked).toBe(1);
  });

  it('avec le droit, le bouton ouvre le dialogue ; au succès la ligne sort et un toast le dit', async () => {
    const { fixture, page, toasts, opened } = await render({
      lists: [[order()], []],
      permissions: WRITER,
      dialogOutcome: true,
    });

    page.querySelector<HTMLButtonElement>('[data-record-handover="ord_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(opened).toEqual([{ component: HandoverAdjustmentDialog, data: { order: order() } }]);
    expect(toasts).toEqual(['Retrait de la commande CMD-2026-0042 enregistré.']);
    expect(page.textContent).toContain('Aucun bon à constater');
  });

  it('une ligne qu’une proposition attend le dit, sans offrir d’en proposer une seconde', async () => {
    const { page } = await render({
      lists: [[order({ proposalPendingSince: '2026-11-29T09:00:00.000Z' })]],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-proposal-pending]')?.textContent).toContain(
      'Annulation proposée, à valider',
    );
    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
  });

  it('sans le droit d’écrire, aucun « Constater l’annulation »', async () => {
    const { page } = await render({
      lists: [[order(), order({ orderId: 'ord_2', fulfillmentMethod: 'delivery' })]],
      permissions: READER,
    });

    expect(page.querySelector('[data-propose-cancellation]')).toBeNull();
  });

  it('« Constater l’annulation » s’offre sur un retrait comme sur une livraison', async () => {
    const { page } = await render({
      lists: [[order(), order({ orderId: 'ord_2', fulfillmentMethod: 'delivery' })]],
      permissions: WRITER,
    });

    expect(page.querySelector('[data-propose-cancellation="ord_1"]')?.textContent).toContain(
      'Constater l’annulation',
    );
    expect(page.querySelector('[data-propose-cancellation="ord_2"]')).not.toBeNull();
    expect(page.querySelector('[data-delivery-by-stop]')).not.toBeNull();
  });

  it('la commande gardée se choisit parmi les autres lignes du même client', async () => {
    const { fixture, page, opened } = await render({
      lists: [
        [
          order(),
          order({
            orderId: 'ord_2',
            orderNumber: 'CMD-2026-0043',
            fulfillmentMethod: 'delivery',
            totalHtCents: 1_000,
          }),
          order({ orderId: 'ord_3', orderNumber: 'CMD-2026-0044', companyId: 'co_2' }),
        ],
      ],
      permissions: WRITER,
    });

    page.querySelector<HTMLButtonElement>('[data-propose-cancellation="ord_1"] button')?.click();
    await fixture.whenStable();

    expect(opened).toHaveLength(1);
    expect(opened[0]?.component).toBe(ObservedCancellationDialog);
    expect(opened[0]?.data).toEqual({
      orderId: 'ord_1',
      orderNumber: 'CMD-2026-0042',
      payerName: 'Café des Arts',
      keptChoices: [
        {
          orderId: 'ord_2',
          label: expect.stringMatching(
            /^CMD-2026-0043 — livraison le 27 nov\. 2026 — 10,00\s€ HT$/,
          ),
        },
      ],
      keptScope: 'unconfirmed',
    });
  });

  it('une annulation proposée se dit, et l’onglet se relit', async () => {
    const { fixture, page, toasts } = await render({
      lists: [[order()], [order({ orderNumber: 'CMD-2026-0042-relue' })]],
      permissions: WRITER,
      dialogOutcome: true,
    });

    page.querySelector<HTMLButtonElement>('[data-propose-cancellation="ord_1"] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toasts).toEqual(['Proposée — elle attend une autre personne.']);
    expect(page.textContent).toContain('CMD-2026-0042-relue');
  });

  it('une annulation abandonnée ne dit rien et ne relit pas', async () => {
    const { fixture, page, toasts } = await render({
      lists: [[order()], []],
      permissions: WRITER,
      dialogOutcome: undefined,
    });

    page.querySelector<HTMLButtonElement>('[data-propose-cancellation="ord_1"] button')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toasts).toEqual([]);
    expect(page.textContent).toContain('CMD-2026-0042');
  });

  it('un dialogue fermé sans enregistrer laisse la ligne', async () => {
    const { fixture, page, toasts } = await render({
      lists: [[order()]],
      permissions: WRITER,
      dialogOutcome: undefined,
    });

    page.querySelector<HTMLButtonElement>('[data-record-handover="ord_1"]')?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(toasts).toEqual([]);
    expect(page.textContent).toContain('CMD-2026-0042');
  });

  describe('en lot', () => {
    const pickup = order();
    const byStop = order({
      orderId: 'ord_stop',
      orderNumber: 'CMD-2026-0050',
      fulfillmentMethod: 'delivery',
      everOnRound: true,
    });
    const delivery = order({
      orderId: 'ord_free',
      orderNumber: 'CMD-2026-0051',
      fulfillmentMethod: 'delivery',
      everOnRound: false,
    });

    function table(fixture: Awaited<ReturnType<typeof render>>['fixture']) {
      return fixture.debugElement.query(By.directive(FoldDataTableComponent))
        .componentInstance as FoldDataTableComponent<unknown>;
    }

    it('la case d’en-tête ne coche pas les lignes « par l’arrêt de sa tournée »', async () => {
      const { fixture, page } = await render({
        lists: [[pickup, byStop, delivery]],
        permissions: WRITER,
      });

      table(fixture).toggleAll();
      fixture.detectChanges();

      expect([...table(fixture).selected()].sort()).toEqual(['ord_1', 'ord_free']);
      expect(page.querySelector('[data-batch-count]')?.textContent).toContain(
        '2 commandes sélectionnées',
      );
      expect(page.querySelector('[data-batch-record]')?.textContent?.trim()).toBe(
        'Enregistrer le retrait et la livraison',
      );
    });

    it('la barre remplace le titre tant qu’une ligne est cochée', async () => {
      const { fixture, page } = await render({ lists: [[pickup]], permissions: WRITER });

      expect(page.querySelector('[data-unconfirmed-title]')).not.toBeNull();
      expect(page.querySelector('[data-batch-bar]')).toBeNull();

      table(fixture).toggleAll();
      fixture.detectChanges();
      expect(page.querySelector('[data-unconfirmed-title]')).toBeNull();
      expect(page.querySelector('[data-batch-record]')?.textContent?.trim()).toBe(
        'Enregistrer le retrait',
      );

      page.querySelector<HTMLButtonElement>('[data-batch-clear]')?.click();
      fixture.detectChanges();
      expect(page.querySelector('[data-batch-bar]')).toBeNull();
      expect(page.querySelector('[data-unconfirmed-title]')).not.toBeNull();
    });

    it('sans le droit d’écrire, aucune case', async () => {
      const { fixture } = await render({ lists: [[pickup]], permissions: READER });

      expect(table(fixture).selectable()).toBe(false);
    });

    it('une commande refusée reste cochée avec sa raison ; les autres se décochent', async () => {
      const busy = order({ orderId: 'ord_busy', orderNumber: 'CMD-2026-0052' });
      const { fixture, page, opened } = await render({
        lists: [
          [pickup, delivery, busy],
          [delivery, busy],
        ],
        permissions: WRITER,
        batchOutcome: {
          interrupted: false,
          results: [
            { orderId: 'ord_1', outcome: 'recorded', adjustmentId: 'adj_1' },
            { orderId: 'ord_free', outcome: 'refused', message: 'Commande non réglée.' },
            { orderId: 'ord_busy', outcome: 'in_flight' },
          ],
        },
      });
      table(fixture).toggleAll();
      fixture.detectChanges();

      page.querySelector<HTMLButtonElement>('[data-batch-record]')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(opened[0]?.component).toBe(HandoverBatchDialog);
      expect([...table(fixture).selected()]).toEqual(['ord_free']);
      expect(page.querySelector('[data-batch-refusal="ord_free"]')?.textContent).toContain(
        'Commande non réglée.',
      );
      expect(page.textContent).not.toContain('CMD-2026-0042');
      expect(page.querySelector('[data-batch-banner]')?.textContent).toContain(
        '1 commande enregistrée. 1 refusée : voir sous la ligne.',
      );
    });

    it('une coupure le dit, et la table se relit', async () => {
      const { fixture, page } = await render({
        lists: [[pickup, delivery], [delivery]],
        permissions: WRITER,
        batchOutcome: {
          interrupted: true,
          results: [{ orderId: 'ord_1', outcome: 'recorded', adjustmentId: 'adj_1' }],
        },
      });
      table(fixture).toggleAll();
      fixture.detectChanges();

      page.querySelector<HTMLButtonElement>('[data-batch-record]')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(page.querySelector('[data-batch-banner]')?.textContent).toContain(
        "L'enregistrement s'est interrompu",
      );
      expect(page.textContent).not.toContain('CMD-2026-0042');
      expect(page.textContent).toContain('CMD-2026-0051');
    });

    it('une boîte fermée sans enregistrer garde la sélection, sans bandeau', async () => {
      const { fixture, page } = await render({ lists: [[pickup]], permissions: WRITER });
      table(fixture).toggleAll();
      fixture.detectChanges();

      page.querySelector<HTMLButtonElement>('[data-batch-record]')?.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect([...table(fixture).selected()]).toEqual(['ord_1']);
      expect(page.querySelector('[data-batch-banner]')).toBeNull();
    });
  });
});
