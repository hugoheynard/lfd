import { z } from "zod";

import { count, day, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Le stock de la Folie Shop** — les emplacements, les réceptions, les transferts,
 * l'allocation, le rangement, les inventaires, les pertes et les ventes de
 * boutique (`documentation/folie-shop/plan-stock.md`, § 5, § 8, § 11). Écrits
 * par les handlers de `folie-shop/stock/`, par `journal.append`, dans la
 * transaction du geste. Une réception s'y cite par le numéro de son
 * conteneur ; un transfert, un inventaire et une perte par le leur
 * (`TR-2026-0001`, `INV-2026-0001`, `PER-2026-0001`), comme un assemblage
 * (`KIT-2026-0001`) ; une allocation, un rangement et des ventes par leur
 * emplacement ; un écart par son SKU, une recette par celui de son kit.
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

/** Un geste sur une ligne d'inventaire : un SKU à une adresse. */
const onCountLine = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  onSku({ binId: z.string().min(1), ...extra });

/** Les promesses qu'un constat a relâchées : des détenteurs opaques, et leur nom. */
const released = () =>
  z.array(
    payload({
      holderType: z.string().min(1),
      holderId: z.string().min(1),
      holderName: z.string().min(1),
    }),
  );

/** Un inventaire écrit au stock : des pièces, jamais ce qu'elles valent. */
const settledCount = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      gapLines: count(),
      addedPieces: count(),
      removedPieces: count(),
      released: released(),
    }),
  );

/** Un écart de vente ; `pieces` : son total après le geste. */
const discrepancy = (extra: Readonly<Record<string, z.ZodType>>) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      pieces: count(),
      ...extra,
    }),
  );

/** Des pièces par SKU : la recette d'un kit, ou ce qu'un assemblage a bougé. */
const components = () => z.array(payload({ sku: z.string().min(1), quantity: count() }));

/** Un assemblage ou son inverse. `kits` : combien ; `components` : leurs pièces, en tout. */
const kitOrder = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      binId: z.string().min(1),
      kitSku: z.string().min(1),
      kits: count(),
      components: components(),
    }),
  );

/** Une vente saisie : ce que la caisse dit, et ce que le stock n'avait pas. */
const soldPieces = () => ({ sku: z.string().min(1), quantity: count(), missingPieces: count() });

/** Des pièces promises à une ligne de commande, par sa référence opaque. */
const orderLinePieces = () =>
  z.array(payload({ orderLineRef: z.string().min(1), quantity: count() }));

/** Un contingent de précommande ; `from` et `to` : son plafond, en pièces. */
const preorderCap = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      from: count(),
      to: count(),
    }),
  );

/** Une ligne de commande qui a perdu sa source. */
const displacedOrderLine = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      originLocationId: z.string().min(1),
      lines: components(),
      ...extra,
    }),
  );

