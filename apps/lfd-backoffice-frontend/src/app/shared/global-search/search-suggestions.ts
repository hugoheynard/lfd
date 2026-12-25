import { formatCents } from '@lfd/b2b-ui/order';
import type {
  ClientSearchView,
  InvoiceSearchHit,
  ProductSearchView,
} from '@lfd/backoffice-contracts';
import type { AdminOrderRow } from '@lfd/contracts';
import type { CatalogueSearchView } from '@lfd/pim-contracts';
import type { FoldIconName, FoldSelectOption } from 'fold-ng';

import { informationTabParams } from '../../fiche-client/informations/information-tabs';
import { searchKey } from '../search/search-key';

/** Où mène une proposition, et ce que sa ligne montre. */
export interface SearchTarget {
  readonly key: string;
  readonly icon: FoldIconName;
  /** Ce que c'est : « Commande », « Client », « Produit »… */
  readonly kind: string;
  readonly detail: string;
  readonly commands: readonly string[];
  readonly queryParams: Readonly<Record<string, string>>;
}

export type SearchSuggestion = FoldSelectOption<SearchTarget>;

/** Une lecture : `null` si elle a échoué, vide si elle n'a rien trouvé ou n'a pas été demandée. */
export interface SearchAnswers {
  readonly clients: ClientSearchView | null;
  readonly orders: readonly AdminOrderRow[] | null;
  readonly invoices: readonly InvoiceSearchHit[] | null;
  readonly catalogue: CatalogueSearchView | null;
  /** Les produits dont on peut lire les ventes. */
  readonly sales: ProductSearchView | null;
}

const NOWHERE = { commands: [], queryParams: {} } as const;

const FAILURES: Readonly<Record<keyof SearchAnswers, string>> = {
  clients: 'Les clients n’ont pas pu être cherchés',
  orders: 'Les commandes n’ont pas pu être cherchées',
  invoices: 'Les factures n’ont pas pu être cherchées',
  catalogue: 'Les produits n’ont pas pu être cherchés',
  sales: 'Les statistiques des produits n’ont pas pu être cherchées',
};
const SOURCES: readonly (keyof SearchAnswers)[] = [
  'clients',
  'sales',
  'catalogue',
  'invoices',
  'orders',
];

/**
 * Les propositions, dans l'ordre où on les cherche : d'abord la commande dont on
 * a tapé le numéro, puis les clients, leurs contacts, les ventes des produits, le catalogue, les factures,
 * et enfin les commandes trouvées autrement. Une lecture en échec se DIT : sans
 * cela, « pas de commande » se lirait comme une réponse.
 */
export function suggestionsOf(query: string, answers: SearchAnswers): readonly SearchSuggestion[] {
  const { clients, orders, invoices, catalogue, sales } = answers;
  const rows = orders ?? [];
  const byNumber = rows.filter((row) => namesOrder(row, query));
  const suggestions = [
    ...byNumber.map(orderSuggestion),
    ...(clients?.companies ?? []).map(companySuggestion),
    ...(clients?.contacts ?? []).map(contactSuggestion),
    ...(sales?.products ?? []).map(salesSuggestion),
    ...(catalogue?.products ?? []).map(productSuggestion),
    ...(catalogue?.categories ?? []).map(categorySuggestion),
    ...(invoices ?? []).map(invoiceSuggestion),
    ...rows.filter((row) => !byNumber.includes(row)).map(orderSuggestion),
  ];
  // Rien trouvé : la liste reste vide, et c'est le texte du vide qui dit l'échec.
  if (suggestions.length === 0) {
    return [];
  }
  return [
    ...suggestions,
    ...SOURCES.filter((source) => answers[source] === null).map((source) =>
      failure(source, FAILURES[source]),
    ),
  ];
}

/** Une lecture au moins a-t-elle échoué ? */
export function anyFailed(answers: SearchAnswers): boolean {
  return SOURCES.some((source) => answers[source] === null);
}

/** La saisie est-elle dans son numéro, ou dans la référence que le client lui donne ? */
function namesOrder(row: AdminOrderRow, query: string): boolean {
  const needle = searchKey(query);
  return [row.orderNumber, row.externalOrderNumber ?? ''].some((name) =>
    searchKey(name).includes(needle),
  );
}

