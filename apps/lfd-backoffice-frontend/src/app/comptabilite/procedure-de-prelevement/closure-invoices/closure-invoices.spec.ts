import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type {
  ClosureInvoiceRowView,
  ClosureInvoicesTableView,
  ProcedureOrderView,
} from '@lfd/backoffice-contracts';
import { describe, expect, it } from 'vitest';

import { CollectionProcedureService } from '../../collection-procedure.service';
import { ClosureInvoices, lineOf } from './closure-invoices';

/** Des jours seulement affichés : aucun n'est comparé à l'horloge. */
const TO_ISSUE: ClosureInvoiceRowView = {
  key: 'upcoming:c_port::',
  payerCompanyId: 'c_port',
  tradeName: 'Le Port',
  legalName: 'Boulangerie du Port SARL',
  day: '2030-03-31',
  dayKind: 'planned',
  orderCount: 4,
  htCents: 10_000,
  vatCents: 550,
  ttcCents: 10_550,
  status: 'to_issue',
  number: null,
  orderBlockers: [],
  payerBlockers: [],
  retainedMessage: null,
  notice: null,
};

const ISSUED: ClosureInvoiceRowView = {
  ...TO_ISSUE,
  key: 'issued:inv_1',
  tradeName: '',
  legalName: 'Chalet SAS',
  dayKind: 'issued',
  status: 'issued',
  number: 'FA-LFD-2030-000001',
};

interface World {
  readonly fixture: ComponentFixture<ClosureInvoices>;
  readonly asked: string[];
}

async function boot(read: () => Promise<ClosureInvoicesTableView>): Promise<World> {
  const asked: string[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: CollectionProcedureService,
        useValue: {
          invoicesTable: (legalEntityId: string, periodClosesAt: string) => {
            asked.push(`${legalEntityId}@${periodClosesAt}`);
            return read();
          },
        } satisfies Pick<CollectionProcedureService, 'invoicesTable'>,
      },
    ],
  });
  const fixture = TestBed.createComponent(ClosureInvoices);
  fixture.componentRef.setInput('legalEntityId', 'le_1');
  fixture.componentRef.setInput('periodClosesAt', '2030-03-31T22:00:00.000Z');
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, asked };
}

const element = (world: World): HTMLElement => world.fixture.nativeElement as HTMLElement;
const texts = (world: World, selector: string): string[] =>
  [...element(world).querySelectorAll(selector)].map((node) => node.textContent?.trim() ?? '');

describe('ClosureInvoices — les factures de la clôture', () => {
  it('nomme le client par son enseigne en gras, sa raison sociale dessous', async () => {
    const world = await boot(() => Promise.resolve({ rows: [TO_ISSUE] }));

    expect(world.asked).toEqual(['le_1@2030-03-31T22:00:00.000Z']);
    expect(texts(world, '[data-invoice-trade-name]')).toEqual(['Le Port']);
    expect(texts(world, '[data-invoice-legal-name]')).toEqual(['Boulangerie du Port SARL']);
  });

  it('dit les factures à venir indicatives, pas une table toute émise', async () => {
    const upcoming = await boot(() => Promise.resolve({ rows: [ISSUED, TO_ISSUE] }));
    expect(element(upcoming).querySelector('[data-closure-invoices-note]')).not.toBeNull();

    const issued = await boot(() => Promise.resolve({ rows: [ISSUED] }));
    expect(element(issued).querySelector('[data-closure-invoices-note]')).toBeNull();
    expect(texts(issued, '[data-invoice-number]')).toEqual(['FA-LFD-2030-000001']);
  });

  it('dit son échec sans inventer une table vide', async () => {
    const world = await boot(() => Promise.reject(new Error('panne')));

    expect(element(world).querySelector('[data-closure-invoices-error]')).not.toBeNull();
    expect(element(world).querySelector('[data-closure-invoices]')).toBeNull();
  });
});

function order(orderId: string, over: Partial<ProcedureOrderView> = {}): ProcedureOrderView {
  return {
    orderId,
    orderNumber: `ORD-${orderId}`,
    companyName: 'Boulangerie du Port SARL',
    tradeName: 'Le Port',
    serviceDay: '2030-03-20',
    fulfillmentMethod: 'delivery',
    totalCents: 1_000,
    status: 'receipt_confirmed',
    invoiceNumber: null,
    remainderPlannedOn: null,
    ...over,
  };
}

