import { z } from "zod";

import { cents, day, fact, named, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Le devis libre** (`plan-facture-libre.md`, § 2.6, § 2.12 decies) : sa
 * création, ses modifications de brouillon, son envoi, son refus, sa
 * facturation et l'envoi de son e-mail. Sujet : le devis, nommé par son
 * numéro (`DV-…`). Les montants sont ceux que le devis fige.
 */
export const MANUAL_QUOTE_FACTS = {
  /**
   * Un DEVIS LIBRE est créé en brouillon ; `duplicatedFrom` : le devis
   * dupliqué, `null` pour une saisie neuve.
   */
  "manual_quote.created": fact(
    payload({
      subjectLabel: subjectLabel(),
      legalEntity: named("legal_entity"),
      buyerName: z.string().min(1),
      totalCents: cents(),
      validUntil: day(),
      duplicatedFrom: named("manual_quote").nullable(),
    }),
  ),
  /** Un brouillon de devis est modifié : ses valeurs après le geste. */
  "manual_quote.revised": fact(
    payload({
      subjectLabel: subjectLabel(),
      buyerName: z.string().min(1),
      totalCents: cents(),
      validUntil: day(),
    }),
  ),
  /**
   * Un devis est ENVOYÉ : il ne se modifie plus. `noticeSending` : l'e-mail
   * part tout de suite (`automatic`) ou attend « Envoyer le devis » (`manual`).
   */
  "manual_quote.sent": fact(
    payload({
      subjectLabel: subjectLabel(),
      buyerName: z.string().min(1),
      totalCents: cents(),
      validUntil: day(),
      noticeSending: z.enum(["automatic", "manual"]),
    }),
  ),
  /** « Envoyer le devis » : l'e-mail d'un devis envoyé en envoi manuel est demandé. */
  "manual_quote.notice_requested": fact(payload({ subjectLabel: subjectLabel() })),
  /** Le client a REFUSÉ le devis ; `reason` : le motif saisi. */
  "manual_quote.declined": fact(
    payload({
      subjectLabel: subjectLabel(),
      buyerName: z.string().min(1),
      reason: z.string().min(1),
    }),
  ),
  /** L'exemplaire SIGNÉ par le client est joint au devis, ou remplacé par un autre. */
  "manual_quote.signed_received": fact(
    payload({
      subjectLabel: subjectLabel(),
      buyerName: z.string().min(1),
      fileName: z.string().min(1),
    }),
  ),
  /** Le devis est FACTURÉ : `invoice`, la facture libre émise, aux montants du devis. */
  "manual_quote.invoiced": fact(
    payload({
      subjectLabel: subjectLabel(),
      invoice: named("invoice"),
      totalCents: cents(),
    }),
  ),
} as const satisfies JournalFactFamily;
