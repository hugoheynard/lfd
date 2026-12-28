import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import type {
  CounterCustomerCard,
  EventKind,
  EventOrderTermsView,
  SetEventOrderTermsPayload,
  StaffPermission,
} from '@lfd/backoffice-contracts';
import { FoldInlineConfirmComponent, FoldListboxComponent, FoldPanelHostService } from 'fold-ng';
import { beforeEach, describe, expect, it } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterCustomersService } from '../../comptoir/counter-customers.service';
import { NotifyService } from '../../notify.service';
import { EventCustomersService, type EventCustomer } from '../event-customers.service';
import { EventsService } from '../events.service';
import { EventClientCard } from './event-client-card';

const ALL: readonly StaffPermission[] = [
  'events:read',
  'events:write',
  'b2b_counter:read',
  'b2b_companies:read',
  'b2b_companies:write',
];

function customer(id: string, change: Partial<EventCustomer> = {}): EventCustomer {
  return {
    id,
    displayName: `Société ${id}`,
    preferredPickupId: null,
    status: 'active',
    settlesOnAccount: true,
    payerIsPublic: false,
    payerIsInHouse: false,
    addresses: [],
    buyers: [
      { userId: 'usr_a', firstName: 'Ana', lastName: 'Roy', email: 'a@x.fr', role: 'orders' },
      { userId: 'usr_o', firstName: 'Léo', lastName: 'Périn', email: 'l@x.fr', role: 'owner' },
    ],
    ...change,
  };
}

const CUSTOMERS: Readonly<Record<string, EventCustomer>> = {
  plain: customer('plain'),
  house: customer('house', { payerIsInHouse: true, settlesOnAccount: false }),
  public: customer('public', { payerIsPublic: true }),
  cash: customer('cash', { settlesOnAccount: false }),
  fresh: customer('fresh', { status: 'pending', settlesOnAccount: false }),
};

const TERMS: EventOrderTermsView = {
  companyId: 'plain',
  companyName: 'Société plain',
  buyerUserId: 'usr_a',
  buyerName: 'Ana Roy',
  settlement: 'account',
  deposit: null,
};

let calls: string[];
let sent: SetEventOrderTermsPayload[];
let refused: unknown[];
let failSave: Error | null;

beforeEach(() => {
  calls = [];
  sent = [];
  refused = [];
  failSave = null;
});

