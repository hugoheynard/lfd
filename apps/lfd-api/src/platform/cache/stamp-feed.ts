/**
 * Port **StampFeed** — les estampilles **poussées** par la base (`LISTEN`).
 *
 * L'adaptateur (`PgStampFeed`) tient une connexion directe en écoute sur le
 * canal `cache_stamps` et garde, pour chaque sujet, la plus haute estampille
 * reçue. Il ne répond que quand l'écoute est **prouvée saine** (battement
 * récent sur la connexion d'écoute, relecture complète faite après le
 * `LISTEN`) : sinon `null`, et la brique relit l'estampille en base comme pour
 * un sujet `per-request` (plan
 * `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`, § 2).
 */
export abstract class StampFeed {
  /**
   * La dernière estampille reçue pour `subject`, ou `null` quand l'écoute
   * n'est pas prouvée saine ou que le sujet n'a pas de ligne en base.
   */
  abstract latest(subject: string): string | null;

  /**
   * Oublie les estampilles reçues et les relit en base. Réservé à la remise à
   * zéro des tests : le `TRUNCATE` du harnais fait redescendre les compteurs,
   * ce qu'aucune notification ne sait dire.
   */
  abstract forget(): Promise<void>;
}
