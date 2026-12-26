import type { SeparateOrderView } from "./invoice-separation.js";
import type { ClosureBalanceView } from "./closure-balance.js";
import type { PointageOrderBlockerCode } from "./accounting-pointage.js";
import type { InvoiceIssuanceBlockerView } from "./invoice-dossier.js";
import type { InvoiceNoticeHoldView } from "./monthly-invoices.js";

/**
 * **Les factures d'une clôture, une ligne par facture** — la table de l'onglet
 * « Factures » de la procédure de prélèvement (plan
 * `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * § 13). Types seulement. Montants en centimes.
 *
 * Une facture émise dit ses montants figés ; une facture à venir dit ceux que
 * le calcul de l'émission donne à la lecture — indicatifs jusqu'à l'émission.
 */

/**
 * - `issued` — émise ;
 * - `to_issue` — partira à l'émission de la clôture ;
 * - `retained` — un manque la retient (`orderBlockers`, `payerBlockers`, `retainedMessage`) ;
 * - `period_quote` — partira en devis de période (payeur public) ;
 * - `quote_shelved` — rangée dans un devis de période, en attente de l'engagement.
 */
export type ClosureInvoiceStatusView =
  "issued" | "to_issue" | "retained" | "period_quote" | "quote_shelved";

/**
 * Ce que dit le jour de la ligne :
 * - `issued` — le jour d'émission réel ;
 * - `planned` — la veille de la clôture, jour prévu de l'émission ;
 * - `before` — à émettre avant ce jour (une facture retenue) ;
 * - `shelved` — le jour où le devis a été rangé.
 */
export type ClosureInvoiceDayKindView = "issued" | "planned" | "before" | "shelved";

/**
 * Comment une facture se règle : prélèvement, virement, carte (code 48), ou
 * rien à payer (un total nul). Figé sur une facture émise ; celui de la
 * période du payeur pour une facture à venir. `card` n'est servi que sur une
 * facture émise ; un front le lit avant que l'API ne l'envoie (étendre, puis
 * servir).
 */
export interface ClosureInvoicePaymentView {
  readonly means: "sepa_debit" | "bank_transfer" | "card" | "nothing_due";
  /** La RUM ; `null` sous `sepa_debit` : mandat manquant, elle ne sera pas prélevée. */
  readonly mandateReference: string | null;
}

export interface ClosureInvoiceRowView {
  /** Unique dans la table. */
  readonly key: string;
  readonly payerCompanyId: string;
  /** L'enseigne d'aujourd'hui ; `""` sans enseigne. */
  readonly tradeName: string;
  /** La raison sociale d'aujourd'hui ; celle figée sur la pièce si la société n'est plus lue. */
  readonly legalName: string;
  /** `AAAA-MM-JJ` ; `null` : inconnu (une facture retenue sans clôture suivante connue). */
  readonly day: string | null;
  readonly dayKind: ClosureInvoiceDayKindView;
  readonly orderCount: number;
  /**
   * Les bons d'une facture à venir, ceux que `orderCount` compte : l'écran les
   * range sous elle. Vide pour une facture émise (la commande porte son
   * numéro) et pour un devis rangé. Absent d'une réponse d'avant ce champ.
   */
  readonly orderIds?: readonly string[];
  /** `null` : la pièce ne le porte pas (devis rangé, TTC seul). */
  readonly htCents: number | null;
  readonly vatCents: number | null;
  readonly ttcCents: number;
  readonly status: ClosureInvoiceStatusView;
  /** `null` : inconnu (un devis rangé, une pièce illisible). Absent d'une réponse d'avant ce champ. */
  readonly payment?: ClosureInvoicePaymentView | null;
  /** Le numéro d'engagement d'une facture à venir (organisme public) ; `null` sans. Absent d'avant ce champ. */
  readonly commitmentNumber?: string | null;
  /** La commande que cette facture porte à part ; absent : la facture habituelle du client. */
  readonly separateOrder?: SeparateOrderView;
  /** Le numéro de la facture ou du devis ; `null` à venir. */
  readonly number: string | null;
  readonly orderBlockers: readonly PointageOrderBlockerCode[];
  readonly payerBlockers: readonly InvoiceIssuanceBlockerView[];
  /** L'e-mail d'une facture émise retenu (§ 14) ; `null` : parti, jamais retenu, ou à venir. */
  readonly notice: InvoiceNoticeHoldView | null;
  /** Le refus rangé à la dernière émission, en clair ; `null` sans. */
  readonly retainedMessage: string | null;
}

export interface ClosureInvoicesTableView {
  /** Émises d'abord, puis à venir ; dans chaque part, par client. */
  readonly rows: readonly ClosureInvoiceRowView[];
  /** Ce qui rentre, et pourquoi pas le reste. Absent d'une réponse d'avant ce champ. */
  readonly balance?: ClosureBalanceView;
}
