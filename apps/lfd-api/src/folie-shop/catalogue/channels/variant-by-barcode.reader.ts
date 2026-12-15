/**
 * **Quelle déclinaison ce code désigne-t-il ?** (`plan-stock.md`, § 6, § 12)
 * Par lot de codes lus à la douchette, en une requête : un SKU se lit tel
 * quel (l'étiquette interne), un GTIN par sa clé à 14 chiffres — l'UPC-A et
 * l'EAN-13 de la même déclinaison rendent donc le même SKU. Les déclinaisons
 * arrêtées comprises : il en arrive encore.
 */
export abstract class VariantByBarcodeReader {
  /** Le SKU de chaque code ; un code inconnu, ou à la clé de contrôle fausse, n'a pas d'entrée. */
  abstract skusByCode(codes: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
