/**
 * **La version du bon remis d'une commande** — publiée par les bons de
 * livraison, lue par le brouillon d'« Un article remplacé »
 * (`plan-prix-du-remplacement.md`, § 6.4) : la saisie se commence contre une
 * version du bon, et un bon qui a changé depuis se dit à l'écran. Le bon de
 * rang 1 seulement : le remplacement refuse un reliquat.
 */
export abstract class HandedOverNoteVersionReader {
  /** `content_version` du bon de rang 1 remis ; `null` : la commande n'en a pas. */
  abstract versionOf(orderId: string): Promise<number | null>;
}
