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
 * Vide tant qu'aucun sujet réel n'est posé : le premier, la société, viendra
 * avec son lot (`documentation/caching-usage/plan-la-societe-en-memoire.md`).
 * La porte lit ce fichier en texte : une entrée garde la forme ci-dessous,
 * chaînes littérales comprises.
 */
export interface CacheSubjectTable {
  readonly schema: string;
  readonly table: string;
  /** Les colonnes que le cache garde ; absent = toute écriture compte. */
  readonly columns?: readonly string[];
}

/** Un sujet et les tables qui le rendent faux. */
export interface CacheSubject {
  readonly subject: string;
  readonly tables: readonly CacheSubjectTable[];
}

export const CACHE_SUBJECTS: readonly CacheSubject[] = [
  {
    // La société en mémoire (`lafoliecoffee/shared/company-snapshot/`) : les
    // colonnes de sa forme gardée, et elles seules, font monter l'estampille.
    subject: "companies",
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
];
