/** L'acheteur, tel qu'il décide d'un prix : un client, ou un ponctuel sans tarif à lui. */
export type PricedManualBuyer =
  | { readonly kind: "company"; readonly companyId: string }
  | { readonly kind: "business" }
  | { readonly kind: "person" };

/** Un article d'un catalogue, tel qu'une ligne libre le reprend. */
export interface BillableArticle {
  readonly source: "folie_coffee";
  /** La référence imprimée (BT-155). */
  readonly reference: string;
  readonly label: string;
  readonly unitCode: "H87" | "KGM";
  readonly vatRatePercent: number;
}

/** Une ligne à tarifer ; la quantité en millièmes d'unité. */
export interface BillableLine {
  readonly reference: string;
  readonly quantityThousandths: number;
}

/** Le prix d'un article pour l'acheteur, ou pourquoi il n'y en a pas. */
export type BillableArticlePrice =
  | (BillableArticle & {
      readonly status: "priced";
      /** HT, en millicentimes par unité. */
      readonly unitPriceMillicents: number;
      /** Le tarif du catalogue, avant tarifs, paliers et promotions. */
      readonly listPriceMillicents: number;
    })
  | { readonly status: "unpriced"; readonly reference: string; readonly reason: string };

/**
 * **Les articles des catalogues qu'une facture libre peut reprendre**
 * (`plan-articles-de-la-facture-libre.md`, § 2.1), au prix de l'acheteur. Ils
 * se lisent chez leur propriétaire et ne se recopient pas : une copie serait
 * un second prix à tenir à jour.
 */
export abstract class BillableArticles {
  /**
   * @throws {ManualInvoiceCompanyNotFoundError} @throws {ClosedBuyerNotPriceableError}
   */
  abstract search(
    buyer: PricedManualBuyer,
    text: string,
    limit: number,
  ): Promise<readonly BillableArticle[]>;

  /**
   * Un prix par article, dans l'ordre de sa première ligne ; les quantités
   * d'un même article s'additionnent, pour ouvrir son palier de volume.
   *
   * @throws {ManualInvoiceCompanyNotFoundError} @throws {ClosedBuyerNotPriceableError}
   */
  abstract priced(
    buyer: PricedManualBuyer,
    lines: readonly BillableLine[],
  ): Promise<readonly BillableArticlePrice[]>;
}
