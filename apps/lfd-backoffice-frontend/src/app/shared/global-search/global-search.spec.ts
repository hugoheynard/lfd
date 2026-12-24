import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import type { ClientSearchView } from '@lfd/backoffice-contracts';
import type { AdminOrderRow } from '@lfd/contracts';
import { describe, expect, it, vi } from 'vitest';

import { PermissionsStore } from '../../auth/permissions.store';
import { GlobalSearch } from './global-search';
import { GlobalSearchService } from './global-search.service';

const GITE: ClientSearchView = {
  companies: [{ companyId: 'c1', name: 'Gîte', reference: 'C-1' }],
  contacts: [],
};

function setup(rights: readonly string[], api: Partial<GlobalSearchService> = {}) {
  const clients = vi.fn(api.clients ?? (() => Promise.resolve(GITE)));
  const orders = vi.fn(api.orders ?? (() => Promise.resolve<readonly AdminOrderRow[]>([])));
  const invoices = vi.fn(api.invoices ?? (() => Promise.resolve([])));
  const catalogue = vi.fn(
    api.catalogue ?? (() => Promise.resolve({ products: [], categories: [] })),
  );
  const sales = vi.fn(api.sales ?? (() => Promise.resolve({ products: [] })));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: GlobalSearchService, useValue: { clients, orders, invoices, catalogue, sales } },
      {
        provide: PermissionsStore,
        useValue: { can: (right: string): boolean => rights.includes(right) },
      },
    ],
  });
  const fixture = TestBed.createComponent(GlobalSearch);
  fixture.detectChanges();
  return {
    fixture,
    search: fixture.componentInstance,
    clients,
    orders,
    invoices,
    catalogue,
    sales,
  };
}

const BOTH = ['b2b_orders:read', 'b2b_companies:read'];
const ALL = [...BOTH, 'b2b_accounting:read', 'pim_catalog:read'];

describe('La recherche de l’en-tête', () => {
  it('n’existe pas pour qui ne lit ni commandes ni clients', () => {
    const { fixture } = setup(['b2b_settings:read']);
    expect((fixture.nativeElement as HTMLElement).querySelector('fold-combobox')).toBeNull();
  });

  it('n’interroge que ce que la personne a le droit de lire', async () => {
    const { search, clients, orders } = setup(['b2b_companies:read']);
    search['onQuery']('gite');
    await search['search']('gite');

    expect(clients).toHaveBeenCalledWith('gite');
    expect(orders).not.toHaveBeenCalled();
    expect(search['suggestions']().map((option) => option.label)).toEqual(['Gîte']);
  });

  it('les statistiques d’un produit suivent le droit des analyses, pas celui du référentiel', async () => {
    const { search, sales, catalogue } = setup(['b2b_growth:read']);
    search['onQuery']('croissant');
    await search['search']('croissant');

    expect(sales).toHaveBeenCalledWith('croissant');
    expect(catalogue).not.toHaveBeenCalled();
  });

  it('un montant n’interroge que les commandes et les factures', async () => {
    const { search, clients, orders, invoices, catalogue } = setup(ALL);
    search['onQuery']('49,09');
    await search['search']('49,09');

    expect(orders).toHaveBeenCalledWith({ totalCents: 4909 });
    expect(invoices).toHaveBeenCalledWith({ totalCents: 4909 });
    expect(clients).not.toHaveBeenCalled();
    expect(catalogue).not.toHaveBeenCalled();
  });

  it('un caractère ne cherche rien, et le champ le dit', async () => {
    const { search, clients } = setup(BOTH);
    search['onQuery']('g');
    await search['search']('g');

    expect(clients).not.toHaveBeenCalled();
    expect(search['emptyText']()).toContain('2 caractères');
  });

  it('une réponse dépassée par une nouvelle frappe est jetée', async () => {
    const { search } = setup(BOTH);
    search['onQuery']('gite');
    const late = search['search']('gite');
    search['onQuery']('chalet');
    await late;

    expect(search['suggestions']()).toEqual([]);
    expect(search['searching']()).toBe(true);
  });

  it('tout en échec : « n’a pas abouti », jamais « aucun résultat »', async () => {
    const refuse = (): Promise<never> => Promise.reject(new Error('réseau'));
    const { search } = setup(BOTH, { clients: refuse, orders: refuse });
    search['onQuery']('gite');
    await search['search']('gite');

    expect(search['emptyText']()).toContain('n’a pas abouti');
  });

  it('choisir ouvre la page et vide le champ', async () => {
    const { search } = setup(BOTH);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    search['onQuery']('gite');
    await search['search']('gite');
    const target = search['suggestions']()[0]?.value;
    if (target === undefined) {
      throw new Error('Une proposition était attendue.');
    }
    search['go'](target);

    expect(navigate).toHaveBeenCalledWith(['/comptes-clients', 'c1'], { queryParams: {} });
    expect(search['query']()).toBe('');
  });
});