function orderSuggestion(row: AdminOrderRow): SearchSuggestion {
  const reference = row.externalOrderNumber ?? null;
  return {
    label: row.orderNumber,
    value: {
      key: `order:${row.id}`,
      icon: 'shopping-cart',
      kind: 'Commande',
      detail: [
        row.companyDisplayName ?? row.customerLabel,
        ...(reference === null ? [] : [`réf. ${reference}`]),
        ...(row.fulfillmentDay === null ? [] : [frenchDay(row.fulfillmentDay)]),
        formatCents(row.totalCents),
      ].join(' · '),
      commands: ['/commandes', row.id],
      queryParams: {},
    },
  };
}

function companySuggestion(company: ClientSearchView['companies'][number]): SearchSuggestion {
  return {
    label: company.name,
    value: {
      key: `company:${company.companyId}`,
      icon: 'company',
      kind: 'Client',
      detail: company.reference,
      commands: ['/comptes-clients', company.companyId],
      queryParams: {},
    },
  };
}

function contactSuggestion(contact: ClientSearchView['contacts'][number]): SearchSuggestion {
  return {
    label: contact.name === '' ? contact.email : contact.name,
    value: {
      key: `contact:${contact.companyId}:${contact.email}:${contact.name}`,
      icon: 'user',
      kind: 'Contact',
      detail:
        contact.name === '' ? contact.companyName : `${contact.companyName} · ${contact.email}`,
      commands: ['/comptes-clients', contact.companyId, 'informations'],
      queryParams: informationTabParams('users'),
    },
  };
}

/** Les ventes d'un produit ; sa fiche au référentiel est une autre proposition. */
function salesSuggestion(product: ProductSearchView['products'][number]): SearchSuggestion {
  return {
    label: product.name,
    value: {
      key: `sales:${product.sku}`,
      icon: 'stats',
      kind: 'Statistiques',
      detail: [product.sku, ...(product.served ? [] : ['hors catalogue'])].join(' · '),
      commands: ['/analytics/produits'],
      queryParams: { produit: product.sku },
    },
  };
}

const PRODUCT_STATES = { draft: 'brouillon', published: null, archived: 'archivé' } as const;

function productSuggestion(product: CatalogueSearchView['products'][number]): SearchSuggestion {
  const state = PRODUCT_STATES[product.status];
  return {
    label: product.name,
    value: {
      key: `product:${product.id}`,
      icon: 'product',
      kind: 'Produit',
      detail: [product.sku, product.categoryName, ...(state === null ? [] : [state])].join(' · '),
      commands: ['/pim/produits', product.id],
      queryParams: {},
    },
  };
}

function categorySuggestion(category: CatalogueSearchView['categories'][number]): SearchSuggestion {
  return {
    label: category.name,
    value: {
      key: `category:${category.id}`,
      icon: 'category',
      kind: 'Catégorie',
      detail: category.archived ? 'archivée' : '',
      commands: ['/pim/categories', category.id],
      queryParams: {},
    },
  };
}

function invoiceSuggestion(invoice: InvoiceSearchHit): SearchSuggestion {
  return {
    label: invoice.number,
    value: {
      key: `invoice:${invoice.id}`,
      icon: 'receipt',
      kind: invoice.kind === 'invoice' ? 'Facture' : 'Avoir',
      detail: [
        invoice.buyerName,
        frenchDay(invoice.issuedOn),
        formatCents(invoice.totalTtcCents),
      ].join(' · '),
      commands: ['/finance/factures', invoice.id],
      queryParams: {},
    },
  };
}

function failure(key: string, label: string): SearchSuggestion {
  return {
    label,
    disabled: true,
    value: { key: `failure:${key}`, icon: 'alert', kind: '', detail: 'Réessayez', ...NOWHERE },
  };
}

/** `2026-12-22` → `22/12/2026` : un jour du calendrier, sans passer par un instant. */
function frenchDay(day: string): string {
  return day.split('-').reverse().join('/');
}