async function render(
  terms: EventOrderTermsView | null,
  options: {
    granted?: readonly StaffPermission[];
    canWrite?: boolean;
    orderCount?: number;
    kind?: EventKind;
    replaces?: string;
  } = {},
) {
  const granted = options.granted ?? ALL;
  const cards: readonly CounterCustomerCard[] = Object.values(CUSTOMERS)
    .filter((entry) => entry.id !== 'fresh')
    .map(({ id, displayName }) => ({
      id,
      name: displayName,
      tradeName: '',
      reference: `C-${id}`,
      siret: '',
    }));
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      { provide: PermissionsStore, useValue: { can: (p: StaffPermission) => granted.includes(p) } },
      {
        provide: NotifyService,
        useValue: { success: () => {}, refused: (error: unknown) => refused.push(error) },
      },
      {
        provide: CounterCustomersService,
        useValue: {
          list: async () => {
            calls.push('list');
            return cards;
          },
        } satisfies Pick<CounterCustomersService, 'list'>,
      },
      {
        provide: EventCustomersService,
        useValue: {
          read: async (id: string) => {
            calls.push(`get:${id}`);
            return CUSTOMERS[id];
          },
        } satisfies Pick<EventCustomersService, 'read'>,
      },
      {
        provide: EventsService,
        useValue: {
          setOrderTerms: async (_id: string, payload: SetEventOrderTermsPayload) => {
            if (failSave !== null) throw failSave;
            sent.push(payload);
          },
        } satisfies Pick<EventsService, 'setOrderTerms'>,
      },
      {
        provide: FoldPanelHostService,
        useValue: { open: () => ({ closed: Promise.resolve('fresh') }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(EventClientCard);
  fixture.componentRef.setInput('eventId', 'evt_1');
  fixture.componentRef.setInput('terms', terms);
  fixture.componentRef.setInput('canWrite', options.canWrite ?? true);
  fixture.componentRef.setInput('replaces', options.replaces ?? null);
  fixture.componentRef.setInput('kind', options.kind ?? null);
  fixture.componentRef.setInput('orderCount', options.orderCount ?? 0);
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    // Un tour de boucle : les lectures en chaîne sont des promesses, pas des tâches suivies.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (selector: string): Promise<void> => {
    const target = root.querySelector<HTMLElement>(selector);
    if (target === null) throw new Error(`absent : ${selector}`);
    target.click();
    await settle();
  };
  await settle();
  return {
    fixture,
    root,
    settle,
    click,
    pick: (name: string) =>
      click(
        `[data-customer] [aria-label="Choisir ${name}"], [data-customer][aria-label="Choisir ${name}"]`,
      ),
    segment: async (group: string, label: string): Promise<void> => {
      const radio = [...root.querySelectorAll<HTMLElement>(`${group} [role="radio"]`)].find(
        (entry) => entry.textContent.includes(label),
      );
      if (radio === undefined) throw new Error(`absent : ${label}`);
      radio.click();
      await settle();
    },
    choose: async (selector: string, value: string): Promise<void> => {
      const box = fixture.debugElement.query(By.css(selector));
      (box.componentInstance as FoldListboxComponent<string>).selectionChange.emit(value);
      await settle();
    },
    save: () => root.querySelector<HTMLButtonElement>('[data-terms-save]'),
  };
}

describe('EventClientCard', () => {
  it('prend un client de la liste, puis enregistre une fois tout choisi', async () => {
    const view = await render(null);
    await view.pick('Société plain');
    expect(calls).toEqual(['list', 'get:plain']);
    expect(view.save()?.disabled).toBe(true);
    expect(view.root.querySelector('[data-missing]')?.textContent).toContain('le règlement');

    await view.choose('[data-settlement]', 'account');
    await view.click('[data-terms-save]');
    expect(sent).toEqual([
      {
        companyId: 'plain',
        buyerUserId: 'usr_o',
        settlement: 'account',
        deposit: null,
      },
    ]);
  });

  it('retient le compte tout juste ouvert, absent de la liste', async () => {
    const view = await render(null);
    await view.click('[data-new-customer]');
    expect(calls).toContain('get:fresh');
    const current = view.root.querySelector<HTMLElement>('[data-current-customer]');
    expect(current?.textContent ?? '').toContain('Société fresh');
    expect(view.root.querySelector('[data-pending]')).not.toBeNull();
  });

  it('ne propose pas « Nouveau client » sans le droit d’écrire un compte client', async () => {
    const view = await render(null, { granted: ['events:write', 'b2b_counter:read'] });
    expect(view.root.querySelector('[data-new-customer]')).toBeNull();
    expect(view.root.querySelector('[data-customer]')).not.toBeNull();
  });

  it('ne propose pas « Nouveau client » à qui ne pourrait pas relire le compte créé', async () => {
    const view = await render(null, {
      granted: ['events:write', 'b2b_counter:read', 'b2b_companies:write'],
    });
    expect(view.root.querySelector('[data-new-customer]')).toBeNull();
  });

  it('dit qu’une maison ne sera pas facturée, et envoie in_house sans choix', async () => {
    const view = await render(null);
    await view.pick('Société house');
    expect(view.root.querySelector('[data-settlement]')).toBeNull();
    expect(view.root.querySelector('[data-in-house]')?.textContent).toContain('pas facturée');
    await view.click('[data-terms-save]');
    expect(sent[0]?.settlement).toBe('in_house');
  });

  it('écrit pourquoi un organisme public n’a pas de lien, et une société sans crédit pas de compte', async () => {
    const view = await render(null);
    await view.pick('Société public');
    expect(view.root.querySelector('[data-settlement-refusal]')?.textContent).toContain(
      'organisme public',
    );
    await view.click('[data-change-customer]');
    await view.pick('Société cash');
    expect(view.root.querySelector('[data-settlement-refusal]')?.textContent).toContain(
      'ne règle pas au compte',
    );
  });

  it('règle par virement avec un acompte fixe, envoyé en centimes', async () => {
    const view = await render(TERMS);
    expect(view.root.querySelector('[data-deposit-kind]')).toBeNull();
    await view.choose('[data-settlement]', 'transfer');
    await view.segment('[data-deposit-kind]', 'Somme fixe');
    expect(view.save()?.disabled).toBe(true);
    expect(view.root.querySelector('[data-missing]')?.textContent).toContain('l’acompte');
    const field = view.root.querySelector<HTMLInputElement>('[data-deposit-amount] input');
    if (field === null) throw new Error('champ absent');
    field.value = '150,10';
    field.dispatchEvent(new Event('input'));
    await view.settle();
    await view.click('[data-terms-save]');
    expect(sent[0]?.settlement).toBe('transfer');
    expect(sent[0]?.deposit).toEqual({ kind: 'amount', amountCents: 15_010 });
  });

  it('montre ce qui est enregistré quand le client ne se lit plus, et laisse en changer', async () => {
    const view = await render({ ...TERMS, companyId: 'gone', companyName: 'Société partie' });
    expect(view.root.querySelector('[data-terms-summary]')?.textContent).toContain(
      'Société partie',
    );
    expect(view.root.querySelector('[data-unreadable]')).not.toBeNull();
    await view.click('[data-change-customer]');
    await view.pick('Société plain');
    expect(view.root.querySelector('[data-current-customer]')).not.toBeNull();
  });

  it('se préremplit de ce qui est enregistré, sans rien à enregistrer', async () => {
    const view = await render(TERMS);
    expect(calls).toEqual(['get:plain']);
    expect(view.root.textContent).toContain('Ana Roy');
    expect(view.root.querySelector('[data-missing]')).toBeNull();
    expect(view.save()?.disabled).toBe(true);
  });

  it('changer de client retire le règlement devenu impossible', async () => {
    const view = await render(TERMS);
    await view.click('[data-change-customer]');
    await view.pick('Société cash');
    expect(view.root.querySelector('[data-missing]')?.textContent).toContain('le règlement');
    expect(view.save()?.disabled).toBe(true);
  });

  it('refuse avant l’envoi un client qui contredit le type de l’événement', async () => {
    const internal = await render(null, { kind: 'internal' });
    expect(internal.root.textContent).toContain('Maison et conditions');
    await internal.pick('Société plain');
    await internal.choose('[data-settlement]', 'link');
    expect(internal.root.querySelector('[data-kind-mismatch]')?.textContent).toContain(
      'pas une de nos maisons',
    );
    expect(internal.save()?.disabled).toBe(true);
    await internal.click('[data-change-customer]');
    await internal.pick('Société house');
    expect(internal.root.querySelector('[data-kind-mismatch]')).toBeNull();
    expect(internal.save()?.disabled).toBe(false);

    const forCustomer = await render(null, { kind: 'customer' });
    await forCustomer.pick('Société house');
    expect(forCustomer.save()?.disabled).toBe(true);
  });

  it('avertit que les commandes déjà saisies gardent les adresses de l’ancien client', async () => {
    const view = await render(TERMS, { orderCount: 2 });
    expect(view.root.querySelector('[data-stale-orders]')).toBeNull();
    await view.click('[data-change-customer]');
    await view.pick('Société cash');
    expect(view.root.querySelector('[data-stale-orders]')).not.toBeNull();
  });

  it('fait confirmer avant de remplacer un client sans compte', async () => {
    const view = await render(null, { replaces: 'Mme Roy' });
    await view.pick('Société plain');
    await view.choose('[data-settlement]', 'account');
    expect(view.save()).toBeNull();
    const confirm = view.fixture.debugElement.query(By.css('[data-terms-replace]'))
      .componentInstance as FoldInlineConfirmComponent;
    expect(confirm.message()).toContain('Mme Roy');
    confirm.confirmed.emit('');
    await view.settle();
    expect(sent).toHaveLength(1);
  });

  it('garde la saisie en cours quand la page relit l’événement', async () => {
    const view = await render(TERMS);
    await view.choose('[data-settlement]', 'link');
    view.fixture.componentRef.setInput('terms', { ...TERMS });
    await view.settle();
    expect(calls).toEqual(['get:plain']);
    expect(view.save()?.disabled).toBe(false);
  });

  it('montre le refus du serveur et garde la saisie', async () => {
    const view = await render(TERMS);
    await view.choose('[data-settlement]', 'link');
    failSave = new Error('refusé');
    await view.click('[data-terms-save]');
    expect(refused).toEqual([failSave]);
    expect(view.save()?.disabled).toBe(false);
  });

  it('en lecture seule, montre le bloc enregistré sans appeler de route', async () => {
    const view = await render(TERMS, { canWrite: false });
    expect(calls).toEqual([]);
    expect(view.root.querySelector('[data-terms-summary]')?.textContent).toContain('Ana Roy');
    expect(view.save()).toBeNull();
    expect(view.root.querySelector('[data-missing-right]')).toBeNull();
  });

  it('sans le droit du comptoir, nomme le droit et n’appelle aucune route', async () => {
    const view = await render(TERMS, { granted: ['events:read', 'events:write'] });
    expect(calls).toEqual([]);
    expect(view.root.querySelector('[data-missing-right]')?.textContent).toContain(
      'b2b_counter:read',
    );
    expect(view.root.textContent).toContain('Société plain');
    expect(view.save()).toBeNull();
  });
});
