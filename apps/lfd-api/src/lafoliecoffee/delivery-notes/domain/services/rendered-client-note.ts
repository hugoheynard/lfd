import type { ClientNote } from "@lfd/backoffice-contracts";

import type { NoteAdjustmentHeading } from "./note-adjustment-heading.js";
import type { ReplacingMention } from "./substitution-mentions.js";
import type { UndeliveredLine } from "./undelivered-lines.js";

/**
 * **L'entrée complète du rendu du BL client** : le BL chiffré composé — en-tête
 * et facturation lus sur la commande, parts par remise, lignes du bon — et ce
 * que la commande attend encore, calculé sur TOUS les bons frères. Le PDF se
 * rend d'elle seule (avec le logo, qui n'est pas du contenu).
 *
 * C'est elle qu'une version du bon fige (`documentation/commandes/reliquat/reliquat.md`, § 7) : figer
 * « en-tête et lignes » rendrait un document recalculé qui ne correspond à
 * aucun papier sorti.
 */
export interface RenderedClientNote {
  readonly note: ClientNote;
  readonly undelivered: readonly UndeliveredLine[];
  /**
   * Ce que ce bon remplace — le bon d'un complément de remplacement d'article
   * (`le-pointage-et-les-rattrapages.md`, partie 7). Absent : rien.
   */
  readonly replacing?: readonly ReplacingMention[];
  /**
   * La remise de plafond du complément, HT en centimes (`plan-prix-du-remplacement.md`,
   * § 2.3 bis) : le papier la dit sous le tableau, avec les articles
   * remplacés. Absent : aucune.
   */
  readonly replacingCeilingCents?: number;
  /**
   * Ce que le bon dit d'un rattrapage, en tête (`le-pointage-et-les-rattrapages.md`) :
   * le complément d'une commande, ou le bon remis rectifié. Absent : rien.
   */
  readonly adjustmentHeading?: NoteAdjustmentHeading;
}
