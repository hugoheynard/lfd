import { NotifyService } from '../../../notify.service';
import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import type { LegalEntityView } from '@lfd/contracts';
import type {
  PointageClosureGroupView,
  PointageClosuresView,
  PointageClosureView,
  PointageOfferedOrderView,
  PointageOrderView,
} from '@lfd/backoffice-contracts';
import { By } from '@angular/platform-browser';
import { FoldListboxComponent, FoldPanelHostService } from 'fold-ng';
import { describe, expect, it } from 'vitest';

import type { StaffPermission } from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AccountingAdjustmentsService } from '../../accounting-adjustments.service';
import { LegalEntitiesService } from '../../legal-entities.service';
import { MonthlyInvoicesService } from '../../monthly-invoices.service';
import { ClosuresTab } from './closures-tab';

/**
 * Ce que ces cas tiennent : une clôture dit son instant, ses comptes et son
 * décompte ; une clôture passée retenue passe en tête, marquée « retenue », et
 * sa facture dit en rouge avant quand l'émettre ; une passée sans facture ne
 * s'affiche pas ; la troncature et le réglage éteint se disent ; l'entité se
 * choisit ; « Ouvrir » ouvre le client et relit si un geste y a abouti.
 *
 * Des instants seulement affichés : aucun n'est comparé à l'horloge (la vue
 * dit elle-même ce qui est passé).
 */

/** Ce que l'onglet lit d'une entité : son identifiant, son nom, et qu'elle vit. */
const entity = (id: string, name: string): Partial<LegalEntityView> => ({
  id,
  name,
  archivedAt: null,
});

const group = (over: Partial<PointageClosureGroupView> = {}): PointageClosureGroupView => ({
  payerCompanyId: 'co_1',
  payerName: 'Café des Arts',
  mandateReference: null,
  budgetCommitmentNumber: null,
  periodStartsAt: '2026-10-31T23:00:00.000Z',
  orderCount: 12,
  toPointCount: 9,
  verdict: 'retained',
  orderBlockers: ['order_not_pointed'],
  payerBlockers: [],
  periodQuote: false,
  retainedUntil: '2026-12-06T22:55:00.000Z',
  resumedOn: null,
  retainedMessage: null,
  ...over,
});

/** La clôture du 1er décembre : sa facture part le 30 novembre à 23h55. */
const upcoming = (over: Partial<PointageClosureView> = {}): PointageClosureView => ({
  closesAt: '2026-11-30T23:00:00.000Z',
  issuesAt: '2026-11-30T22:55:00.000Z',
  passed: false,
  modes: ['monthly', 'weekly'],
  orderCount: 12,
  toPointCount: 9,
  retainedCount: 1,
  groups: [group()],
  ...over,
});

/** La clôture du 23 novembre, passée : sa facture est partie le 22 à 23h55. */
const passed = (over: Partial<PointageClosureView> = {}): PointageClosureView => ({
  closesAt: '2026-11-22T23:00:00.000Z',
  issuesAt: '2026-11-22T22:55:00.000Z',
  passed: true,
  modes: ['weekly'],
  orderCount: 2,
  toPointCount: 0,
  retainedCount: 1,
  groups: [
    group({
      payerCompanyId: 'co_9',
      payerName: 'Le Comptoir',
      toPointCount: 0,
      retainedUntil: '2026-11-29T22:55:00.000Z',
    }),
  ],
  ...over,
});

const orderOf = (id: string, receivedOn: string | null, pointed: boolean): PointageOrderView => ({
  orderId: id,
  orderNumber: `ORD-${id}`,
  companyId: 'co_1',
  receivedOn,
  settledOn: null,
  totalCents: 1_000,
  gaps: [],
  heldForPointage: !pointed,
  pointage: pointed
    ? { pointedAt: '2026-11-20T08:00:00.000Z', pointedByStaffId: 's1', note: '' }
    : null,
  draftGestures: [],
});

