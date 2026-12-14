import { z } from "zod";

import { DELIVERED_CORRECTION_REASON_CODES } from "@lfd/contracts";
import { DELIVERED_REVIEW_REASON_CODES } from "@lfd/contracts";
import { SUBSTITUTION_REASON_CODES } from "@lfd/contracts";
import { cents, count, fact, payload, subjectLabel } from "./fact.js";

/**
 * **Le livré d'un bon remis, corrigé après coup** (`le-pointage-et-les-rattrapages.md`) — une décision d'argent proposée par une personne et validée
 * par une autre : le bon remis prend une nouvelle version, le solde suit. Ce
 * n'est PAS un départ incomplet : rien n'a été signalé au colisage, et rien
 * ne reste à livrer.
 *
 * Le sujet est la COMMANDE, son libellé son numéro ; le validateur et
 * l'instant viennent du contexte ; l'auteur est celui de la proposition
 * (`proposalId`), que son propre fait nomme. `noteNumber` et `contentVersion`
 * : le bon et sa version neuve ; `departing`
 * : ce qui est vraiment parti, article par article ; `billableBeforeCents` et
 * `billableAfterCents` : le montant facturable du bon avant et après ;
 * `replaced` : une correction vivante a été remplacée. Un remplacement
 * d'article (§ 35, partie 7) corrige aussi le bon : son motif est alors dans
 * la liste du remplacement. 🔴 Type irréversible.
 */
export const DELIVERED_CORRECTION_FACTS = {
  "order.delivered_corrected": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      noteNumber: z.string().min(1),
      contentVersion: z.number().int().min(1),
      departing: z.array(z.strictObject({ sku: z.string().min(1), quantity: count() })),
      billableBeforeCents: cents(),
      billableAfterCents: cents(),
      reasonCode: z.enum([
        ...DELIVERED_CORRECTION_REASON_CODES,
        ...SUBSTITUTION_REASON_CODES,
        // « Revoir le bon remis » écrit son motif commun, l'un des quatre.
        ...DELIVERED_REVIEW_REASON_CODES,
      ]),
      reason: z.string().min(1),
      replaced: z.boolean(),
    }),
  ),
};
