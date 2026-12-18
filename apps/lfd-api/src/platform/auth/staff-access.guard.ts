import {
  hasStaffPermission,
  staffPermission,
  type StaffAction,
  type StaffPermission,
  type StaffResource,
} from "@lfd/backoffice-contracts";
import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { attachActor } from "../context/request-context.store.js";
import {
  ADMIN_ALSO_PERMISSION_KEY,
  ADMIN_PERMISSION_KEY,
  ADMIN_RESOURCE_KEY,
  ADMIN_SELF_KEY,
} from "./admin-surface.keys.js";
import { StaffAccessResolver } from "./staff-access.resolver.js";
import type { AuthenticatedStaffRequest } from "./staff-principal.js";
import { takeVerifiedStaff } from "./verified-staff-identity.js";

/** Les verbes qui ne modifient rien. Tout le reste demande l'écriture. */
const READ_ONLY_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Le **mur** de la surface admin : `AdminAuthGuard` dit qui se présente, ce
 * guard dit ce que cette personne a le droit de faire.
 *
 * Il est **fail-closed sur trois plans**, et c'est voulu :
 * - pas d'identité staff sur la requête ⇒ refus (le guard d'entrée n'a pas tourné) ;
 * - pas de ressource déclarée ⇒ refus (un contrôleur admin qui oublie
 *   `@AdminSurface` n'ouvre rien) ;
 * - `sub` inconnu de l'annuaire, ou fiche suspendue ⇒ refus.
 *
 * Un `403` faux est réparable ; un `200` faux ne l'est pas.
 *
 * C'est aussi **la seule porte qui pose l'auteur** : une fois la fiche résolue,
 * l'acteur du contexte devient son id — jamais le `sub` du jeton, identifiant
 * chez un tiers. Une requête refusée n'attache rien : elle reste `system`, et
 * rien de ce qu'elle n'a pas pu faire ne lui sera attribué (plan de l'auteur, D1).
 */
@Injectable()
export class StaffAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly resolver: StaffAccessResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedStaffRequest>();
    const principal = takeVerifiedStaff(request);
    if (principal === undefined) {
      throw new ForbiddenException("Identité staff absente.");
    }

    // On calcule l'exigence AVANT de résoudre : une surface mal montée doit être
    // refusée même si la personne aurait tous les droits.
    //
    // Une permission déclarée explicitement l'emporte sur le caractère réflexif :
    // sinon `@RequirePermission` posée sur `/admin/me` serait ignorée en silence,
    // et on croirait avoir restreint une route qui ne l'est pas.
    const explicit = this.declaredPermissions(context);
    const required: readonly StaffPermission[] | null =
      explicit ??
      (this.isReflexive(context) ? null : this.resourcePermissions(context, request.method));

    const access = await this.resolver.resolve(principal);
    if (access === null) {
      // On ne dit pas « vous n'êtes pas dans l'annuaire » : le message ne
      // distingue pas l'inconnu du non-autorisé.
      throw new ForbiddenException("Accès refusé.");
    }
    if (required !== null && !required.some((p) => hasStaffPermission(access.permissions, p))) {
      throw new ForbiddenException("Accès refusé.");
    }
    if (!this.alsoRequired(context).every((p) => hasStaffPermission(access.permissions, p))) {
      throw new ForbiddenException("Accès refusé.");
    }
    request.access = access;
    attachActor({ type: "staff", id: access.staffUserId });
    return true;
  }

  /** Vrai pour la surface réflexive (`/admin/me`), qui n'exige aucune permission. */
  private isReflexive(context: ExecutionContext): boolean {
    return (
      this.reflector.getAllAndOverride<boolean | undefined>(ADMIN_SELF_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) === true
    );
  }

  /** Les permissions que la route déclare explicitement (l'une suffit), s'il y en a. */
  private declaredPermissions(context: ExecutionContext): readonly StaffPermission[] | undefined {
    return this.reflector.getAllAndOverride<readonly StaffPermission[] | undefined>(
      ADMIN_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
  }

  /** Les permissions exigées EN PLUS (`@RequireAlsoPermission`) — toutes. */
  private alsoRequired(context: ExecutionContext): readonly StaffPermission[] {
    return (
      this.reflector.getAllAndOverride<readonly StaffPermission[] | undefined>(
        ADMIN_ALSO_PERMISSION_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? []
    );
  }

  /**
   * À défaut de déclaration : les ressources de la surface (l'une suffit), et
   * le verbe pour l'action — la même pour chacune.
   */
  private resourcePermissions(
    context: ExecutionContext,
    method: string,
  ): readonly StaffPermission[] {
    const resources = this.reflector.getAllAndOverride<readonly StaffResource[] | undefined>(
      ADMIN_RESOURCE_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (resources === undefined || resources.length === 0) {
      throw new ForbiddenException("Surface admin sans ressource déclarée.");
    }
    const action = actionFor(method);
    return resources.map((resource) => staffPermission(resource, action));
  }
}

/** Le verbe HTTP dit l'intention : lire ou écrire. */
function actionFor(method: string): StaffAction {
  return READ_ONLY_METHODS.has(method.toUpperCase()) ? "read" : "write";
}
