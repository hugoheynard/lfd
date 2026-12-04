/**
 * **Le gel du titulaire** — le geste que la frappe d'un mandat demande à la
 * société (`plan-legal-entities.md`, § 4.2 et § 9 bis c).
 *
 * Un mandat signé nomme le créancier : dès le premier, le titulaire et
 * l'adresse du compte créancier ne changent plus. Le gel ne tient que si la
 * frappe et un changement de compte se sérialisent ; ce geste les sérialise.
 *
 * Joué dans l'unité de travail de l'appelant, AVANT qu'il relise le créancier
 * qu'il va imprimer : la relecture se fait alors sous le verrou, et un refus
 * de la frappe annule le gel avec la transaction.
 */
export abstract class CreditorFreeze {
  /**
   * Verrouille la ligne de l'entité (`FOR NO KEY UPDATE` : le mode de
   * l'écriture de l'entité, qui ne gêne pas les clés étrangères qui la
   * visent) et pose le gel s'il ne l'est pas — en faisant alors monter sa
   * `version`, pour qu'une écriture lue avant échoue au lieu de passer
   * derrière. **Idempotent** : un gel déjà posé ne déplace pas sa date et ne
   * touche pas la version, mais la ligne est verrouillée quand même. Une
   * entité inconnue ne pose rien.
   */
  abstract markFirstMandateIssued(legalEntityId: string, at: Date): Promise<void>;
}
