import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { OrderReminderRowView, OrderRemindersView } from '@lfd/backoffice-contracts';
import { FoldPanelHostService } from 'fold-ng';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { FROM_REMINDERS } from '../../../commandes/order-list-return';
import { NotifyService } from '../../../notify.service';
import { shiftDay } from '../../../production/previsionnel/previsionnel-range';
import { parisToday } from '../../../shared/paris-today';
import { VersionWatcher, type VersionWatch } from '../../../shared/version/version-watcher';
import { OrderRemindersService } from '../order-reminders.service';
import { RelancesPage } from './relances-page';

const TODAY = parisToday();
const TOMORROW = shiftDay(TODAY, 1);

function row(over: Partial<OrderReminderRowView> = {}): OrderReminderRowView {
  return {
    companyId: 'co_1',
    reference: 'C-AAA111',
    name: 'Chalet Sharpei',
    status: 'active',
    parent: null,
    contactName: 'Camille Durand',
    contactPhone: '0611223344',
    contactRole: null,
    contacts: [],
    lastOrderAt: null,
    lastOfferedAt: null,
    lastOrder: null,
    orderedForDay: false,
    ordersForDay: 0,
    expectedOrder: null,
    lastContact: null,
    subAccounts: null,
    orderAfterContact: null,
    ...over,
  };
}

const CALLED = {
  contactId: 'fact_1',
  at: `${TODAY}T10:00:00.000Z`,
  day: TODAY,
  mode: 'phone',
  by: 'Alix',
  note: null,
} as const;

function answer(origin: 'self_service' | 'back_office') {
  return {
    orderId: 'o_1',
    orderNumber: 'ORD-1',
    placedAt: `${TODAY}T11:00:00.000Z`,
    serviceDay: TOMORROW,
    origin,
    subAccountName: null,
    subAccountsSince: 0,
  };
}

/** Les clients de ces tests n'ont pas commandé : on les montre, sauf demande contraire. */
async function setup(
  first: readonly OrderReminderRowView[],
  { canWrite = true, hideNever = false } = {},
) {
  let rows = first;
  let watched: VersionWatch | null = null;
  const read = vi.fn((date: string): Promise<OrderRemindersView> =>
    Promise.resolve({
      date,
      today: TODAY,
      contactWindowDays: 14,
      ordersForDay: 0,
      offeredOrdersForDay: 0,
      rows,
    }),
  );
  const noteContact = vi.fn(() => Promise.resolve());
  const withdrawContact = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: OrderRemindersService, useValue: { read } },
      { provide: AdminCompaniesService, useValue: { noteContact, withdrawContact } },
      { provide: NotifyService, useValue: { success: vi.fn(), error: vi.fn() } },
      { provide: FoldPanelHostService, useValue: { open: vi.fn() } },
      {
        provide: PermissionsStore,
        useValue: { can: (right: string) => canWrite || !right.endsWith(':write') },
      },
      {
        provide: VersionWatcher,
        useValue: { watch: (spec: VersionWatch) => (watched = spec) },
      },
    ],
  });
  const fixture = TestBed.createComponent(RelancesPage);
  await settle(fixture);
  if (!hideNever) await showNever(fixture);
  return {
    fixture,
    read,
    noteContact,
    withdrawContact,
    /** Le serveur dit autre chose, et le veilleur s'en aperçoit. */
    async moved(next: readonly OrderReminderRowView[]) {
      rows = next;
      await (watched as VersionWatch | null)?.reload();
      await settle(fixture);
    },
    become(next: readonly OrderReminderRowView[]) {
      rows = next;
    },
  };
}

async function settle(fixture: ComponentFixture<RelancesPage>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

function text(fixture: ComponentFixture<RelancesPage>): string {
  return ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/gu, ' ');
}

