/**
 * La scène des e2e des factures fournisseur de la Folie Shop : un fournisseur,
 * des articles, des commandes passées et des conteneurs reçus à un taux, tout
 * par les vraies routes.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { stockScene } from "./folie-shop-stock-scene.js";

export const PURCHASING = "/folie-shop/admin/purchasing";
const RECEIPTS = "/folie-shop/admin/stock/receipts";
const RATES = "/folie-shop/admin/stock-value/receipts";
const TODAY = instantToLocal(new Date()).day;

/** Un article d'une commande passée. */
export interface OrderedItem {
  readonly sku: string;
  readonly orderId: string;
  readonly itemId: string;
}

export function purchasingScene(ctx: () => E2eContext) {
  const { admin, created } = stockScene(ctx);
  const { category, onlineMug } = shelfScene(ctx);

  const supplier = (name = "Atelier Ningbo", currencyCode = "USD") =>
    created(`${PURCHASING}/suppliers`, {
      name,
      countryCode: "CN",
      contact: null,
      currencyCode,
      manufacturingLeadDays: 30,
      transitLeadDays: 40,
    });

  /** Des SKU du catalogue, dans l'ordre des codes. */
  async function skus(count: number): Promise<readonly string[]> {
    const categoryId = await category("mugs");
    const made: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const mug = await onlineMug(categoryId, `mug-${String(index)}`, 1000);
      made.push(mug.variants[0]?.sku ?? "");
    }
    return made.sort();
  }

  async function placedOrder(
    supplierId: string,
    warehouseId: string,
    line: { readonly sku: string; readonly pieces: number; readonly unitPriceMinor: number },
  ): Promise<OrderedItem> {
    const orderId = await created(`${PURCHASING}/orders`, {
      supplierId,
      destinationLocationId: warehouseId,
      estimatedArrivalOn: addDays(TODAY, 30),
      supplierReference: null,
    });
    const path = `${PURCHASING}/orders/${orderId}`;
    const lineId = await created(`${path}/lines/pieces`, { sku: line.sku, pieces: line.pieces });
    await admin()
      .put(`${PURCHASING}/order-prices/${orderId}/lines/${lineId}`)
      .send({ unitPriceMinor: line.unitPriceMinor })
      .expect(204);
    await admin().post(`${path}/place`).expect(204);
    const order = jsonBody<{ lines: readonly { items: readonly { id: string }[] }[] }>(
      await admin().get(path).expect(200),
    );
    return { sku: line.sku, orderId, itemId: order.lines[0]?.items[0]?.id ?? "" };
  }

  /** Un conteneur de ces pièces, arrivé, compté juste et validé ; son identifiant. */
  async function received(
    warehouseId: string,
    contents: readonly (readonly [OrderedItem, number])[],
    rates: Readonly<Record<string, string>>,
  ): Promise<string> {
    const shipmentId = await created(`${PURCHASING}/shipments`, {
      reference: "MSKU-1",
      carrier: null,
      destinationLocationId: warehouseId,
      expectedArrivalOn: null,
    });
    const path = `${PURCHASING}/shipments/${shipmentId}`;
    for (const [item, pieces] of contents) {
      await admin().put(`${path}/lines/${item.itemId}`).send({ pieces }).expect(204);
    }
    await admin().post(`${path}/depart`).send({ departedOn: TODAY }).expect(204);
    await admin().post(`${path}/arrive`).send({ arrivedOn: TODAY }).expect(204);
    const receiptId = await created(RECEIPTS, { shipmentId });
    for (const [item, good] of contents) {
      await admin()
        .put(`${RECEIPTS}/${receiptId}/counts/${item.sku}`)
        .send({ good, damaged: 0 })
        .expect(204);
    }
    for (const [currency, perEuro] of Object.entries(rates)) {
      await admin()
        .put(`${RATES}/${receiptId}/rates/${currency}`)
        .send({ perEuro, ratedOn: TODAY, source: "BNP, solde" })
        .expect(204);
    }
    await admin().post(`${RECEIPTS}/${receiptId}/validate`).expect(204);
    return shipmentId;
  }

  return { supplier, skus, placedOrder, received };
}
