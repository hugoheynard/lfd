/**
 * **Le registre des sujets de cache** — quelles tables rendent faux chaque
 * sujet.
 *
 * Il est lu deux fois : par la brique, qui refuse un `StampedCache` dont le
 * sujet n'y est pas, et par la porte `cache-stamps`
 * (`dev-toolbox/gates/cache-stamps.mjs`), qui vérifie que chaque table nommée
 * ici a son `attach_cache_stamp` dans les migrations, et inversement. Un sujet
 * déclaré sans déclencheur ne serait jamais invalidé ; un déclencheur sans
 * sujet ferait payer des écritures pour rien.
 *
 * La porte lit ce fichier en texte : une entrée garde la forme ci-dessous,
 * chaînes littérales comprises.
 */
export interface CacheSubjectTable {
  readonly schema: string;
  readonly table: string;
  /** Les colonnes que le cache garde ; absent = toute écriture compte. */
  readonly columns?: readonly string[];
}

/**
 * Comment une requête apprend l'estampille d'un sujet.
 *
 * - `per-request` : relue en base une fois par requête (le défaut) ;
 * - `pushed` : reçue par l'écoute (`StampFeed`) tant qu'elle est saine, relue
 *   par requête sinon (plan
 *   `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`, § 2.3).
 */
export type CacheRegime = "pushed" | "per-request";

/** Un sujet et les tables qui le rendent faux. */
export interface CacheSubject {
  readonly subject: string;
  readonly tables: readonly CacheSubjectTable[];
  /** Absent = `per-request`. */
  readonly regime?: CacheRegime;
}

export const CACHE_SUBJECTS: readonly CacheSubject[] = [
  {
    // La société en mémoire (`lafoliecoffee/shared/company-snapshot/`) : les
    // colonnes de sa forme gardée, et elles seules, font monter l'estampille.
    // Poussé (plan `plan-l-estampille-generique.md`, § 4 bis) : aucune lecture
    // par requête tant qu'aucune société ne change.
    subject: "companies",
    regime: "pushed",
    tables: [
      {
        schema: "public",
        table: "companies",
        columns: [
          "id",
          "status",
          "archived_at",
          "parent_company_id",
          "granted_terms",
          "direct_debit_blocked_at",
          "forme_juridique",
          "raison_sociale",
          "enseigne",
          "siren",
          "reference",
          "preferred_pickup_address_id",
        ],
      },
    ],
  },
  {
    // Les droits du staff (`PrismaStaffAccessResolver`) et l'index des auteurs
    // (`StaffAuthorIndex`) : la fiche sans ce qui s'écrit au fil des clics, le
    // rôle, les dérogations, la table des `sub`. Poussé : aucune lecture par
    // requête tant que rien ne change.
    subject: "staff",
    regime: "pushed",
    tables: [
      {
        schema: "public",
        table: "staff_users",
        columns: [
          "id",
          "first_name",
          "last_name",
          "email",
          "job_title",
          "role",
          "role_key",
          "status",
          "auth0_id",
          "invited_at",
        ],
      },
      { schema: "public", table: "staff_role_definitions" },
      { schema: "public", table: "staff_permission_overrides" },
      { schema: "public", table: "staff_subject_aliases" },
    ],
  },
  {
    // Le numéro de la cloche (`PrismaStaffNotificationsVersionReader`) : il
    // plie le nombre de lignes, la dernière arrivée et la dernière lecture.
    // Poussé : la porte des versions ne relit plus la table tant que rien ne
    // bouge.
    subject: "staff-notifications",
    regime: "pushed",
    tables: [
      {
        schema: "public",
        table: "staff_notifications",
        columns: ["occurred_at", "read_at"],
      },
    ],
  },
];
