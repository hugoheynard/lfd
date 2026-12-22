import type { StandingRole } from "./standing-role.js";

/**
 * Les rôles qui ADMINISTRENT une société : eux seuls règlent la carte d'un
 * site ou la carte commune (`sub-account-menu-writing.ts`). L'héritage, lui,
 * n'en dépend pas : tout rôle accepté au principal joue sur ses sites.
 */
export const MANAGING_ROLES: readonly StandingRole[] = ["owner", "admin"];

/**
 * Le plafond d'un rôle hérité : un `owner` du principal est `admin` dans le
 * site, et les gestes réservés au détenteur (transfert, second détenteur) lui
 * restent fermés. `orders` et `billing` sont sous le plafond : ils héritent
 * tels quels.
 */
const INHERITED_CEILING: StandingRole = "admin";

/**
 * **Le rôle effectif d'une personne dans une société X** — LA règle du §3,
 * écrite une fois.
 *
 * ```
 * rôle effectif dans X = max(rôle de membership(X),
 *                          min(rôle dans P, admin) si X.parent = P)
 * ```
 *
 * Tout rôle du principal joue sur ses sites (décidé par Hugo le 2026-11-27) :
 * un `orders` du principal commande pour eux, un `billing` en suit la
 * facturation. Le MAX (Hugo, 2026-10-05) : un owner du principal qui a aussi
 * `orders` dans le site y reste admin. `orders` et `billing` sont de même
 * rang et ne se comparent pas : à égalité, la membership PROPRE au site
 * l'emporte, parce qu'elle a été posée pour ce site-là.
 *
 * Jamais dans l'autre sens : une membership dans un sous-compte ne donne rien
 * sur le principal ni sur ses frères — l'appelant ne passe `roleInParent` que
 * pour le principal de X, et rien pour ses enfants.
 *
 * 🔴 Lue par UNE requête seulement depuis S6 (2026-10-23,
 * `documentation/comptes-client/entrer-dans-ses-sites.md`, « Une seule requête de rôle effectif ») :
 * `readCompanyStanding` de ce dossier, qui porte les conditions (membership
 * propre qui ouvre ; au principal : acceptée, principal `active`, site lié et
 * non suspendu). Aucun lecteur de rôle ne l'appelle en direct —
 * `lint:company-role-readers` le tient.
 *
 * @param ownRole la membership de la personne dans X, ou `null`.
 * @param roleInParent sa membership dans le principal de X, ou `null` si X
 *   n'a pas de principal ou qu'elle n'y est pas membre.
 */
export function effectiveRole(
  ownRole: StandingRole | null,
  roleInParent: StandingRole | null,
): StandingRole | null {
  const inherited = roleInParent === null ? null : capped(roleInParent);
  if (ownRole === null || inherited === null) {
    return ownRole ?? inherited;
  }
  return RANK[ownRole] >= RANK[inherited] ? ownRole : inherited;
}

function capped(role: StandingRole): StandingRole {
  return RANK[role] > RANK[INHERITED_CEILING] ? INHERITED_CEILING : role;
}

/** Du plus large au plus étroit : `owner` > `admin` > `orders` = `billing`. */
const RANK: Readonly<Record<StandingRole, number>> = { owner: 3, admin: 2, orders: 1, billing: 1 };
