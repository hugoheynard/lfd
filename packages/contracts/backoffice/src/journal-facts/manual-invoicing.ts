import { z } from "zod";

import {
  MANUAL_NOTICE_SENDING_VALUES,
  MANUAL_PAYMENT_CHOICE_VALUES,
} from "../manual-invoicing-references.js";
import {
  day,
  days,
  fact,
  millicents,
  named,
  payload,
  percent,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/** Ce qu'un article porte, tel que le journal le garde au moment du geste. */
const articleValues = () => ({
  subjectLabel: subjectLabel(),
  label: z.string().min(1),
  unitCode: z.enum(["H87", "KGM"]),
  defaultUnitPriceMillicents: millicents(),
  vatRatePercent: percent(),
  activity: named("accounting_activity"),
});

/**
 * **Le référentiel de la facture libre** (`plan-facture-libre.md`, § 2.6 ter,
 * § 2.8) : les activités et leurs comptes datés, les articles, les réglages
 * d'une société. Chaque fait nomme son sujet au moment du geste.
 */
export const MANUAL_INVOICING_FACTS = {
  /** Une ACTIVITÉ est ouverte (Finance) ; sujet : l'activité, nommée. */
  "accounting_activity.opened": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * Une version du COMPTE DE PRODUIT d'un taux est ajoutée à une activité ;
   * sujet : l'activité. `effectiveFrom` : le jour d'entrée en vigueur,
   * jamais antérieur au geste.
   */
  "accounting_activity.account_added": fact(
    payload({
      subjectLabel: subjectLabel(),
      ratePercent: percent(),
      account: z.string().min(1),
      effectiveFrom: day(),
    }),
  ),
  /** Un ARTICLE de la facture libre est créé ; sujet : l'article, nommé par son code. */
  "manual_invoice_article.created": fact(payload(articleValues())),
  /** Un article est modifié : ses valeurs après le geste ; son code ne change pas. */
  "manual_invoice_article.revised": fact(payload(articleValues())),
  /** Un article est archivé : il n'est plus proposé à la saisie. */
  "manual_invoice_article.archived": fact(payload({ subjectLabel: subjectLabel() })),
  /** Un article archivé est restauré : il est de nouveau proposé. */
  "manual_invoice_article.restored": fact(payload({ subjectLabel: subjectLabel() })),
  /**
   * Les RÉGLAGES DE LA FACTURE LIBRE d'une société sont changés ; sujet : la
   * société émettrice. Les valeurs après le geste.
   */
  "legal_entity.manual_invoice_settings_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      paymentDueDays: days(),
      defaultPaymentChoice: z.enum(MANUAL_PAYMENT_CHOICE_VALUES),
      quoteValidityDays: days(),
      sundryCustomersLedgerCode: z.string().min(1).nullable(),
      /** Absent des faits écrits avant le réglage de l'envoi. */
      noticeSending: z.enum(MANUAL_NOTICE_SENDING_VALUES).optional(),
      /** Absent des faits écrits avant ce réglage. */
      directDebitOpen: z.boolean().optional(),
    }),
  ),
} as const satisfies JournalFactFamily;
