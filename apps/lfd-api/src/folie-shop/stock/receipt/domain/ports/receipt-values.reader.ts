/** Ce qu'une ligne reçue a valu, tel qu'écrit à la validation. */
export interface ReceiptLineValue {
  readonly lineId: string;
  readonly unitPriceMinor: number;
  readonly goodsMillicents: bigint;
  readonly landedMillicents: bigint;
}

/** Des pièces hors commande, entrées au coût moyen : un écart nommé (§ 9.3). */
export interface OffOrderValue {
  readonly sku: string;
  readonly pieces: number;
  readonly valueMillicents: bigint;
}

export interface ReceiptValues {
  readonly lines: readonly ReceiptLineValue[];
  readonly offOrder: readonly OffOrderValue[];
  readonly unallocatedMillicents: bigint;
}

/**
 * Le port de lecture de la **valeur** d'une réception, sous
 * `folie_shop_stock_value` : à part de celle qui compte les pièces (ISP).
 */
export abstract class ReceiptValuesReader {
  /** `null` tant que la réception n'est pas validée. */
  abstract valuesOf(receiptId: string): Promise<ReceiptValues | null>;
}
