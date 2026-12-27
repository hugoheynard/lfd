import { inject, Injector } from '@angular/core';
import { Router, type CanActivateFn, type UrlTree } from '@angular/router';
import type { StaffPermission } from '@lfd/backoffice-contracts';

import { ResupplySwitchStore } from '../shared/resupply-switch/resupply-switch.store';
import { PermissionsStore } from './permissions.store';

/**
 * Les destinations de premier niveau, dans l'ordre où on les propose à quelqu'un
 * qui arrive sur une page qui lui est fermée. L'ordre est celui du menu : on
 * renvoie vers la première porte ouverte, pas vers une page d'erreur.
 */
const LANDINGS: readonly {
  readonly permission: StaffPermission;
  readonly path: string;
  /** Une porte qui n'existe que réassort allumé : éteint, elle renverrait en rond. */
  readonly requiresResupply?: true;
}[] = [
  // EN TÊTE (app-coursier-ma-tournee.md, MT-D7 v2) : le livreur n'a que ce droit, et
  // sans cette entrée le garde le laisserait passer partout, de 403 en 403.
  // Seuls le livreur et l'admin le tiennent ; l'admin, qui a tout, n'est
  // jamais redirigé.
  { permission: 'delivery_driving:read', path: '/coursier' },
  { permission: 'b2b_companies:read', path: '/commercial/comptes-clients' },
  { permission: 'b2b_growth:read', path: '/commercial' },
  { permission: 'b2b_orders:read', path: '/commandes' },
  // Une entrée par geste du fournil et du retrait (2026-10-01,
  // `documentation/livraisons/droits/droits-par-geste.md`, 5.1) : sans elles, qui ne tient que le colisage
  // serait laissé passer de 403 en 403, comme le livreur avant sa ligne.
  { permission: 'production_worksheet:read', path: '/fournil' },
  { permission: 'production_plan:read', path: '/prod-manager' },
  // Les réassorts, droit à part (2026-10-28) : qui ne tient que lui y atterrit.
  {
    permission: 'production_resupply:read',
    path: '/prod-manager/reassorts',
    requiresResupply: true,
  },
  // `/production` redirige vers Prod manager (2026-10-10) : sans cette ligne,
  // qui ne tient que les réglages du fournil serait laissé sur un 403.
  { permission: 'production_settings:read', path: '/reglages/production/fournil' },
  { permission: 'production_packing:read', path: '/colisage' },
  { permission: 'handover_counter:read', path: '/comptoir/retrait' },
  // L'espace B2B et non plus ses points de retrait : devenus les sites, ils
  // sont sous `lfc_site_settings`, et y renvoyer qui ne tient que
  // `b2b_settings` le ferait rebondir sur un second refus.
  { permission: 'b2b_settings:read', path: '/catalogue-publie' },
  { permission: 'lfc_site_settings:read', path: '/reglages/sites' },
  // Réglages › Commandes (plan-reglages-commandes.md §3.3) : sans ces deux
  // lignes, qui ne tient que l'un de ces droits rebondirait de refus en refus.
  { permission: 'lfc_order_settings:read', path: '/reglages/commandes/heure-limite' },
  { permission: 'lfc_order_opening:read', path: '/reglages/commandes/qui-commande' },
  // Réglages › Légal (plan des CGV, C0′) : qui ne tient que `lfc_legal`
  // atterrit sur les CGV plutôt que de rebondir de refus en refus.
  { permission: 'lfc_legal:read', path: '/reglages/legal/cgv' },
  // L'éditeur d'e-mails et la médiathèque (2026-11-07, relevé au bâti de S5a) :
  // qui ne tient que l'un de ces droits rebondissait de refus en refus.
  { permission: 'mail_templates:read', path: '/emails' },
  { permission: 'media_library:read', path: '/mediatheque' },
  { permission: 'exports:read', path: '/export-des-ventes' },
  // Finance (les-espaces-du-back-office.md) : qui ne tient que
  // `company_finance` atterrit sur son tableau de bord.
  { permission: 'company_finance:read', path: '/finance' },
  // Le stock de la Folie Shop : qui ne tient que l'entrepôt atterrit sur lui.
  { permission: 'folie_shop_stock:read', path: '/folie-shop/stock' },
  // Sa valeur seule : ce qu'il vaut.
  { permission: 'folie_shop_stock_value:read', path: '/folie-shop/stock/valeur' },
  // Ses achats : qui ne tient que les fournisseurs et les conteneurs.
  { permission: 'folie_shop_purchasing:read', path: '/folie-shop/achats' },
  // Folie Events : le programme, ou seulement qui gère quelle société, ou
  // seulement le journal des ventes, ou seulement les clés des billets.
  { permission: 'folie_event_programme:read', path: '/folie-event' },
  { permission: 'folie_event_settings:read', path: '/folie-event/societes' },
  { permission: 'folie_event_legal:read', path: '/folie-event/legal' },
  { permission: 'folie_event_fiscal:read', path: '/folie-event/journal' },
  { permission: 'folie_event_keys:read', path: '/folie-event/cles' },
];

