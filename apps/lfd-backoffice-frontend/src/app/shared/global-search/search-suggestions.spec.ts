import type { ClientSearchView } from '@lfd/backoffice-contracts';
import type { AdminOrderRow } from '@lfd/contracts';
import { describe, expect, it } from 'vitest';

import { suggestionsOf, type SearchAnswers } from './search-suggestions';

function orderRow(over: Partial<AdminOrderRow> = {}): AdminOrderRow {
  return {
    id: 'o1',
    orderNumber: 'ORD-1209',
    placedAt: '2026-01-15T10:00:00.000Z',
    status: 'confirmed',
    cancelledBy: null,
    offPlan: false,
    supply: 'planned',
    shortfallReportedAt: null,
    paymentStatus: 'not_required',
    settlement: 'account',
    fulfillmentMethod: 'delivery',
    fulfillmentDay: '2026-01-16',
    clientele: 'pro',
    siteId: null,
    pickupLabel: null,
    fulfillmentWindow: null,
    subtotalCents: 0,
    vatCents: 0,
    totalCents: 0,
    customerLabel: 'SARL Gîte',
    companyId: 'c1',
    companyDisplayName: 'Gîte de Hauteville',
    origin: 'self_service',
    entryOrigin: null,
    ...over,
  };
}

const CLIENTS: ClientSearchView = {
  companies: [{ companyId: 'c1', name: 'Gîte de Hauteville', reference: 'C-83M26Z' }],
  contacts: [
    { companyId: 'c1', companyName: 'Gîte de Hauteville', name: 'Rose', email: 'rose@gite.test' },
  ],
};

function answers(over: Partial<SearchAnswers> = {}): SearchAnswers {
  return {
    clients: CLIENTS,
    orders: [orderRow()],
    invoices: [],
    catalogue: { products: [], categories: [] },
    sales: { products: [] },
    ...over,
  };
}

const labels = (query: string, given: SearchAnswers): string[] =>
  suggestionsOf(query, given).map((option) => option.label);

describe('Les propositions de la recherche globale', () => {
  it('la commande dont on tape le numéro passe devant le client', () => {
    expect(labels('1209', answers())[0]).toBe('ORD-1209');
  });

  it('trouvée par le nom du client, elle passe derrière', () => {
    expect(labels('gite', answers())).toEqual(['Gîte de Hauteville', 'Rose', 'ORD-1209']);
  });

  it('chaque proposition mène à sa page', () => {
    const [company, contact, order] = suggestionsOf('gite', answers()).map(
      (option) => option.value,
    );

    expect(company?.commands).toEqual(['/comptes-clients', 'c1']);
    expect(contact?.commands).toEqual(['/comptes-clients', 'c1', 'informations']);
    expect(Object.keys(contact?.queryParams ?? {})).toHaveLength(1);
    expect(order?.commands).toEqual(['/commandes', 'o1']);
    expect(order?.detail).toContain('Gîte de Hauteville · 16/01/2026');
  });

  it('un produit, une catégorie et une facture mènent à leur page', () => {
    const targets = suggestionsOf(
      'pain',
      answers({
        clients: { companies: [], contacts: [] },
        orders: [],
        catalogue: {
          products: [
            { id: 'p1', name: 'Pain', sku: 'PAI-1', categoryName: 'Pains', status: 'draft' },
          ],
          categories: [{ id: 'k1', name: 'Pains', archived: false }],
        },
        invoices: [
          {
            id: 'i1',
            number: 'FA-1',
            kind: 'credit_note',
            buyerName: 'SARL Gîte',
            issuedOn: '2026-01-31',
            totalTtcCents: 4909,
          },
        ],
      }),
    ).map((option) => option.value);

    expect(targets.map((target) => target.commands)).toEqual([
      ['/pim/produits', 'p1'],
      ['/pim/categories', 'k1'],
      ['/finance/factures', 'i1'],
    ]);
    expect(targets[0]?.detail).toBe('PAI-1 · Pains · brouillon');
    expect(targets[2]?.kind).toBe('Avoir');
  });

  it('les statistiques d’un produit s’ouvrent sur sa page d’analyse, retiré compris', () => {
    const [first] = suggestionsOf(
      'croissant',
      answers({
        clients: { companies: [], contacts: [] },
        orders: [],
        sales: { products: [{ sku: 'VIE-001-1', name: 'Croissant', served: false }] },
      }),
    );
    expect(first?.value).toMatchObject({
      kind: 'Statistiques',
      detail: 'VIE-001-1 · hors catalogue',
      commands: ['/analytics/produits'],
      queryParams: { produit: 'VIE-001-1' },
    });
  });

  it('une lecture en échec se dit, sans se choisir', () => {
    const last = suggestionsOf('gite', answers({ orders: null })).at(-1);
    expect(last?.label).toContain('commandes n’ont pas pu');
    expect(last?.disabled).toBe(true);
  });
});
