import type { StandaloneInvoiceRequest } from "../../../../../invoicing/channels/requests/index.js";
import type { ManualAmount } from "../value-objects/manual-amount.js";

/**
 * **Ce que la comptabilité saisit pour une facture libre**
 * (`plan-facture-libre.md`, § 2.9). Des biens seulement (§ 2.8) : aucune
 * nature de ligne, les mentions restent celles des factures de bons.
 */

/** Une ligne saisie. */
export interface ManualLineInput {
  readonly label: string;
  /** BT-155 — le code article ; absent, la ligne n'en cite pas. */
  readonly itemReference?: string;
  /**
   * L'unité (BT-130) : la pièce par défaut (`H87`, § 2.12 bis), le
   * kilogramme (`KGM`) pour une quantité fractionnaire — une pièce se compte
   * en entiers, et le bloc le refuse.
   */
  readonly unitCode?: ManualDocumentLine["unitCode"];
  /** En millièmes entiers d'unité — 1 pièce = 1000, 1 kg = 1000. */
  readonly quantityThousandths: number;
  /** Le prix unitaire HT avant remise de ligne, en millicentimes. */
  readonly unitPriceMillicents: number;
  readonly vatRate: number;
  /** Le rabais unitaire (BT-147) : un pourcentage, ou des millicentimes par unité. */
  readonly discount?: ManualAmount;
}

/** Une ligne hors groupe. */
export interface ManualLineEntry {
  readonly kind: "line";
  readonly line: ManualLineInput;
}

/** Un groupe titré et ses lignes ; sa remise est en pourcentage ou en centimes. */
export interface ManualGroupEntry {
  readonly kind: "group";
  readonly heading: string;
  readonly lines: readonly ManualLineInput[];
  readonly discount?: ManualAmount;
}

/** Un frais libre (BG-21) : à un taux choisi, ou au prorata des bases quand `vatRate` manque. */
export interface ManualFeeInput {
  readonly label: string;
  readonly amountCents: number;
  readonly vatRate?: number;
}

/** La saisie entière, dans l'ordre d'impression. */
export interface ManualInvoiceInput {
  readonly entries: readonly (ManualLineEntry | ManualGroupEntry)[];
  /** La remise sur la facture : un pourcentage, ou des centimes. */
  readonly documentDiscount?: ManualAmount;
  /** La livraison HT en centimes, toujours au prorata des bases. */
  readonly deliveryCents?: number;
  readonly fees?: readonly ManualFeeInput[];
}

/**
 * **Ce que le calcul rend** : la part de `StandaloneInvoiceRequest` qui
 * vient des montants — les lignes du corps v3, les motifs des remises et
 * frais de document, et la ventilation par taux, totaux compris.
 */
export type ManualInvoiceBody = Pick<
  StandaloneInvoiceRequest,
  "lines" | "allowanceChargeReasons" | "vat"
>;

/** Une ligne du corps v3, telle que la demande la porte. */
export type ManualDocumentLine = ManualInvoiceBody["lines"][number];
