import { z } from "zod";

import { count, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Le stock de la Folie Shop** — les réceptions
 * (`documentation/folie-shop/plan-stock.md`, § 5.6, § 11). Écrits par les
 * handlers de `folie-shop/stock/`, par `journal.append`, dans la transaction
 * du geste. Une réception s'y cite par le numéro de son conteneur.
 *
 * Les lectures de codes n'y sont pas : chacune est écrite avec la réception,
 * et les mouvements ont leur registre.
 *
 * 🔴 Aucun montant ni taux : le coût est sous `folie_shop_stock_value` (§ 2).
 */

/** Un geste sur un SKU de la réception. */
const onSku = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(payload({ subjectLabel: subjectLabel(), sku: z.string().min(1), ...extra }));

export const FOLIE_SHOP_STOCK_FACTS = {
  /** `shipmentId` : le conteneur des achats ; `warehouseId` : l'entrepôt où il est arrivé. */
  "folie_shop_stock_receipt.opened": fact(
    payload({
      subjectLabel: subjectLabel(),
      shipmentId: z.string().min(1),
      warehouseId: z.string().min(1),
    }),
  ),
  "folie_shop_stock_receipt.bin_changed": fact(
    payload({ subjectLabel: subjectLabel(), binId: z.string().min(1) }),
  ),
  /** Le compté posé à la main, pas l'écart. */
  "folie_shop_stock_receipt.count_corrected": onSku({
    goodPieces: count(),
    damagedPieces: count(),
  }),
  /** Un code que rien n'a reconnu, traité à la main. */
  "folie_shop_stock_receipt.scan_dismissed": fact(
    payload({
      subjectLabel: subjectLabel(),
      scanId: z.string().min(1),
      scannedCode: z.string().min(1),
    }),
  ),
  /** Une pièce non annoncée, rattachée à une commande fournisseur. */
  "folie_shop_stock_receipt.item_attached": onSku({
    orderItemId: z.string().min(1),
    orderReference: z.string().min(1),
  }),
  "folie_shop_stock_receipt.item_off_order": onSku(),
  /** La devise seulement : le taux est sous le droit de la valeur. */
  "folie_shop_stock_receipt.rate_set": fact(
    payload({ subjectLabel: subjectLabel(), currencyCode: z.string().min(1) }),
  ),
  /** La réception est validée : les pièces sont au stock. */
  "folie_shop_stock.received": fact(
    payload({
      subjectLabel: subjectLabel(),
      warehouseId: z.string().min(1),
      goodPieces: count(),
      damagedPieces: count(),
      offOrderPieces: count(),
    }),
  ),
} as const satisfies JournalFactFamily;
