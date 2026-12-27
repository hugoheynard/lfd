import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OrderDraftSummaryView } from '@lfd/contracts';
import type {
  CounterCustomerCard,
  CounterOpeningsView,
  StaffPermission,
} from '@lfd/backoffice-contracts';

import { PermissionsStore } from '../../auth/permissions.store';
import { CounterOpeningsService } from '../../reglages/comptoir/counter-openings.service';
import { OrderDraftsService } from '../../commandes/order-drafts.service';

import { CounterCustomersService } from '../counter-customers.service';
import { CounterDeliveryNoteService } from '../counter-delivery-note.service';
import { NouvelleCommandeProPage } from './nouvelle-commande-pro-page';

function card(id: string, name: string, siret: string, tradeName = ''): CounterCustomerCard {
  return { id, name, tradeName, reference: `C-${id}`, siret };
}

/** Ce que rend `GET /admin/counter/customers` — des actives seulement, filtrées par le serveur. */
const CARDS: readonly CounterCustomerCard[] = [
  card('1', 'Café Périn', '81234567800019'),
  card('2', 'SAS Portuaire', '99988877700011', 'Hôtel du Port'),
];

/** Expose l'état protégé sans cast : la page est testée par ce qu'elle dérive. */
class Harness extends NouvelleCommandeProPage {
  get visibleIds(): string[] {
    return this.rows().map((row) => row.id);
  }
  get draftOf(): Record<string, string | null> {
    return Object.fromEntries(this.rows().map((row) => [row.id, row.draft]));
  }
  get loadState(): string {
    return this.state();
  }
  search(query: string): void {
    this.onSearchChange(query);
  }
  pick(id: string): void {
    this.choose(id);
  }
}

type DraftList = () => Promise<readonly OrderDraftSummaryView[]>;

/** Le double de la liste des brouillons : seule `list` est lue par la page. */
function draftsProvider(list: DraftList): {
  provide: typeof OrderDraftsService;
  useValue: Pick<OrderDraftsService, 'list'>;
} {
  return { provide: OrderDraftsService, useValue: { list } };
}

const NO_DRAFT: DraftList = () => Promise.resolve([]);

async function setup(
  list: () => Promise<readonly CounterCustomerCard[]>,
  drafts: DraftList = NO_DRAFT,
): Promise<Harness> {
  TestBed.configureTestingModule({
    providers: [
      draftsProvider(drafts),
      provideRouter([{ path: '**', children: [] }]),
      {
        provide: CounterDeliveryNoteService,
        useValue: { openCarrier: () => Promise.resolve() } satisfies Pick<
          CounterDeliveryNoteService,
          'openCarrier'
        >,
      },
      {
        provide: CounterCustomersService,
        useValue: { list } satisfies Pick<CounterCustomersService, 'list'>,
      },
    ],
  });
  const page = TestBed.runInInjectionContext(() => new Harness());
  await Promise.resolve();
  await Promise.resolve();
  return page;
}

