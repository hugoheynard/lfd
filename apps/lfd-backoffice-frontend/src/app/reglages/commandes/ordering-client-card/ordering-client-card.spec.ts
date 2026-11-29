import { HttpErrorResponse } from '@angular/common/http';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type {
  ClientOrderingFactsView,
  CounterParticularCard,
  StaffPermission,
} from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../../auth/permissions.store';
import { CounterParticularsService } from '../../../comptoir/counter-particulars.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import type { AdminCompany } from '../../../comptes-clients/admin-company';
import { OrderingGridService } from '../ordering-grid.service';
import { OrderingClientCard, type ClientChoice } from './ordering-client-card';

/**
 * **Voir pour un client** (`plan-qui-commande-et-comment.md`, § 3.7, C7) : le
 * choix lit ce que le serveur sait du client et le rend à la grille ; une
 * lecture en échec dit « non lu » et rend la grille de principe ; un 404 ou
 * un 409 dit le message du serveur.
 */

const FACTS: ClientOrderingFactsView = {
  client: {
    kind: 'company',
    audience: 'b2b',
    ordersOpen: false,
    canOrder: true,
    firstServiceDay: null,
    publicPayer: true,
  },
  companyStatus: 'active',
  accountSettlement: 'blocked',
  inHouse: true,
  siteMenu: 'common',
};

const CHALET: AdminCompany = {
  id: 'c_chalet',
  reference: 'C-0042',
  raisonSociale: 'Chalet des Neiges SAS',
  enseigne: 'Chalet des Neiges',
  formeJuridique: 'SAS',
  siret: '81234567800019',
  siren: '',
  vatNumber: '',
  status: 'active',
  grantedTerms: [],
  requestedTerm: null,
  directDebitBlocked: false,
  primaryContact: {
    id: null,
    role: null,
    firstName: 'Claire',
    lastName: 'Martin',
    fonction: '',
    email: 'claire@chalet.fr',
    phone: '',
  },
  owner: { firstName: 'Julien', lastName: 'Deschamps', email: 'julien@chalet.fr' },
  kbis: null,
  hasOpenSupportRequest: false,
  parent: null,
  createdAt: '2026-08-01T09:00:00.000Z',
  declaredVia: null,
  piecesReached: [],
  archivedAt: null,
  activatedAt: null,
  warnings: [],
};

const MARIE: CounterParticularCard = {
  id: 'u_marie',
  firstName: 'Marie',
  lastName: 'Dupont',
  maskedEmail: 'm***@exemple.fr',
  maskedPhone: '',
  connectable: true,
  noShowCount: 0,
};

class FakeGrid {
  readonly asked: string[] = [];
  answer: Promise<ClientOrderingFactsView> = Promise.resolve(FACTS);

  company(id: string): Promise<ClientOrderingFactsView> {
    this.asked.push(`company:${id}`);
    return this.answer;
  }

  particular(id: string): Promise<ClientOrderingFactsView> {
    this.asked.push(`particular:${id}`);
    return this.answer;
  }
}

interface Mounted {
  readonly fixture: ComponentFixture<OrderingClientCard>;
  readonly choices: (ClientChoice | null)[];
}

const ALL: readonly StaffPermission[] = [
  'b2b_companies:read',
  'b2b_counter:read',
  'b2b_place_order:write',
];

function mount(api: FakeGrid, granted: readonly StaffPermission[] = ALL): Mounted {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [OrderingClientCard],
    providers: [
      { provide: OrderingGridService, useValue: api },
      { provide: AdminCompaniesService, useValue: { list: () => Promise.resolve([CHALET]) } },
      { provide: CounterParticularsService, useValue: { search: () => Promise.resolve([MARIE]) } },
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
    ],
  });
  const fixture = TestBed.createComponent(OrderingClientCard);
  const choices: (ClientChoice | null)[] = [];
  fixture.componentInstance.choice.subscribe((choice) => choices.push(choice));
  fixture.detectChanges();
  return { fixture, choices };
}

async function settle(fixture: ComponentFixture<OrderingClientCard>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
}

const host = (fixture: ComponentFixture<OrderingClientCard>): HTMLElement =>
  fixture.nativeElement as HTMLElement;

