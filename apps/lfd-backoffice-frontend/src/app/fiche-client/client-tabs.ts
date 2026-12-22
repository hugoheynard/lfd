import type { FoldViewNavItem } from 'fold-ng';

import type { StaffPermission } from '@lfd/backoffice-contracts';

/** Une page de la fiche, et le droit qui l'ouvre. `null` = celui de la fiche suffit. */
interface ClientPage {
  /** Son nom ET son adresse, sous la fiche. */
  readonly key: string;
  readonly label: string;
  readonly permission: StaffPermission | null;
  /** Où la page a un sens ; absent = sur tout compte. */
  readonly only?: 'site' | 'principal';
}

/** Une entrée du menu : un sujet, et ses pages. La première ouvre le sujet. */
interface ClientTabGroup {
  readonly key: string;
  readonly label: string;
  readonly icon: NonNullable<FoldViewNavItem['icon']>;
  readonly pages: readonly ClientPage[];
}

/** La place du compte dans la hiérarchie ; `unknown` tant qu'elle n'est pas lue, ou si elle n'a pas pu l'être. */
export type ClientPlace = 'site' | 'principal' | 'alone' | 'unknown';

/**
 * Le menu de la fiche, rangé par SUJET (découpage validé par Hugo le
 * 2026-12-22). Chaque page garde son adresse : le groupement ne vit qu'ici, et
 * aucun lien enregistré ne casse.
 */
const GROUPS: readonly ClientTabGroup[] = [
  {
    key: 'dashboard',
    label: 'Tableau de bord',
    icon: 'dashboard',
    pages: [
      { key: 'dashboard', label: 'Vue d’ensemble', permission: null },
      { key: 'stats', label: 'Statistiques', permission: null },
      { key: 'alertes', label: 'Alertes', permission: null },
      { key: 'data', label: 'Données et journal', permission: null },
    ],
  },
  {
    key: 'informations',
    label: 'Informations',
    icon: 'company',
    pages: [{ key: 'informations', label: 'Informations', permission: null }],
  },
  {
    key: 'sous-comptes',
    label: 'Sous-comptes',
    icon: 'org-chart',
    pages: [
      { key: 'sous-comptes', label: 'Comptes rattachés', permission: null },
      // Ce que le principal laisse commander à ce site (`carte-des-sites.md`, § 3.1).
      { key: 'carte', label: 'Carte', permission: 'lfc_catalog:read', only: 'site' },
      // La carte commune n'existe que sur un principal (§ 6.1).
      {
        key: 'carte-des-sites',
        label: 'Carte des sites',
        permission: 'lfc_catalog:read',
        only: 'principal',
      },
    ],
  },
  {
    key: 'commandes',
    label: 'Commandes',
    icon: 'shopping-cart',
    pages: [
      { key: 'commandes', label: 'Commandes', permission: 'b2b_orders:read' },
      {
        key: 'paniers-recurrents',
        label: 'Paniers récurrents',
        permission: null,
      },
    ],
  },
  {
    key: 'tarifs',
    label: 'Tarifs et articles',
    icon: 'tag',
    pages: [
      { key: 'tarifs', label: 'Tarifs', permission: 'b2b_pricing:read' },
      {
        key: 'articles-reserves',
        label: 'Articles réservés',
        permission: 'lfc_made_to_order:read',
      },
    ],
  },
  {
    key: 'facturation',
    label: 'Factures',
    icon: 'receipt',
    pages: [{ key: 'facturation', label: 'Factures', permission: null }],
  },
  {
    // Derrière son propre droit : la comptabilité et le support lisent la fiche,
    // pas les notes de la commerciale.
    key: 'notes',
    label: 'Notes',
    icon: 'edit',
    pages: [{ key: 'notes', label: 'Notes', permission: 'b2b_client_notes:read' }],
  },
];

export interface ClientMenu {
  /** Les sujets offerts à ce lecteur sur ce compte. */
  readonly tabs: readonly FoldViewNavItem[];
  /** Les pages du sujet ouvert ; vide quand il n'en a qu'une. */
  readonly pages: readonly FoldViewNavItem[];
}

export interface ClientMenuInput {
  /** La page ouverte (`stats`, `commandes`…), lue dans l'adresse. */
  readonly current: string;
  readonly place: ClientPlace;
  readonly can: (permission: StaffPermission) => boolean;
}

/**
 * Compose le menu. Le front CACHE, le serveur REFUSE : ce filtre évite de
 * proposer une page que le garde de route refermerait sans rien dire.
 *
 * Un compte seul n'a pas d'entrée « Sous-comptes » : on y va depuis
 * Informations. Elle paraît quand même tant qu'on est dessus, et quand la
 * hiérarchie n'a pas pu être lue — une panne ne doit pas cacher des sites.
 */
export function clientMenu({ current, place, can }: ClientMenuInput): ClientMenu {
  const groups = GROUPS.map((group) => ({
    ...group,
    pages: group.pages.filter(
      (page) =>
        (page.permission === null || can(page.permission)) &&
        (page.only === undefined || page.only === place),
    ),
  })).filter(
    (group) =>
      group.pages.length > 0 &&
      (group.key !== 'sous-comptes' ||
        place !== 'alone' ||
        group.pages.some((page) => page.key === current)),
  );
  const open = groups.find((group) => group.pages.some((page) => page.key === current));
  return {
    tabs: groups.map((group) => {
      // Le sujet OUVERT pointe la page où l'on est : c'est l'adresse qui l'allume.
      const target = group === open ? current : (group.pages[0]?.key ?? group.key);
      return { key: group.key, label: group.label, icon: group.icon, link: target };
    }),
    pages: open !== undefined && open.pages.length > 1 ? open.pages.map(toItem) : [],
  };
}

function toItem(page: ClientPage): FoldViewNavItem {
  return { key: page.key, label: page.label, link: page.key };
}

/** La page ouverte, lue dans l'adresse : `/comptes-clients/:id/<page>[/…]`. */
export function clientPageOf(url: string): string {
  return url.split(/[?#]/)[0]?.split('/')[3] ?? '';
}