function button(fixture: ComponentFixture<RelancesPage>, marker: string): HTMLButtonElement | null {
  return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[${marker}]`);
}

async function show(fixture: ComponentFixture<RelancesPage>, label: string): Promise<void> {
  const toggle = [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
      'fold-view-toggle button, fold-view-toggle [role="radio"]',
    ),
  ].find((option) => option.textContent?.includes(label) === true);
  expect(toggle).toBeDefined();
  toggle?.click();
  await settle(fixture);
}

/** Décoche « Masquer jamais commandé », coché d'office. */
async function showNever(fixture: ComponentFixture<RelancesPage>): Promise<void> {
  (fixture.nativeElement as HTMLElement)
    .querySelector<HTMLInputElement>('[data-hide-never] input')
    ?.click();
  await settle(fixture);
}

describe('Relances', () => {
  it('demande demain, et liste qui n’a rien commandé pour ce jour', async () => {
    const { fixture, read } = await setup([
      row(),
      row({
        companyId: 'co_2',
        name: 'Bistro Servi',
        orderedForDay: true,
        lastOrderAt: `${TODAY}T08:00:00.000Z`,
      }),
    ]);
    expect(read).toHaveBeenCalledWith(TOMORROW);
    expect(text(fixture)).toContain('Chalet Sharpei');
    expect(text(fixture)).toContain('Sans commande pour demain · 1');
    expect(text(fixture)).not.toContain('Bistro Servi');
  });

  it('note un appel en un clic, puis montre qu’il est fait', async () => {
    const page = await setup([row()]);
    page.become([row({ lastContact: CALLED })]);
    button(page.fixture, 'data-called')?.click();
    // La relecture suit l'écriture : deux lectures, celle du début et celle-ci.
    await vi.waitFor(() => expect(page.read).toHaveBeenCalledTimes(2));
    await settle(page.fixture);

    expect(page.noteContact).toHaveBeenCalledWith(
      'co_1',
      { mode: 'phone', date: TODAY },
      expect.any(String),
    );
    expect(text(page.fixture)).toContain('Téléphone, aujourd’hui');
    expect(text(page.fixture)).toContain('Pas de commande depuis');
    expect(button(page.fixture, 'data-called')).toBeNull();
  });

  it('retire de la liste le client qui vient de commander, sans recharger', async () => {
    const page = await setup([row({ lastContact: CALLED })]);
    await page.moved([
      row({
        lastContact: CALLED,
        orderedForDay: true,
        lastOrderAt: `${TODAY}T11:00:00.000Z`,
        orderAfterContact: answer('self_service'),
      }),
    ]);
    expect(text(page.fixture)).not.toContain('Chalet Sharpei');

    await show(page.fixture, 'Commandé après contact');
    expect(text(page.fixture)).toContain('Commandé par le client');
  });

  it('lit un groupe par ses sous-comptes, et leur dit le contact du principal', async () => {
    const parent = { id: 'co_1', name: 'Chalet Sharpei' };
    const { fixture } = await setup([
      row({
        lastContact: CALLED,
        subAccounts: { count: 2, orderedForDay: 1, lastOrderAt: `${TODAY}T08:00:00.000Z` },
      }),
      row({ companyId: 's_1', name: 'Étage 1', parent, orderedForDay: true, ordersForDay: 1 }),
    ]);
    await show(fixture, 'Commandé pour demain');
    expect(text(fixture)).toContain('par 1 sous-compte sur 2');
    expect(text(fixture)).toContain('Chalet Sharpei contacté : Téléphone, aujourd’hui');
    expect(text(fixture)).not.toContain('Rien pour demain');
  });

  it('annule un contact noté par erreur, et rend le bouton', async () => {
    const page = await setup([row({ lastContact: CALLED })]);
    page.become([row()]);
    const host = page.fixture.nativeElement as HTMLElement;
    host.querySelector<HTMLElement>('[data-withdraw] button')?.click();
    await settle(page.fixture);
    const confirm = [...document.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.includes('Annuler ce contact'),
    );
    confirm?.click();
    await vi.waitFor(() => expect(page.read).toHaveBeenCalledTimes(2));
    await settle(page.fixture);

    expect(page.withdrawContact).toHaveBeenCalledWith('co_1', 'fact_1');
    expect(button(page.fixture, 'data-called')).not.toBeNull();
    expect(button(page.fixture, 'data-withdraw')).toBeNull();
  });

  it('montre le HT de la dernière commande, et l’ouvre en disant d’où l’on vient', async () => {
    const { fixture } = await setup([
      row({
        lastOrderAt: `${TODAY}T08:00:00.000Z`,
        lastOrder: { orderId: 'o_9', orderNumber: 'ORD-9', pretaxCents: 12_345, isFirst: true },
      }),
    ]);
    const cell = (fixture.nativeElement as HTMLElement).querySelector('[data-last-order]');
    expect(text(fixture)).toContain('Première commande');
    expect(cell?.textContent).toMatch(/ORD-9\s*· 123,45\s€ HT/u);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    cell?.querySelector('a')?.click();
    expect(navigate.mock.calls[0]?.[1]).toMatchObject({ state: { [FROM_REMINDERS]: true } });
  });

  it('déplie tous les contacts du client avec leur rôle', async () => {
    const person = { fonction: '', email: 'x@lfc.test', phone: '0600000001' };
    const { fixture } = await setup([
      row({
        contactRole: 'owner',
        contacts: [
          { ...person, contactId: null, name: 'Camille Durand', role: 'owner' },
          { ...person, contactId: 'c_2', name: 'Lou Martin', role: 'orders' },
          { ...person, contactId: 'c_3', name: 'Alex Petit', role: null },
        ],
      }),
    ]);
    expect(text(fixture)).toContain('Détenteur du compte');
    expect(text(fixture)).not.toContain('Lou Martin');
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Voir tous les contacts"]')
      ?.click();
    await settle(fixture);
    expect(text(fixture)).toMatch(/Lou Martin\s*Commandes/u);
    expect(text(fixture)).toMatch(/Alex Petit\s*Rôle à préciser/u);
  });

  it('garde « Jamais commandé » à un client démarché, et dit l’offre', async () => {
    const { fixture } = await setup([row({ lastOfferedAt: `${TODAY}T08:00:00.000Z` })]);
    expect(text(fixture)).toContain('Jamais commandé');
    expect(text(fixture)).toContain('Commande offerte le');
  });

  it('masque d’office les clients jamais commandé, chiffres compris, sauf dans leur filtre', async () => {
    const { fixture } = await setup(
      [
        row(),
        row({ companyId: 'co_2', name: 'Bistro Habitué', lastOrderAt: `${TODAY}T08:00:00.000Z` }),
      ],
      { hideNever: true },
    );
    expect(text(fixture)).toContain('Sans commande pour demain · 1');
    expect(text(fixture)).toContain('Tous · 1');
    expect(text(fixture)).toContain('Bistro Habitué');
    expect(text(fixture)).not.toContain('Chalet Sharpei');

    await show(fixture, 'Jamais commandé');
    expect(text(fixture)).toContain('Jamais commandé · 1');
    expect(text(fixture)).toContain('Chalet Sharpei');

    await showNever(fixture);
    expect(text(fixture)).toContain('Sans commande pour demain · 2');
  });

  it('dit quand c’est l’équipe qui a pris la commande', async () => {
    const { fixture } = await setup([
      row({ lastContact: CALLED, orderAfterContact: answer('back_office') }),
    ]);
    expect(text(fixture)).toContain('Commandé par l’équipe');
  });

  it('ne propose pas de noter un contact sans le droit d’écrire les comptes', async () => {
    const { fixture } = await setup([row()], { canWrite: false });
    expect(button(fixture, 'data-called')).toBeNull();
    expect(button(fixture, 'data-other')).toBeNull();
  });

  it('précise la récurrence prévue d’un client sans commande, et la raison d’un refus', async () => {
    const { fixture } = await setup([
      row({ expectedOrder: { source: 'basket', state: 'expected', reason: null } }),
      row({
        companyId: 'co_2',
        name: 'Bistro',
        expectedOrder: { source: 'basket', state: 'refused', reason: 'Article retiré' },
      }),
    ]);
    expect(text(fixture)).toContain('Récurrence prévue');
    expect(text(fixture)).toContain('Récurrence refusée');
    expect(text(fixture)).toContain('Article retiré');
  });
});