async function withOrders(world: World, orders: readonly ProcedureOrderView[]): Promise<void> {
  world.fixture.componentRef.setInput('orders', orders);
  await world.fixture.whenStable();
  world.fixture.detectChanges();
}

describe('ClosureInvoices — les bons sous leur facture (Hugo, 2026-12-15)', () => {
  const ORDERS = [order('a'), order('b'), order('z', { status: 'receipt_to_confirm' })];
  const table = { rows: [{ ...TO_ISSUE, orderIds: ['a', 'b'] }] };

  it('les garde repliés, les ouvre au clic, et liste à part celles sans facture', async () => {
    const world = await boot(() => Promise.resolve(table));
    await withOrders(world, ORDERS);

    expect(element(world).querySelector('[data-invoice-orders]')).toBeNull();
    const others = element(world).querySelector('[data-orders-without-invoice]');
    expect(others?.textContent).toContain('ORD-z');
    expect(others?.textContent).not.toContain('ORD-a');

    element(world)
      .querySelector<HTMLButtonElement>('[data-closure-invoices] button[aria-expanded]')
      ?.click();
    await world.fixture.whenStable();
    world.fixture.detectChanges();

    const drawer = element(world).querySelector('[data-invoice-orders]');
    expect(drawer?.textContent).toContain('ORD-a');
    expect(drawer?.textContent).toContain('ORD-b');
    expect(drawer?.querySelector('[data-order-client]')).toBeNull();
  });

  it('un statut choisi ouvre les factures qui en ont, et retire les autres', async () => {
    const world = await boot(() =>
      Promise.resolve({ rows: [...table.rows, { ...ISSUED, key: 'issued:vide' }] }),
    );
    await withOrders(world, ORDERS);
    world.fixture.componentRef.setInput('filter', 'receipt_confirmed');
    await world.fixture.whenStable();
    world.fixture.detectChanges();

    expect(texts(world, '[data-invoice-trade-name]')).toEqual(['Le Port']);
    expect(element(world).querySelector('[data-invoice-orders]')?.textContent).toContain('ORD-a');
    expect(element(world).querySelector('[data-orders-without-invoice]')).toBeNull();
  });

  it('nomme le site quand la facture couvre des sous-comptes', async () => {
    const world = await boot(() => Promise.resolve(table));
    await withOrders(world, [order('a', { companyName: 'CABRI', tradeName: '' }), order('b')]);
    element(world)
      .querySelector<HTMLButtonElement>('[data-closure-invoices] button[aria-expanded]')
      ?.click();
    await world.fixture.whenStable();
    world.fixture.detectChanges();

    expect(element(world).querySelector('[data-invoice-orders]')?.textContent).toContain('CABRI');
  });

  it('garde toutes les commandes à l’écran quand la table est illisible', async () => {
    const world = await boot(() => Promise.reject(new Error('panne')));
    await withOrders(world, ORDERS);

    expect(element(world).querySelector('[data-orders-without-invoice]')?.textContent).toContain(
      'ORD-a',
    );
  });
});

