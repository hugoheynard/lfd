import type { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { VirtualKitNotStockedError, type StockedGesture } from "../domain/errors/kit-errors.js";

/**
 * Refuse un geste sur des pièces qui viserait un kit virtuel (`plan-stock.md`,
 * § 7.5). Appelée là où un SKU entre, pour le dire tôt et dans les mots du
 * geste ; `PostStockMovementsHandler` le refuse en dernier, sous verrou.
 *
 * @throws {VirtualKitNotStockedError}
 */
export async function refuseVirtualKits(
  kits: VirtualKitsReader,
  skus: readonly string[],
  gesture: StockedGesture,
): Promise<void> {
  if (skus.length === 0) {
    return;
  }
  const found = await kits.among(skus);
  if (found.size > 0) {
    throw new VirtualKitNotStockedError([...found.keys()], gesture);
  }
}

/**
 * Les SKU lus au scan, sans ceux des kits virtuels : leur code est mis de côté
 * comme un code inconnu. Refuser tout le lot bloquerait la file d'un poste sans
 * réseau ; compter la pièce ferait échouer la validation à la fin.
 */
export async function stockedSkus(
  kits: VirtualKitsReader,
  skusByCode: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, string>> {
  const virtual = await kits.among([...new Set(skusByCode.values())]);
  return virtual.size === 0
    ? skusByCode
    : new Map([...skusByCode].filter(([, sku]) => !virtual.has(sku)));
}
