import { z } from "zod";

import { DELIVERED_SUPPLEMENT_REASON_CODES } from "@lfd/contracts";
import { DELIVERED_REVIEW_REASON_CODES } from "@lfd/contracts";
import { SUBSTITUTION_READ_PRICINGS, SUBSTITUTION_REASON_CODES } from "@lfd/contracts";
import { GESTURE_REASON_CODES, ONE_OFF_GESTURE_MODES } from "@lfd/contracts";
import {
  cents,
  count,
  day,
  fact,
  instant,
  millicents,
  named,
  payload,
  subjectLabel,
} from "./fact.js";

/** Un article d'un remplacement : son SKU, sa quantité (des grammes au poids), son unité. */
function substitutedArticle() {
  return z.strictObject({
    sku: z.string().min(1),
    quantity: count(),
    saleUnit: z.enum(["piece", "weight"]),
  });
}

/**
 * **Un complément constaté après coup** (`le-pointage-et-les-rattrapages.md`) — un article livré en plus, jamais saisi, facturé par une
 * petite commande à part, née remise le jour de sa commande d'origine. Une
 * décision d'argent proposée par une personne et validée par une autre.
 *
 * Le sujet est le COMPLÉMENT, son libellé son numéro ; `origin` : la commande
 * d'origine, avec son numéro du moment ; `proposalId` : la proposition validée
 * (son propre fait nomme l'auteur) ; `receivedOn` : le jour de réception, celui
 * de l'origine ; `pricedAsOf` : l'instant de la passation de l'origine, dont
 * le complément prend le prix ; `lines` : ce qui est parti en plus ;
 * `totalHtCents` et `totalCents` : son montant, sans frais de port — ce que
 * le journal de la croissance compte. Aucun `order.fulfilled`, aucun
 * `commerce.order_placed` ne l'accompagne. 🔴 Type irréversible.
 *
 * Un remplacement (`kind = substitution`, § 35, partie 7) dit en plus
 * l'article qu'il remplace (`replaced`, la première paire quand il en porte
 * plusieurs), ses paires remplacé → remplaçant dans l'ordre de la saisie
 * (`pairs`, absent des faits écrits avant elles), la correction du bon d'origine
 * écrite dans la même unité (`correctionId`) et la remise qui ramène le
 * complément au prix de l'article remplacé (`ceilingCents`, HT, 0 sans elle) ;
 * son motif est dans la liste du remplacement. `pricing` : le prix choisi
 * (`as_ordered`, `replacement`), ou `legacy_ceiling` pour un remplacement
 * proposé avant le choix ; absent des faits écrits avant lui.
 */
export const ORDER_SUPPLEMENT_FACTS = {
  "order.supplement_recorded": fact(
    payload({
      subjectLabel: subjectLabel(),
      origin: named("order"),
      proposalId: z.string().min(1),
      kind: z.enum(["supplement", "substitution", "gesture"]),
      receivedOn: day(),
      pricedAsOf: instant(),
      lines: z.array(z.strictObject({ sku: z.string().min(1), quantity: count() })),
      totalHtCents: cents(),
      totalCents: cents(),
      reasonCode: z.enum([
        ...DELIVERED_SUPPLEMENT_REASON_CODES,
        ...SUBSTITUTION_REASON_CODES,
        // « Revoir le bon remis » écrit son motif commun, l’un des siens.
        ...DELIVERED_REVIEW_REASON_CODES,
      ]),
      reason: z.string().min(1),
      replaced: substitutedArticle().optional(),
      pairs: z
        .array(
          z.strictObject({ replaced: substitutedArticle(), replacement: substitutedArticle() }),
        )
        .min(1)
        .optional(),
      correctionId: z.string().min(1).optional(),
      ceilingCents: cents().optional(),
      pricing: z.enum(SUBSTITUTION_READ_PRICINGS).optional(),
    }),
  ),
};

/** Un geste du bon, tel que le fait le garde ; `reasonNote` : le texte du motif, s'il y en a un. */
function noteGesture() {
  return z.strictObject({
    sku: z.string().min(1),
    quantity: count(),
    mode: z.enum(ONE_OFF_GESTURE_MODES),
    value: z.number().int().min(0).optional(),
    chainUnitMillicents: millicents(),
    unitPriceMillicents: millicents(),
    reasonCode: z.enum(GESTURE_REASON_CODES),
    reasonNote: z.string().min(1).optional(),
  });
}

/**
 * **Les gestes commerciaux d'un bon remis.** `order.gestures_changed` : l'état
 * des gestes du bon a changé — posés, modifiés ou retirés. Le sujet est la
 * commande ; `before` et `after` disent l'état en entier, vides compris.
 *
 * `order.gesture_moved_to_note` : un complément « geste commercial » est ramené
 * sur le bon de son origine, et annulé en doublon d'elle. Le sujet est le
 * COMPLÉMENT ; `origin` : la commande dont le bon porte désormais le geste ;
 * `totalHtCents` et `totalCents` : ce que le complément facturait. Aucun
 * `order.cancelled` ne l'accompagne : le client n'est pas prévenu, la
 * marchandise n'a pas bougé.
 *
 * `order.gesture_recorded` n'est plus émis : il dit un geste porté par un
 * complément. N articles d'une ligne partie, offerts ou réduits. Le sujet est la
 * commande d'ORIGINE ; `supplement` : le complément « geste » qui porte les
 * articles ; `lines` : par article, la quantité, la forme du geste (`value` :
 * points de base d'un `percent`, millicentimes d'un `unit_price`, absent d'un
 * `offered`), le prix de la commande avant le geste et après, et le motif
 * interne ; `totalHtCents` et `totalCents` : le complément, zéro pour des
 * articles offerts. 🔴 Type irréversible.
 */
export const ORDER_GESTURE_FACTS = {
  "order.gestures_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      proposalId: z.string().min(1),
      before: z.array(noteGesture()),
      after: z.array(noteGesture()),
    }),
  ),
  "order.gesture_moved_to_note": fact(
    payload({
      subjectLabel: subjectLabel(),
      origin: named("order"),
      proposalId: z.string().min(1),
      totalHtCents: cents(),
      totalCents: cents(),
    }),
  ),
  "order.gesture_recorded": fact(
    payload({
      subjectLabel: subjectLabel(),
      supplement: named("order"),
      proposalId: z.string().min(1),
      lines: z
        .array(
          z.strictObject({
            sku: z.string().min(1),
            quantity: count(),
            mode: z.enum(ONE_OFF_GESTURE_MODES),
            value: z.number().int().min(0).optional(),
            chainUnitMillicents: millicents(),
            unitPriceMillicents: millicents(),
            reasonCode: z.enum(GESTURE_REASON_CODES),
          }),
        )
        .min(1),
      totalHtCents: cents(),
      totalCents: cents(),
    }),
  ),
};