describe('NouvelleCommandeProPage', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('montre les cartes du comptoir, sous leur nom d’usage', async () => {
    const page = await setup(() => Promise.resolve(CARDS));
    expect(page.loadState).toBe('ready');
    expect(page.visibleIds).toEqual(['1', '2']);
  });

  it('filtre par raison sociale, sans accents', async () => {
    const page = await setup(() => Promise.resolve(CARDS));
    page.search('perin');
    expect(page.visibleIds).toEqual(['1']);
  });

  it('filtre par enseigne', async () => {
    const page = await setup(() => Promise.resolve(CARDS));
    page.search('hotel');
    expect(page.visibleIds).toEqual(['2']);
  });

  it('filtre par SIRET dicté avec des espaces', async () => {
    const page = await setup(() => Promise.resolve(CARDS));
    page.search('999 888');
    expect(page.visibleIds).toEqual(['2']);
  });

  it('passe en erreur quand la liste ne se charge pas', async () => {
    const page = await setup(() => Promise.reject(new Error('hors service')));
    expect(page.loadState).toBe('error');
  });

  it('porte la pastille « Brouillon » sur le seul compte qui en a un', async () => {
    // Enregistré à l'instant : aujourd'hui, donc à l'heure.
    const savedAt = new Date().toISOString();
    const page = await setup(
      () => Promise.resolve(CARDS),
      () =>
        Promise.resolve([
          {
            companyId: '2',
            companyName: 'Société 2',
            content: null,
            savedAt,
            savedByName: 'Léa Martin',
          },
        ]),
    );
    expect(page.draftOf['1']).toBeNull();
    expect(page.draftOf['2']).toMatch(/^Brouillon · \d{1,2} h \d{2}$/);
  });

  it('reste utilisable, sans pastille, quand la liste des brouillons échoue (403)', async () => {
    const page = await setup(
      () => Promise.resolve(CARDS),
      () => Promise.reject(new Error('403')),
    );
    expect(page.loadState).toBe('ready');
    expect(page.visibleIds).toEqual(['1', '2']);
    expect(page.draftOf).toEqual({ '1': null, '2': null });
  });

  it('ouvre la saisie à part, jamais vers /comptes-clients', async () => {
    const page = await setup(() => Promise.resolve(CARDS));
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    page.pick('2');
    expect(navigate).toHaveBeenCalledWith(['/nouvelle-commande', '2'], {
      queryParamsHandling: 'preserve',
    });
  });
});

/** Arrive sur le sélecteur par une VRAIE navigation, avec l'état qu'y laisse la saisie. */
async function arriveWith(
  state: Record<string, unknown>,
  drafts: DraftList = NO_DRAFT,
  queryParams: Record<string, string> = {},
): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      draftsProvider(drafts),
      // Comme `app.config.ts` : l'adresse arrive dans les `input()`.
      provideRouter(
        [{ path: 'nouvelle-commande/pro', component: NouvelleCommandeProPage }],
        withComponentInputBinding(),
      ),
      {
        provide: CounterDeliveryNoteService,
        useValue: { openCarrier: () => Promise.resolve() } satisfies Pick<
          CounterDeliveryNoteService,
          'openCarrier'
        >,
      },
      {
        provide: CounterCustomersService,
        useValue: {
          list: () => Promise.resolve(CARDS),
        } satisfies Pick<CounterCustomersService, 'list'>,
      },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await TestBed.inject(Router).navigate(['/nouvelle-commande/pro'], { state, queryParams });
  harness.detectChanges();
  return harness.routeNativeElement ?? document.createElement('div');
}

describe('NouvelleCommandeProPage — retour de la saisie', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('le lien retour ramène à l’écran d’où l’on vient, et le nomme', async () => {
    const host = await arriveWith({}, NO_DRAFT, { retour: '/comptoir', point: 'p1' });
    const back = host.querySelector('fold-back-link a');
    expect(back?.getAttribute('href')).toBe('/comptoir');
    expect(back?.textContent).toContain('Retour au comptoir');
  });

  it('« Terminer » ramène à l’origine', async () => {
    const host = await arriveWith(
      { counterPlacedOrder: { orderNumber: 'CMD-42', paymentUrl: null } },
      NO_DRAFT,
      { retour: '/comptoir' },
    );
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    host.querySelector<HTMLElement>('[data-finish]')?.click();
    expect(navigate).toHaveBeenCalledWith('/comptoir');
  });

  it('AFFICHE le lien de règlement de la commande passée : le client est en face', async () => {
    const host = await arriveWith({
      counterPlacedOrder: { orderNumber: 'CMD-42', paymentUrl: 'https://pay.example/abc' },
    });
    expect(host.textContent).toContain('Commande CMD-42 enregistrée.');
    expect(host.querySelector('.url')?.textContent).toBe('https://pay.example/abc');
  });

  it('ne montre aucun lien quand la commande n’en a pas', async () => {
    const host = await arriveWith({
      counterPlacedOrder: { orderNumber: 'CMD-43', paymentUrl: null },
    });
    expect(host.textContent).toContain('Commande CMD-43 enregistrée.');
    expect(host.querySelector('.url')).toBeNull();
  });

  it('dit « passée, mais pas remise » quand la remise du retrait immédiat est refusée (L6)', async () => {
    const host = await arriveWith({
      counterPlacedOrder: {
        orderNumber: 'CMD-44',
        paymentUrl: null,
        handover: { orderId: 'o_44', refusal: 'Commande non réglée.' },
      },
    });
    const refused = host.querySelector('[data-handover-refused]');
    expect(refused?.textContent).toContain('Commande passée, mais pas remise.');
    expect(refused?.textContent).toContain('Commande non réglée.');
    expect(host.querySelector('[data-handover-done]')).toBeNull();
  });

  it('dit la commande remise et propose de réimprimer le bon (L6)', async () => {
    const host = await arriveWith({
      counterPlacedOrder: {
        orderNumber: 'CMD-45',
        paymentUrl: null,
        handover: { orderId: 'o_45', refusal: null },
      },
    });
    expect(host.textContent).toContain('Commande CMD-45 enregistrée et remise.');
    expect(host.querySelector('[data-handover-done]')?.textContent).toContain('Réimprimer le bon');
  });

  it('affiche la pastille dans la carte du compte qui a un brouillon', async () => {
    const savedAt = new Date().toISOString();
    const host = await arriveWith({}, () =>
      Promise.resolve([
        { companyId: '1', companyName: 'Société 1', content: null, savedAt, savedByName: null },
      ]),
    );
    const badges = host.querySelectorAll('[data-draft-badge]');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.closest('fold-card')?.textContent).toContain('Café Périn');
  });

  it('ne montre rien quand on arrive sans commande', async () => {
    const host = await arriveWith({});
    expect(host.textContent).not.toContain('enregistrée');
  });
});

