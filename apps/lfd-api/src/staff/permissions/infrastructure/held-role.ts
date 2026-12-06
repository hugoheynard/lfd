import {
  ALL_STAFF_PERMISSIONS,
  SUPER_ADMIN_ROLE_KEY,
  SUPER_ADMIN_ROLE_LABEL,
  resolvePermissionsFromGrants,
  roleGrantsSchema,
  toRoleGrants,
  type RoleGrants,
  type StaffOverride,
  type StaffPermission,
  type StaffRole,
} from "@lfd/backoffice-contracts";

/**
 * **Le rôle qu'une fiche porte, lu en base** — et ce qu'il accorde.
 *
 * Plan `documentation/droits-et-permissions/plan-roles-lus-en-base.md` §3.2. Un seul endroit
 * sait passer d'une ligne `staff_users` (et de sa définition jointe) à des
 * droits : le résolveur d'accès, `/admin/me` et la liste de l'annuaire le
 * lisent tous trois. Deux implémentations de la même règle divergeraient, et
 * l'écran afficherait des droits que le guard n'applique pas.
 *
 * Infrastructure et non domaine : il relit un `jsonb` avec le schéma Zod du
 * contrat.
 */

/** Ce qu'une lecture de fiche doit sélectionner pour résoudre son rôle. */
export const HELD_ROLE_SELECT = {
  role: true,
  roleKey: true,
  roleDefinition: { select: { label: true, grants: true, archivedAt: true } },
} as const;

/**
 * La forme lue — un sous-ensemble de la ligne, sans type Prisma.
 *
 * `roleKey` et sa définition ne sont jamais nuls depuis le 2026-10-01
 * (`staff_users.role_key NOT NULL`, clé étrangère vers la définition —
 * `documentation/livraisons/droits/plan-droits-par-geste.md`, 5.2). `role`, l'ancien
 * enum, n'est plus lu pour décider.
 */
export interface HeldRoleRow {
  readonly role: StaffRole | null;
  readonly roleKey: string;
  readonly roleDefinition: {
    readonly label: string;
    readonly grants: unknown;
    readonly archivedAt: Date | null;
  };
}

/** Le rôle résolu : sa clé, son libellé, et l'effectif qu'il donne avec les écarts. */
export interface ResolvedRole {
  readonly key: string;
  readonly label: string;
  readonly permissions: readonly StaffPermission[];
}

/** Où part une définition illisible : le log applicatif, avec la clé. */
export type UnreadableGrantsReporter = (roleKey: string, error: unknown) => void;

/**
 * **La** question « cette fiche est-elle celle de secours ? » — une seule
 * réponse, lue par le résolveur, l'annuaire et la politique (plan §3.4).
 * L'adresse est celle de la FICHE, jamais celle d'un jeton ; les deux sont
 * normalisées (minuscules) à l'écriture.
 */
export function isRescueFiche(ficheEmail: string, rescueEmail: string): boolean {
  return ficheEmail === rescueEmail;
}

/** La clé portée — `role_key`, la seule que le résolveur lit. */
export function heldRoleKey(row: HeldRoleRow): string {
  return row.roleKey;
}

/** Le libellé, celui de la définition. */
export function heldRoleLabel(row: HeldRoleRow): string {
  return row.roleDefinition.label;
}

/**
 * Les droits que le rôle accorde — le tableau du §3.2, ligne par ligne.
 *
 * - définition active et lisible → ses `grants` ;
 * - définition archivée → **aucun** droit par le rôle ;
 * - `grants` illisibles → **aucun** droit par le rôle, et l'erreur est
 *   rapportée avec la clé : une ligne corrompue ne fait tomber que ce rôle ;
 *
 * Le repli `role_key` nul → `ROLE_GRANTS[role]` est RETIRÉ (2026-10-01,
 * `plan-droits-par-geste.md`, 5.2) : la colonne est `NOT NULL`, et
 * `ROLE_GRANTS` n'est plus qu'une graine. Plus aucun droit ne vient du code.
 */
export function heldRoleGrants(row: HeldRoleRow, report: UnreadableGrantsReporter): RoleGrants {
  const definition = row.roleDefinition;
  if (definition.archivedAt !== null) {
    return {};
  }
  const parsed = roleGrantsSchema.safeParse(definition.grants);
  if (!parsed.success) {
    report(row.roleKey, parsed.error);
    return {};
  }
  return toRoleGrants(parsed.data);
}

/**
 * Le rôle et l'effectif d'une fiche.
 *
 * `isRescue` : c'est la fiche racine (§3.4). Elle résout **toujours**
 * `superadmin` — quels que soient son rôle, la table et ses écarts. C'est à
 * l'appelant d'établir que la fiche est bien celle-là, par la ligne trouvée,
 * jamais par l'adresse d'un jeton.
 */
export function resolveHeldRole(
  row: HeldRoleRow,
  overrides: readonly StaffOverride[],
  isRescue: boolean,
  report: UnreadableGrantsReporter,
): ResolvedRole {
  if (isRescue) {
    return {
      key: SUPER_ADMIN_ROLE_KEY,
      label: SUPER_ADMIN_ROLE_LABEL,
      permissions: ALL_STAFF_PERMISSIONS,
    };
  }
  return {
    key: heldRoleKey(row),
    label: heldRoleLabel(row),
    permissions: resolvePermissionsFromGrants(heldRoleGrants(row, report), overrides),
  };
}
