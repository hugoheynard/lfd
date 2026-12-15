import { z } from "zod";

import { count, day, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Le stock de la Folie Shop** — les réceptions, les transferts,
 * l'allocation et le rangement (`documentation/folie-shop/plan-stock.md`,
 * § 5.1, § 5.2, § 5.6, § 5.7, § 11). Écrits par les
 * handlers de `folie-shop/stock/`, par `journal.append`, dans la transaction
 * du geste. Une réception s'y cite par le numéro de
 * son conteneur, un transfert par le sien (`TR-2026-0001`), une allocation et
 * un rangement par leur emplacement.
 *
 * Les lectures de codes n'y sont pas : chacune est écrite avec la réception,
 * et les mouvements ont leur registre.
 *
 * 🔴 Aucun montant ni taux : le coût est sous `folie_shop_stock_value` (§ 2).
 */

/** Un geste sur un SKU d'une réception ou d'un transfert. */
const onSku = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(payload({ subjectLabel: subjectLabel(), sku: z.string().min(1), ...extra }));

const named = () => fact(payload({ subjectLabel: subjectLabel() }));

/**
 * Une allocation ou son inverse. `movementSourceId` : la source de ses
 * mouvements au registre ; les pièces ne changent pas d'adresse.
 */
const allocation = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      warehouseId: z.string().min(1),
      movementSourceId: z.string().min(1),
      lines: z.array(
        payload({ binId: z.string().min(1), sku: z.string().min(1), quantity: count() }),
      ),
    }),
  );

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
  "folie_shop_stock.allocated": allocation(),
  "folie_shop_stock.deallocated": allocation(),
  "folie_shop_stock.bins_moved": fact(
    payload({
      subjectLabel: subjectLabel(),
      movementSourceId: z.string().min(1),
      lines: z.array(
        payload({
          sku: z.string().min(1),
          fromBinId: z.string().min(1),
          toBinId: z.string().min(1),
          quantity: count(),
        }),
      ),
    }),
  ),
  "folie_shop_transfer.drafted": fact(
    payload({
      subjectLabel: subjectLabel(),
      originLocationId: z.string().min(1),
      origin: z.string().min(1),
      destinationLocationId: z.string().min(1),
      destination: z.string().min(1),
      expectedArrivalOn: day().nullable(),
      lines: z.array(payload({ sku: z.string().min(1), quantity: count() })),
    }),
  ),
  "folie_shop_transfer.line_set": onSku({ quantity: count() }),
  "folie_shop_transfer.line_removed": onSku(),
  "folie_shop_transfer.eta_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: day().nullable(), to: day() }),
  ),
  /** Les pièces sont réservées à l'origine. */
  "folie_shop_transfer.prepared": fact(payload({ subjectLabel: subjectLabel(), pieces: count() })),
  /** Remis en brouillon : les réservations sont relâchées. */
  "folie_shop_transfer.reopened": named(),
  "folie_shop_transfer.cancelled": named(),
  /** Le prélèvement saisi à la main ; `pieces` : tout ce qui est pris après le geste. */
  "folie_shop_transfer.picks_set": fact(payload({ subjectLabel: subjectLabel(), pieces: count() })),
  /** Le compté d'arrivée posé à la main, pas l'écart. */
  "folie_shop_transfer.count_corrected": onSku({ countedPieces: count() }),
  "folie_shop_transfer.scan_dismissed": fact(
    payload({
      subjectLabel: subjectLabel(),
      scanId: z.string().min(1),
      scannedCode: z.string().min(1),
    }),
  ),
  "folie_shop_transfer.shipped": fact(payload({ subjectLabel: subjectLabel(), pieces: count() })),
  /** `lostPieces` : expédiées et jamais arrivées, sorties comme perte. */
  "folie_shop_transfer.received": fact(
    payload({ subjectLabel: subjectLabel(), receivedPieces: count(), lostPieces: count() }),
  ),
} as const satisfies JournalFactFamily;