/**
 * Un garde qui **dit** ce qu'il ferme.
 *
 * Une fonction de garde est opaque : rien, ni à la relecture ni au test, ne
 * distingue `permissionGuard('b2b_settings:read')` de `permissionGuard('staff_access:read')`.
 * Porter la permission sur la fonction rend la table des routes inspectable —
 * c'est ce qui permet de vérifier que chaque écran est derrière le **bon** droit,
 * et pas seulement derrière un droit quelconque.
 */
export interface PermissionGuard extends CanActivateFn {
  readonly permission: StaffPermission;
}

/**
 * Garde de route : cette personne peut-elle voir cet écran ?
 *
 * **Le front cache, le serveur refuse.** Ce garde n'est pas un mur — il évite
 * d'ouvrir une page dont chaque appel rendrait `403`, ce qui ressemblerait à
 * une panne. Le vrai refus vient de `StaffAccessGuard`, côté backend.
 *
 * Refusée, la navigation est **redirigée** vers la première destination
 * autorisée plutôt que bloquée : renvoyer `false` laisse l'utilisateur sur une
 * page vide, sans rien lui dire de ce qu'il peut faire à la place.
 */
export function permissionGuard(permission: StaffPermission): PermissionGuard {
  const guard = (): Promise<boolean | UrlTree> => admitOrRedirect([permission]);
  // La permission voyage AVEC le garde : sans ça, la table des routes ne dit
  // pas quel droit ouvre quel écran, et un garde hérité du mauvais parent est
  // indiscernable du bon (cf. `app.routes.spec.ts`).
  return Object.assign(guard, { permission });
}

/** Un garde qui laisse passer **l'un OU l'autre** des droits qu'il dit. */
export interface AnyPermissionGuard extends CanActivateFn {
  readonly anyOf: readonly StaffPermission[];
}

/**
 * Garde de route **« l'un ou l'autre »** — le pendant du `@RequireAnyPermission`
 * du serveur, pour un écran que deux métiers lisent sans que l'un reçoive la
 * ressource de l'autre (la fiche d'un bac : le colisage et le chargement,
 * 2026-10-02).
 *
 * Au moins une permission par la signature, comme côté serveur : une liste
 * vide ne dirait rien. Même redirection qu'un garde simple quand aucune ne
 * tient.
 */
export function anyPermissionGuard(
  first: StaffPermission,
  ...others: readonly StaffPermission[]
): AnyPermissionGuard {
  const anyOf = [first, ...others] as const;
  const guard = (): Promise<boolean | UrlTree> => admitOrRedirect(anyOf);
  return Object.assign(guard, { anyOf });
}

/** Laisse passer si l'une des permissions tient, sinon redirige vers la première porte ouverte. */
async function admitOrRedirect(anyOf: readonly StaffPermission[]): Promise<boolean | UrlTree> {
  const permissions = inject(PermissionsStore);
  const router = inject(Router);
  const injector = inject(Injector);

  await permissions.ensureLoaded();
  if (anyOf.some((permission) => permissions.can(permission))) {
    return true;
  }
  const open = LANDINGS.filter((landing) => permissions.can(landing.permission));
  // L'interrupteur n'est lu que si une porte en dépend : la plupart des refus n'en ont pas besoin.
  const resupply = open.some((landing) => landing.requiresResupply === true)
    ? injector.get(ResupplySwitchStore)
    : null;
  await resupply?.ensureLoaded();
  const fallback = open.find(
    (landing) => landing.requiresResupply !== true || resupply?.enabled() === true,
  );
  // Aucune porte ouverte : on laisse passer et la racine dira ce qu'il en est.
  // Rediriger en rond serait pire qu'une page qui explique.
  return fallback === undefined ? true : router.parseUrl(fallback.path);
}