const offeredOf = (id: string, payerName: string): PointageOfferedOrderView => ({
  ...orderOf(id, '2026-11-20', false),
  totalCents: 0,
  heldForPointage: false,
  payerCompanyId: 'co_7',
  payerName,
  payerTradeName: null,
  offeredValueCents: 2_400,
});

interface Setup {
  readonly entities?: readonly Partial<LegalEntityView>[];
  readonly views: readonly PointageClosuresView[] | 'fail';
  readonly panelOutcome?: boolean | undefined;
  readonly permissions?: readonly StaffPermission[];
}

const viewOf = (
  closures: readonly PointageClosureView[],
  over: Partial<PointageClosuresView> = {},
): PointageClosuresView => ({
  entityId: 'le_1',
  hold: { holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' },
  closures,
  truncated: false,
  ...over,
});

async function render(setup: Setup) {
  const reads: { entityId: string; from: string; to: string }[] = [];
  const opened: { component: unknown; data: unknown }[] = [];
  const points: { closesAt: string; companyId: string; orderIds: readonly string[] }[] = [];
  const retracts: string[] = [];
  const notes: string[] = [];
  const issues: unknown[] = [];
  TestBed.configureTestingModule({
    imports: [ClosuresTab],
    providers: [
      provideRouter([]),
      {
        provide: LegalEntitiesService,
        useValue: {
          list: () => Promise.resolve(setup.entities ?? [entity('le_1', 'La Folie Douce')]),
        },
      },
      {
        provide: AccountingAdjustmentsService,
        useValue: {
          pointageHold: () =>
            Promise.resolve({ holds: true, enabledFrom: '2026-11-29T10:00:00.000Z' }),
          adjustmentFourEyes: () => Promise.resolve({ enabled: true }),
          closures: (entityId: string, from: string, to: string) => {
            reads.push({ entityId, from, to });
            if (setup.views === 'fail') {
              return Promise.reject(new Error('down'));
            }
            const view = setup.views[Math.min(reads.length - 1, setup.views.length - 1)];
            return Promise.resolve(view);
          },
          pointOrders: (
            closesAt: string,
            companyId: string,
            payload: { orderIds: readonly string[]; note: string },
          ) => {
            points.push({ closesAt, companyId, orderIds: payload.orderIds });
            notes.push(payload.note);
            return Promise.resolve();
          },
          retractPointage: (orderId: string) => {
            retracts.push(orderId);
            return Promise.resolve();
          },
        },
      },
      {
        provide: MonthlyInvoicesService,
        useValue: {
          issue: (payload: unknown) => {
            issues.push(payload);
            return Promise.resolve({ issued: [], blocked: [] });
          },
        },
      },
      {
        provide: NotifyService,
        useValue: { success: () => undefined, error: () => undefined, refused: () => undefined },
      },
      {
        provide: PermissionsStore,
        useValue: { can: (p: StaffPermission) => (setup.permissions ?? []).includes(p) },
      },
      {
        provide: FoldPanelHostService,
        useValue: {
          open: (component: unknown, options: { data: unknown }) => {
            opened.push({ component, data: options.data });
            return { closed: Promise.resolve(setup.panelOutcome) };
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ClosuresTab);
  // La vue par clôture : celle que cette suite éprouve ; la vue par date a la sienne.
  fixture.componentRef.setInput('mode', 'closure');
  await fixture.whenStable();
  fixture.detectChanges();
  const settle = async (): Promise<void> => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  return {
    fixture,
    page: fixture.nativeElement as HTMLElement,
    reads,
    opened,
    points,
    retracts,
    notes,
    issues,
    settle,
  };
}

describe('ClosuresTab', () => {
  it('dit l’instant d’une clôture, ses rythmes, ses comptes et son décompte', async () => {
    const { page } = await render({ views: [viewOf([upcoming()])] });

    const text = page.textContent ?? '';
    expect(text).toContain('Lundi 30 novembre, 23h55');
    expect(text).toContain('Mensuel, Hebdomadaire');
    expect(text).toContain('1 client');
    expect(text).toContain('1 facture sera retenue');
    expect(page.querySelector('[data-closure-countdown]')?.textContent).toContain(
      '9 bons à pointer avant le 30 novembre, 23h55.',
    );
    expect(text).toContain('Café des Arts');
    expect(text).toContain('Sera retenue');
  });

  it('le client : l’enseigne en gras, la raison sociale dessous, puis « Voir la fiche »', async () => {
    const named = upcoming({ groups: [group({ payerTradeName: 'Le Comptoir' })] });
    const { page } = await render({ views: [viewOf([named])] });

    expect(page.querySelector('[data-client-name]')?.textContent?.trim()).toBe('Le Comptoir');
    expect(page.querySelector('[data-client-legal]')?.textContent?.trim()).toBe('Café des Arts');
    expect(page.querySelector('[data-client-sheet]')?.getAttribute('href')).toBe(
      '/comptes-clients/co_1',
    );
  });

  it('sous le nom : le prélèvement et son mandat, ou le virement', async () => {
    const debit = group({ collectionMeans: 'sepa_debit', mandateReference: 'RUM-7' });
    const transfer = group({ payerCompanyId: 'co_2', collectionMeans: 'bank_transfer' });
    const missing = group({ payerCompanyId: 'co_3', collectionMeans: 'sepa_debit' });
    const { page } = await render({
      views: [viewOf([upcoming({ groups: [debit, transfer, missing] })])],
    });

    const lines = [...page.querySelectorAll('[data-client-settlement]')].map((el) =>
      el.textContent?.trim(),
    );
    expect(lines).toEqual([
      'Prélèvement · mandat RUM-7',
      'Virement',
      'Prélèvement · mandat manquant',
    ]);
  });

  it('les bons de la facture sont sous sa ligne, par date de réception, sans ouvrir le panneau', async () => {
    const withOrders = group({
      orders: [
        orderOf('b', '2026-11-12', false),
        orderOf('a', '2026-11-03', true),
        orderOf('c', null, false),
      ],
    });
    const { page } = await render({ views: [viewOf([upcoming({ groups: [withOrders] })])] });

    const numbers = [...page.querySelectorAll('[data-group-orders] [data-open-order]')].map((el) =>
      el.textContent?.trim(),
    );
    expect(numbers).toEqual(['ORD-a', 'ORD-b', 'ORD-c']);
    expect(page.querySelectorAll('[data-order-pointed]')).toHaveLength(1);
    expect(page.querySelectorAll('[data-order-to-point]')).toHaveLength(2);
  });

  it('un bon porte une marque par geste qui a un brouillon, qui nomme le geste', async () => {
    const withOrders = group({
      orders: [
        {
          ...orderOf('a', '2026-11-03', false),
          hasDraft: true,
          draftGestures: ['delivered_correction', 'substitution'],
        },
        { ...orderOf('b', '2026-11-04', false), hasDraft: true, draftGestures: ['supplement'] },
        orderOf('c', null, false),
      ],
    });
    const { page } = await render({ views: [viewOf([upcoming({ groups: [withOrders] })])] });

    const drafts = [...page.querySelectorAll('[data-order-draft]')];
    expect(drafts.map((el) => el.getAttribute('data-order-draft'))).toEqual(['a', 'a', 'b']);
    expect(drafts.map((el) => el.textContent?.trim())).toEqual([
      'Brouillon : livré corrigé',
      'Brouillon : article remplacé',
      'Brouillon : articles en plus',
    ]);
  });

  it('les bons d’un sous-compte ont leur table, sous un sous-titre, après ceux du payeur', async () => {
    const chalet = { tradeName: 'Chalet Tutelière', legalName: 'SAS Tutelière' };
    const withSites = group({
      payerTradeName: 'Hip Hideout',
      orders: [
        { ...orderOf('a', '2026-11-03', false), companyId: 'co_9', site: chalet },
        orderOf('b', '2026-11-04', false),
      ],
    });
    const { page } = await render({ views: [viewOf([upcoming({ groups: [withSites] })])] });

    const tables = [...page.querySelectorAll('[data-site-orders]')].map((el) =>
      el.getAttribute('data-site-orders'),
    );
    expect(tables).toEqual(['', 'co_9']);
    expect(page.querySelector('[data-site="co_9"]')?.textContent).toContain('Chalet Tutelière');
    expect(page.querySelector('[data-site="co_9"]')?.textContent).toContain(
      'Sous-compte de Hip Hideout',
    );
  });

  it('pointe un bon, ou tous ceux de la facture, sous la ligne, puis relit la liste', async () => {
    const withOrders = group({
      orders: [
        orderOf('a', '2026-11-03', false),
        orderOf('b', '2026-11-12', false),
        orderOf('c', '2026-11-14', true),
      ],
    });
    const { page, points, reads, settle } = await render({
      views: [viewOf([upcoming({ groups: [withOrders] })])],
      permissions: ['b2b_accounting_adjustments:write'],
    });

    page.querySelector<HTMLButtonElement>('[data-point-order="a"]')?.click();
    await settle();
    page.querySelector<HTMLButtonElement>('[data-point-all="co_1"]')?.click();
    await settle();

    expect(points).toEqual([
      { closesAt: '2026-11-30T23:00:00.000Z', companyId: 'co_1', orderIds: ['a'] },
      { closesAt: '2026-11-30T23:00:00.000Z', companyId: 'co_1', orderIds: ['a', 'b'] },
    ]);
    expect(reads).toHaveLength(3);
  });

  it('« Ajouter une note au pointage » ouvre la note, qui part avec le pointage', async () => {
    const withOrders = group({ orders: [orderOf('a', '2026-11-03', false)] });
    const { fixture, page, notes, settle } = await render({
      views: [viewOf([upcoming({ groups: [withOrders] })])],
      permissions: ['b2b_accounting_adjustments:write'],
    });
    expect(page.querySelector('[data-pointage-note]')).toBeNull();

    page.querySelector<HTMLButtonElement>('[data-add-note="co_1"]')?.click();
    await settle();
    fixture.debugElement
      .query(By.css('[data-pointage-note]'))
      .componentInstance.value.set('vu au téléphone');
    await settle();
    page.querySelector<HTMLButtonElement>('[data-point-order="a"]')?.click();
    await settle();

    expect(notes).toEqual(['vu au téléphone']);
  });

  it('dépointe un bon pointé ; sans le droit, ni « Pointer » ni « Dépointer »', async () => {
    const withOrders = group({ orders: [orderOf('a', '2026-11-03', true)] });
    const views = [viewOf([upcoming({ groups: [withOrders] })])];
    const allowed = await render({ views, permissions: ['b2b_accounting_adjustments:write'] });

    allowed.page.querySelector<HTMLButtonElement>('[data-retract-order="a"]')?.click();
    await allowed.settle();
    expect(allowed.retracts).toEqual(['a']);

    TestBed.resetTestingModule();
    const reader = await render({ views });
    expect(reader.page.querySelector('[data-retract-order]')).toBeNull();
    expect(reader.page.querySelector('[data-point-order]')).toBeNull();
  });

  it('cherche un client par enseigne ou raison sociale, sans casse ni accent', async () => {
    const groups = [
      group({ payerTradeName: 'Le Comptoir', payerName: 'Café des Arts' }),
      group({ payerCompanyId: 'co_2', payerName: 'Boulangerie Nord' }),
    ];
    const { fixture, page, settle } = await render({
      views: [viewOf([upcoming({ groups })])],
    });

    fixture.componentRef.setInput('search', 'cafe');
    await settle();
    const names = [...page.querySelectorAll('[data-client-name]')].map((el) =>
      el.textContent?.trim(),
    );
    expect(names).toEqual(['Le Comptoir']);

    fixture.componentRef.setInput('search', 'zzz');
    await settle();
    expect(page.querySelector('[data-closures-no-match]')).not.toBeNull();
  });

  it('sans enseigne, toujours deux lignes : la raison sociale en gras, puis dessous', async () => {
    const { page } = await render({ views: [viewOf([upcoming()])] });

    expect(page.querySelector('[data-client-name]')?.textContent?.trim()).toBe('Café des Arts');
    expect(page.querySelector('[data-client-legal]')?.textContent?.trim()).toBe('Café des Arts');
  });

  it('une clôture passée retenue passe en tête, marquée « retenue », avec sa date limite', async () => {
    const { page } = await render({ views: [viewOf([upcoming(), passed()])] });

    const cards = [...page.querySelectorAll('[data-closure]')];
    expect(cards[0]?.getAttribute('data-closure')).toBe('2026-11-22T23:00:00.000Z');
    expect(cards[0]?.querySelector('[data-closure-retained]')).not.toBeNull();
    expect(cards[1]?.querySelector('[data-closure-retained]')).toBeNull();
    expect(cards[0]?.querySelector('[data-group-retained]')?.textContent).toContain(
      'Le Comptoir — Facture retenue — à émettre avant le 29 novembre, 23h55, sinon ses ' +
        'livraisons partiront sur la facture suivante.',
    );
  });

  it('« Reprise le … » quand la facture retenue a été émise depuis', async () => {
    const { page } = await render({
      views: [
        viewOf([
          passed({
            retainedCount: 0,
            groups: [group({ verdict: 'resumed', resumedOn: '2026-11-25', retainedUntil: null })],
          }),
        ]),
      ],
    });

    expect(page.textContent).toContain('Reprise le 25 novembre 2026');
    expect(page.querySelector('[data-group-retained]')).toBeNull();
    expect(page.querySelector('[data-closure-retained]')).toBeNull();
  });

  it('une clôture passée sans facture à dire ne s’affiche pas', async () => {
    const { page } = await render({ views: [viewOf([passed({ groups: [], retainedCount: 0 })])] });

    expect(page.querySelector('[data-closure]')).toBeNull();
    expect(page.textContent).toContain('Aucune clôture à venir');
  });

  it('une offerte s’affiche sous la clôture, marquée, hors des comptes, avec « Revoir le bon remis »', async () => {
    const { page } = await render({
      views: [viewOf([upcoming({ offered: [offeredOf('off_1', 'Hôtel du Lac')] })])],
      permissions: ['b2b_accounting_adjustments:read', 'b2b_accounting_adjustments:write'],
    });

    const section = page.querySelector('[data-offered-orders]');
    expect(section?.textContent).toContain('Hôtel du Lac');
    expect(page.querySelector('[data-offered-order="off_1"]')?.textContent).toContain('Offerte');
    expect(page.querySelector('[data-propose-review="off_1"]')).not.toBeNull();
    expect(page.querySelector('[data-propose-cancellation="off_1"]')).toBeNull();
    expect(page.querySelector('[data-point-order="off_1"]')).toBeNull();
    expect(page.querySelector('[data-closure-countdown]')?.textContent).toContain('9 bons');
  });

  it('une clôture passée qui n’a qu’une offerte s’affiche, et la recherche la filtre', async () => {
    const lone = passed({
      groups: [],
      retainedCount: 0,
      offered: [offeredOf('off_2', 'Hôtel du Lac')],
    });
    const { page, fixture, settle } = await render({ views: [viewOf([lone])] });
    expect(page.querySelector('[data-offered-order="off_2"]')).not.toBeNull();

    fixture.componentRef.setInput('search', 'boulangerie');
    await settle();
    expect(page.querySelector('[data-offered-order="off_2"]')).toBeNull();
    fixture.componentRef.setInput('search', 'hotel');
    await settle();
    expect(page.querySelector('[data-offered-order="off_2"]')).not.toBeNull();
  });

  it('dit que la liste est tronquée, et que le réglage est éteint', async () => {
    const { page } = await render({
      views: [viewOf([upcoming()], { truncated: true, hold: { holds: false, enabledFrom: null } })],
    });

    expect(page.querySelector('[data-closures-truncated]')?.textContent).toContain(
      'plus de 12 clôtures',
    );
    expect(page.querySelector('[data-closures-hold]')?.textContent).toContain('est éteint');
  });

  it('dit que le réglage allumé retient tout bon soldé', async () => {
    const { page } = await render({ views: [viewOf([upcoming()])] });

    expect(page.querySelector('[data-closures-hold]')?.textContent).toContain(
      'tout bon soldé qui n’est pas pointé retient la facture de son client',
    );
  });

  it('une lecture refusée se dit, sans faire croire à une liste vide', async () => {
    const { page } = await render({ views: 'fail' });

    expect(page.textContent).toContain('Impossible de lire les clôtures');
    expect(page.textContent).not.toContain('Aucune clôture à venir');
  });

  it('l’entité se choisit quand il y en a plusieurs, et la liste se relit', async () => {
    const { fixture, page, reads } = await render({
      entities: [entity('le_1', 'La Folie Douce'), entity('le_2', 'La Folie Coffee')],
      views: [viewOf([upcoming()])],
    });

    expect(page.querySelector('[data-closures-entity]')).not.toBeNull();
    expect(reads[0]?.entityId).toBe('le_1');
    // La liste déroulante fold ne s'ouvre pas sous jsdom : on émet son choix.
    const listbox = fixture.debugElement.query(By.directive(FoldListboxComponent));
    (listbox.componentInstance as FoldListboxComponent<string>).selectionChange.emit('le_2');
    await fixture.whenStable();
    expect(reads.at(-1)?.entityId).toBe('le_2');
  });

  it('une facture retenue, tout pointé : « Émettre » sous sa ligne, puis la liste relue', async () => {
    const issuable = passed({
      groups: [group({ verdict: 'retained', toPointCount: 0, retainedUntil: null })],
    });
    const { page, reads, issues, settle } = await render({
      views: [viewOf([issuable])],
      permissions: ['b2b_accounting:write'],
    });

    page.querySelector<HTMLButtonElement>('[data-issue-closure="co_1"]')?.click();
    await settle();

    expect(issues).toEqual([{ legalEntityId: 'le_1', periodClosesAt: '2026-11-22T23:00:00.000Z' }]);
    expect(reads).toHaveLength(2);
  });

  it('ce qui manque au client pour facturer se dit sous sa ligne', async () => {
    const blocked = group({
      payerBlockers: [
        { code: 'buyer_address_missing', message: 'Adresse de facturation manquante.' },
      ],
    });
    const { page } = await render({ views: [viewOf([upcoming({ groups: [blocked] })])] });

    expect(page.querySelector('[data-payer-blockers]')?.textContent).toContain(
      'Adresse de facturation manquante.',
    );
  });

  it('le réglage du pointage ne se montre qu’à qui peut le changer', async () => {
    const reader = await render({ views: [viewOf([upcoming()])] });
    expect(reader.page.querySelector('app-pointage-hold-card')).toBeNull();
    TestBed.resetTestingModule();

    const writer = await render({
      views: [viewOf([upcoming()])],
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
    });
    expect(writer.page.querySelector('app-pointage-hold-card')).not.toBeNull();
  });

  it('la validation à quatre yeux se règle à côté, pour qui peut la changer', async () => {
    const reader = await render({ views: [viewOf([upcoming()])] });
    expect(reader.page.querySelector('app-four-eyes-card')).toBeNull();
    TestBed.resetTestingModule();

    const writer = await render({
      views: [viewOf([upcoming()])],
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
    });
    expect(writer.page.querySelector('app-four-eyes-card')).not.toBeNull();
  });

  it('un réglage changé relit les clôtures', async () => {
    const { fixture, reads } = await render({
      views: [viewOf([upcoming()])],
      permissions: ['b2b_accounting:read', 'b2b_accounting:write'],
    });
    const before = reads.length;

    fixture.debugElement
      .query(By.css('app-pointage-hold-card'))
      .triggerEventHandler('changed', undefined);
    await fixture.whenStable();

    expect(reads.length).toBe(before + 1);
  });
});