export const FOLIE_SHOP_STOCK_FACTS = {
  /** `subjectLabel` : le nom après le geste. */
  "folie_shop_stock_location.renamed": fact(
    payload({ subjectLabel: subjectLabel(), from: z.string().min(1), to: z.string().min(1) }),
  ),
  /** Un emplacement archivé, remis en service. */
  "folie_shop_stock_location.reopened": named(),
  /** Une adresse archivée, remise en service ; `bin` : son code. */
  "folie_shop_stock_location.bin_reopened": fact(
    payload({ subjectLabel: subjectLabel(), bin: z.string().min(1) }),
  ),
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
  /** Les seuils de réassort d'un point de vente, ceux que le geste a changés. */
  "folie_shop_stock.replenishment_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      lines: z.array(
        payload({ sku: z.string().min(1), minimumPieces: count(), targetPieces: count() }),
      ),
    }),
  ),
  "folie_shop_stock.replenishment_withdrawn": fact(
    payload({ subjectLabel: subjectLabel(), skus: z.array(z.string().min(1)) }),
  ),
  /** Une étagère trouvée vide : l'article est à recompter. */
  "folie_shop_stock.doubt_raised": onSku({ binId: z.string().min(1) }),
  /** Levé par l'inventaire qui a cherché l'article partout. */
  "folie_shop_stock.doubt_settled": onSku({
    countId: z.string().min(1),
    countReference: z.string().min(1),
  }),
  /** Tous les combien de mois se compte un article de chaque classe. */
  "folie_shop_stock.count_cadence_set": fact(
    payload({ subjectLabel: subjectLabel(), aMonths: count(), bMonths: count(), cMonths: count() }),
  ),
  /** Le seuil d'approbation a changé ; à combien est sous le droit de la valeur. */
  "folie_shop_stock.approval_threshold_set": named(),
  /** `scope` : tout, des articles ou des adresses ; `lineCount` : les lignes à compter. */
  "folie_shop_stock_count.opened": fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      scope: z.enum(["all", "items", "bins"]),
      lineCount: count(),
    }),
  ),
  /** Le compté posé à la main, pas l'écart. */
  "folie_shop_stock_count.line_counted": onCountLine({ countedPieces: count() }),
  "folie_shop_stock_count.line_restarted": onCountLine(),
  "folie_shop_stock_count.scan_dismissed": fact(
    payload({
      subjectLabel: subjectLabel(),
      scanId: z.string().min(1),
      scannedCode: z.string().min(1),
    }),
  ),
  /** Terminé, et à faire approuver. */
  "folie_shop_stock_count.submitted": fact(
    payload({ subjectLabel: subjectLabel(), gapLines: count() }),
  ),
  /** Terminé sous le seuil : écrit aussitôt. */
  "folie_shop_stock_count.validated": settledCount(),
  /** Approuvé par une autre personne, et écrit. */
  "folie_shop_stock_count.approved": settledCount(),
  "folie_shop_stock_count.sent_back": fact(
    payload({ subjectLabel: subjectLabel(), reason: z.string().min(1) }),
  ),
  "folie_shop_stock_count.cancelled": named(),
  /** `awaitingApproval` faux : les pièces sont déjà sorties. */
  "folie_shop_write_off.declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      reason: z.enum(["damaged", "stolen", "lost", "sample", "other"]),
      note: z.string().nullable(),
      awaitingApproval: z.boolean(),
      lines: z.array(
        payload({ binId: z.string().min(1), sku: z.string().min(1), quantity: count() }),
      ),
    }),
  ),
  "folie_shop_write_off.approved": fact(payload({ subjectLabel: subjectLabel(), pieces: count() })),
  "folie_shop_write_off.rejected": fact(
    payload({ subjectLabel: subjectLabel(), reason: z.string().min(1) }),
  ),
  /** `missingPieces` : vendues alors que le système les croyait absentes. */
  "folie_shop_shop_sales.recorded": fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      soldOn: day(),
      supplement: z.boolean(),
      lines: z.array(
        payload({
          ...soldPieces(),
          /** Ce qu'un kit virtuel vendu a sorti ; absent pour un article ordinaire. */
          components: z.array(payload(soldPieces())).optional(),
        }),
      ),
      released: released(),
    }),
  ),
  /** Par kit : sa recette ne change plus. `mode` : s'il a un stock à lui. */
  "folie_shop_kit_recipe.declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      mode: z.enum(["assembled", "virtual"]),
      components: components(),
    }),
  ),
  "folie_shop_kit_recipe.archived": named(),
  "folie_shop_stock.kit_assembled": kitOrder(),
  "folie_shop_stock.kit_disassembled": kitOrder(),
  /** Par boutique : ce qu'elle ouvre à la vente en ligne ; `safetyStock` : les pièces que le web ne voit jamais. */
  "folie_shop_stock.web_source_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      webPickup: z.boolean(),
      webShipping: z.boolean(),
      webPriority: count(),
      safetyStock: count(),
    }),
  ),
  /** Par article, à un emplacement en ligne. */
  "folie_shop_stock_preorder.opened": preorderCap(),
  "folie_shop_stock_preorder.cap_changed": preorderCap(),
  "folie_shop_stock_preorder.closed": preorderCap(),
  /** Une réception a servi des précommandes ; `waiting` : celles qui attendent encore. */
  "folie_shop_stock_preorder.served": fact(
    payload({
      subjectLabel: subjectLabel(),
      locationId: z.string().min(1),
      location: z.string().min(1),
      receiptId: z.string().min(1),
      preorderCap: count(),
      served: orderLinePieces(),
      waiting: orderLinePieces(),
    }),
  ),
  /** Un retour client contrôlé, cité par son numéro (`RC-2026-0001`) ; la ligne de commande est une référence opaque. */
  "folie_shop_stock.returned": fact(
    payload({
      subjectLabel: subjectLabel(),
      orderLineRef: z.string().min(1),
      warehouseId: z.string().min(1),
      lines: z.array(
        payload({
          sku: z.string().min(1),
          returnVerdict: z.enum(["restocked", "damaged", "lost"]),
          quantity: count(),
        }),
      ),
    }),
  ),
  /** Une ligne de commande en ligne, citée par sa référence, repart d'une autre source. */
  "folie_shop_stock.order_line_rerouted": displacedOrderLine({
    destinationLocationId: z.string().min(1),
    destination: z.string().min(1),
  }),
  /** Aucune source ne peut plus la servir : sa réservation est perdue. */
  "folie_shop_stock.order_line_unserved": displacedOrderLine(),
  "folie_shop_stock_discrepancy.opened": discrepancy({
    shopSalesId: z.string().min(1),
    missingPieces: count(),
  }),
  "folie_shop_stock_discrepancy.increased": discrepancy({
    shopSalesId: z.string().min(1),
    missingPieces: count(),
  }),
  /** Fermé par l'inventaire qui a cherché l'article partout dans la boutique. */
  "folie_shop_stock_discrepancy.closed": discrepancy({
    countId: z.string().min(1),
    countReference: z.string().min(1),
  }),
} as const satisfies JournalFactFamily;