describe('OrderingClientCard', () => {
  it('ne lit pas les comptes à l’ouverture, seulement à la première frappe', async () => {
    const { fixture } = mount(new FakeGrid());
    expect(fixture.componentInstance['companiesState']()).toBe('idle');

    fixture.componentInstance['search']('chalet');
    await settle(fixture);

    expect(host(fixture).querySelector('[data-company="c_chalet"]')?.textContent).toContain(
      'Chalet des Neiges',
    );
  });

  it('choisir une société lit sa vue, rend son client à la grille, et dit chaque fait', async () => {
    const api = new FakeGrid();
    const { fixture, choices } = mount(api);

    fixture.componentInstance['search']('chalet');
    await settle(fixture);
    host(fixture).querySelector<HTMLButtonElement>('[data-company="c_chalet"] button')?.click();
    await settle(fixture);

    expect(api.asked).toEqual(['company:c_chalet']);
    expect(choices.at(-1)).toEqual({ label: 'Chalet des Neiges', client: FACTS.client });
    expect(host(fixture).querySelector('[data-client-name]')?.textContent).toContain(
      'Pour Chalet des Neiges',
    );
    const facts = host(fixture).querySelector('[data-client-facts]');
    expect(facts?.querySelector('[data-fact="audience"]')?.textContent).toContain('Pro.');
    expect(facts?.querySelector('[data-fact="opening"]')?.textContent).toContain(
      'une exemption le couvre (③)',
    );
    expect(facts?.querySelector('[data-fact="settlement"]')?.textContent).toContain('Bloqué.');
    expect(facts?.querySelector('[data-fact="public-payer"]')?.textContent).toContain(
      'Pas de panier récurrent.',
    );
    expect(facts?.querySelector('[data-fact="in-house"]')?.textContent).toContain(
      'Chaque commande naît offerte.',
    );
    expect(facts?.querySelector('[data-fact="site-menu"]')?.textContent).toContain(
      'Celle de son principal',
    );
    expect(facts?.querySelector('[data-fact="not-yet-read"]')?.textContent).toContain(
      'ne sont pas encore lus ici',
    );
  });

  it('« Effacer » rend la grille de principe', async () => {
    const { fixture, choices } = mount(new FakeGrid());
    await fixture.componentInstance['pickCompany'](CHALET);
    await settle(fixture);

    host(fixture).querySelector<HTMLButtonElement>('[data-clear-client]')?.click();
    await settle(fixture);

    expect(choices.at(-1)).toBeNull();
    expect(host(fixture).querySelector('[data-client-facts]')).toBeNull();
    expect(host(fixture).querySelector('[data-company-search]')).not.toBeNull();
  });

  it('🔴 une lecture en échec dit « non lu » et laisse la grille de principe', async () => {
    const api = new FakeGrid();
    api.answer = Promise.reject(new Error('réseau'));
    const { fixture, choices } = mount(api);

    await fixture.componentInstance['pickCompany'](CHALET);
    await settle(fixture);

    expect(choices).toEqual([null]);
    expect(host(fixture).querySelector('[data-client-unread]')?.textContent).toContain('Non lu');
    expect(host(fixture).textContent).not.toContain('Fermé');
  });

  it('un 409 dit le message du serveur', async () => {
    const api = new FakeGrid();
    api.answer = Promise.reject(
      new HttpErrorResponse({
        status: 409,
        error: { message: 'Cette fiche est rattachée à une société.' },
      }),
    );
    const { fixture, choices } = mount(api);

    await fixture.componentInstance['pickParticular'](MARIE);
    await settle(fixture);

    expect(api.asked).toEqual(['particular:u_marie']);
    expect(choices).toEqual([null]);
    expect(host(fixture).querySelector('[data-client-refused]')?.textContent).toContain(
      'Cette fiche est rattachée à une société.',
    );
  });

  it('propose le particulier sans « Nouvelle fiche »', async () => {
    const { fixture } = mount(new FakeGrid());

    fixture.componentInstance['chooseKind']('particular');
    await settle(fixture);

    expect(host(fixture).querySelector('app-particular-picker')).not.toBeNull();
    expect(host(fixture).querySelector('[data-open-create]')).toBeNull();
  });

  it('sans le droit de chercher un particulier, ne propose que la société', () => {
    const { fixture } = mount(new FakeGrid(), ['b2b_companies:read']);

    expect(host(fixture).querySelector('[data-client-kind]')).toBeNull();
    expect(host(fixture).querySelector('[data-company-search]')).not.toBeNull();
  });
});
