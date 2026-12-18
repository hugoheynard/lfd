import type { StaffPermission, StaffResource } from "@lfd/backoffice-contracts";
import { applyDecorators, SetMetadata, UseGuards } from "@nestjs/common";

import { AdminAuthGuard } from "./admin-auth.guard.js";
import { Public } from "./public.decorator.js";
import {
  ADMIN_ALSO_PERMISSION_KEY,
  ADMIN_PERMISSION_KEY,
  ADMIN_RESOURCE_KEY,
  ADMIN_SELF_KEY,
} from "./admin-surface.keys.js";
import { StaffAccessGuard } from "./staff-access.guard.js";

// Ré-exportées pour que les appelants historiques gardent leur chemin d'import ;
// elles sont DÉFINIES dans `admin-surface.keys.ts`, qui ne dépend de rien —
// sans quoi le guard, qui les lit, boucle un cycle avec ce fichier.
export { ADMIN_PERMISSION_KEY, ADMIN_RESOURCE_KEY, ADMIN_SELF_KEY };

/**
 * Déclare un contrôleur comme **surface admin** portant sur une ressource.
 *
 * Un seul décorateur monte les trois choses qui allaient toujours ensemble :
 * `@Public()` désarme le guard client global, `AdminAuthGuard` réarme la porte
 * staff, et `StaffAccessGuard` vérifie le périmètre. Les tenir séparés, c'était
 * accepter qu'on en oublie un — et un contrôleur admin sans son mur ne se voit
 * pas à la lecture.
 *
 * **L'action se déduit du verbe HTTP** : `GET`/`HEAD` demandent `read`, tout le
 * reste demande `write`. Le défaut est juste dans l'écrasante majorité des cas,
 * et {@link RequirePermission} couvre l'exception (un `POST` qui ne fait que
 * chercher, par exemple).
 *
 * **Plusieurs ressources** : `@AdminSurface("company_finance", "b2b_accounting")`
 * exige `<l'une>:<action du verbe>`. C'est la forme d'une bascule de droit :
 * le nouveau droit est accepté à côté de l'ancien, sans toucher à l'action que
 * le verbe déduit (`les-espaces-du-back-office.md`). Une méthode à
 * permission explicite garde sa liste telle quelle — la porte
 * `admin-surface-write-not-read` y refuse un `:read` sur un verbe d'écriture.
 *
 * **Fail-closed** : une route admin sans ressource déclarée est refusée. Ajouter
 * un contrôleur en oubliant ce décorateur donne un `403`, jamais un accès.
 */
export function AdminSurface(
  first: StaffResource,
  ...others: readonly StaffResource[]
): ClassDecorator {
  const resources: readonly StaffResource[] = [first, ...others];
  return applyDecorators(
    Public(),
    UseGuards(AdminAuthGuard, StaffAccessGuard),
    SetMetadata(ADMIN_RESOURCE_KEY, resources),
  );
}

/**
 * Exige une permission **précise** sur une route, au lieu de celle que le verbe
 * HTTP impliquerait. À réserver aux cas où le verbe ment sur l'intention.
 */
export function RequirePermission(permission: StaffPermission): MethodDecorator {
  return SetMetadata(ADMIN_PERMISSION_KEY, [permission]);
}

/**
 * Exige **l'une OU l'autre** des permissions listées sur une route.
 *
 * Pour une lecture qu'un second métier doit voir sans recevoir la ressource
 * entière : la flotte, le départ et les réglages du calcul se lisent sous
 * `delivery_settings:read` **ou** `delivery_rounds:read`, parce que préparer
 * une tournée demande de les voir, jamais de les modifier (plan de préparation
 * de tournée, Q10 « A »). L'écriture, elle, reste déduite du verbe.
 *
 * Au moins une permission est exigée par la signature : une liste vide
 * n'exprimerait rien, et « aucune exigence » est le travail d'`AdminSelfSurface`.
 */
export function RequireAnyPermission(
  first: StaffPermission,
  ...others: readonly StaffPermission[]
): MethodDecorator {
  return SetMetadata(ADMIN_PERMISSION_KEY, [first, ...others]);
}

/**
 * Exige **en plus** de ce que la route demande déjà (le verbe, ou une
 * déclaration explicite) chacune des permissions listées — toutes, pas l'une.
 *
 * Pour un geste qui écrit chez deux métiers : acheter un candidat de la
 * bibliothèque d'achat (`delivery_rounds:write`, déduit du verbe) crée un
 * véhicule de la flotte, qui demande aussi `delivery_settings:write` — un droit
 * de simulateur ne crée pas un véhicule (`plan-bibliotheque-d-achat.md`, B-D6).
 */
export function RequireAlsoPermission(
  first: StaffPermission,
  ...others: readonly StaffPermission[]
): MethodDecorator {
  return SetMetadata(ADMIN_ALSO_PERMISSION_KEY, [first, ...others]);
}

/**
 * Surface **réflexive** : « qui suis-je et que puis-je faire ».
 *
 * Elle exige une identité staff résolue — donc une fiche connue et non
 * suspendue — mais **aucune permission** : sinon il faudrait un droit pour
 * apprendre qu'on n'en a aucun, et l'écran ne pourrait même pas se dessiner.
 * C'est la seule exception au modèle, et elle ne lit rien d'autre que soi.
 */
export function AdminSelfSurface(): ClassDecorator {
  return applyDecorators(
    Public(),
    UseGuards(AdminAuthGuard, StaffAccessGuard),
    SetMetadata(ADMIN_SELF_KEY, true),
  );
}