describe('NouvelleCommandeProPage — ce que les réglages laissent ouvrir', () => {
  const RIGHTS: readonly StaffPermission[] = [
    'b2b_counter_accounts:write',
    'b2b_companies:write',
    'b2b_place_order:write',
  ];

  async function buttons(
    current: () => Promise<CounterOpeningsView>,
    rights = RIGHTS,
  ): Promise<{ account: boolean; prospect: boolean; unread: boolean }> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        draftsProvider(NO_DRAFT),
        provideRouter([]),
        { provide: CounterDeliveryNoteService, useValue: {} },
        { provide: CounterCustomersService, useValue: { list: () => Promise.resolve(CARDS) } },
        { provide: CounterOpeningsService, useValue: { current } },
        {
          provide: PermissionsStore,
          useValue: { can: (p: StaffPermission): boolean => rights.includes(p) },
        },
      ],
    });
    const fixture = TestBed.createComponent(NouvelleCommandeProPage);
    await fixture.whenStable();
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    // Chaque bouton montré a son aide, et une seule.
    for (const name of ['counter-account', 'prospect']) {
      const shown = host.querySelectorAll(`[data-${name}]`).length;
      expect(host.querySelectorAll(`[data-${name}-help]`)).toHaveLength(shown);
    }
    return {
      account: host.querySelector('[data-counter-account]') !== null,
      prospect: host.querySelector('[data-prospect]') !== null,
      unread: host.querySelector('[data-openings-unread]') !== null,
    };
  }

  const openings = (counterAccountsEnabled: boolean, prospectsEnabled: boolean) => () =>
    Promise.resolve({ counterAccountsEnabled, prospectsEnabled });

  it('chaque interrupteur retire son bouton, et lui seul', async () => {
    expect(await buttons(openings(true, true))).toEqual({
      account: true,
      prospect: true,
      unread: false,
    });
    expect(await buttons(openings(false, true))).toEqual({
      account: false,
      prospect: true,
      unread: false,
    });
    expect(await buttons(openings(true, false))).toEqual({
      account: true,
      prospect: false,
      unread: false,
    });
  });

  it('activé ne donne pas le droit : sans lui, aucun bouton et rien n’est lu', async () => {
    const current = vi.fn(openings(true, true));
    expect(await buttons(current, [])).toEqual({ account: false, prospect: false, unread: false });
    expect(current).not.toHaveBeenCalled();
  });

  it('réglage illisible : aucun bouton, et la page le dit', async () => {
    expect(await buttons(() => Promise.reject(new Error('503')))).toEqual({
      account: false,
      prospect: false,
      unread: true,
    });
  });
});