describe('ClosureInvoices — le règlement (Hugo, 2026-12-15)', () => {
  const debit = { means: 'sepa_debit', mandateReference: 'RUM-1' } as const;

  it('met en badge le moyen de chacune, et un mandat manquant comme un manque', async () => {
    const world = await boot(() =>
      Promise.resolve({
        rows: [
          { ...TO_ISSUE, key: 'a', payment: debit },
          { ...TO_ISSUE, key: 'b', payment: { ...debit, mandateReference: null } },
          { ...TO_ISSUE, key: 'c', payment: { means: 'bank_transfer', mandateReference: null } },
          { ...TO_ISSUE, key: 'd', payment: null },
        ],
      }),
    );

    expect(texts(world, '[data-invoice-payment]')).toEqual([
      'Prélèvement',
      'Prélèvement · mandat manquant',
      'Virement',
    ]);
  });

  it('dit l’échéance sur la ligne, le mandat et le retard dans le tiroir', async () => {
    const world = await boot(() => Promise.resolve({ rows: [{ ...ISSUED, payment: debit }] }));
    world.fixture.componentRef.setInput('issued', [
      {
        invoiceId: 'inv_1',
        number: ISSUED.number ?? '',
        payerCompanyId: 'c_port',
        payerName: 'Chalet SAS',
        issuedOn: '2030-04-02',
        dueOn: '2030-04-15',
        totalCents: 10_550,
        orderCount: 4,
        mandateReference: 'RUM-1',
        unbillableOrders: [],
      },
    ]);
    await world.fixture.whenStable();
    world.fixture.detectChanges();

    expect(texts(world, '[data-invoice-due]')[0]).toContain('15 avr. 2030');
    expect(element(world).querySelector('[data-invoice-facts]')).toBeNull();

    element(world)
      .querySelector<HTMLButtonElement>('[data-closure-invoices] button[aria-expanded]')
      ?.click();
    await world.fixture.whenStable();
    world.fixture.detectChanges();

    expect(texts(world, '[data-invoice-facts]')).toEqual([
      'Mandat RUM-1 · Émise en retard, le 2 avr. 2030',
    ]);
  });
});

describe('lineOf — une ligne mise en mots', () => {
  it('écrit les trois montants, le jour prévu et le statut', () => {
    expect(lineOf(TO_ISSUE)).toMatchObject({
      primaryName: 'Le Port',
      day: expect.stringMatching(/^prévue le /),
      statusLabel: 'À émettre',
      reasons: [],
    });
    expect(lineOf(TO_ISSUE).ht).toContain('100,00');
  });

  it('écrit « — » quand la pièce ne porte ni HT ni TVA (un devis rangé)', () => {
    const line = lineOf({ ...ISSUED, status: 'quote_shelved', htCents: null, vatCents: null });
    expect([line.ht, line.vat]).toEqual(['—', '—']);
  });

  it("dit ce qui retient une facture, et jusqu'à quand", () => {
    const line = lineOf({
      ...TO_ISSUE,
      status: 'retained',
      day: '2030-04-30',
      dayKind: 'before',
      orderBlockers: ['order_not_pointed'],
      payerBlockers: [
        { code: 'buyer_vat_missing', message: 'Le payeur n’a pas de numéro de TVA.' },
      ],
      retainedMessage: 'Refus rangé.',
    });
    expect(line.day).toMatch(/^à émettre avant le /);
    expect(line.reasons).toEqual([
      'des bons restent à pointer',
      'Le payeur n’a pas de numéro de TVA.',
      'Refus rangé.',
    ]);
  });
});

describe('lineOf — la retenue de l’e-mail (plan § 14.5)', () => {
  it('une émise retenue dit « Émise · pas envoyée »', () => {
    expect(lineOf({ ...ISSUED, notice: 'held' })).toMatchObject({
      statusLabel: 'Émise · pas envoyée',
      statusVariant: 'warning',
    });
  });

  it('une émise dont l’envoi est demandé le dit, pas encore parti', () => {
    expect(lineOf({ ...ISSUED, notice: 'send_requested' })).toMatchObject({
      statusLabel: 'Envoi demandé, pas encore parti',
      statusVariant: 'info',
    });
  });

  it('une émise envoyée reste « Émise »', () => {
    expect(lineOf(ISSUED)).toMatchObject({ statusLabel: 'Émise', statusVariant: 'success' });
  });
});

describe('ClosureInvoices — une commande facturée à part', () => {
  it('deux factures d’un même client : la seconde nomme sa commande', async () => {
    const world = await boot(() =>
      Promise.resolve({
        rows: [
          TO_ISSUE,
          {
            ...TO_ISSUE,
            key: 'upcoming:c_port:::o9',
            separateOrder: { orderId: 'o9', orderNumber: 'CMD-9' },
          },
        ],
      }),
    );

    expect(texts(world, '[data-invoice-trade-name]')).toEqual(['Le Port', 'Le Port']);
    expect(texts(world, '[data-invoice-separate]')).toEqual(['À part : CMD-9']);
  });
});
