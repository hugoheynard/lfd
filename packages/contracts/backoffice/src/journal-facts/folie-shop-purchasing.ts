import { z } from "zod";

import { count, day, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Les achats de la Folie Shop** — fournisseurs, cartons fournisseur,
 * commandes fournisseur, conteneurs, factures et retours au fournisseur,
 * saisons et réglages des prévisions
 * (`documentation/folie-shop/plan-stock.md`, § 4.1–4.8, § 10.3 et § 11).
 * Écrits par les handlers de `folie-shop/purchasing/`, par `journal.append`,
 * dans la transaction du geste.
 *
 * Un fournisseur s'y cite par son nom figé à l'écriture, un carton par sa
 * référence chez le fournisseur, une commande par sa référence à nous
 * (`PO-2026-0001`), un conteneur par son numéro, une facture par celui que
 * le fournisseur lui a donné, un retour par le nôtre (`RF-2026-0001`), une
 * saison par son code (`PE27`), un réglage par le nom de sa catégorie.
 *
 * 🔴 Aucun prix : le journal se lit avec le droit de l'application, et le
 * coût est sous `folie_shop_stock_value` (§ 2). Un prix posé se dit sans son
 * montant (`line_priced`), un frais d'approche, un budget et un taux de plan
 * aussi (`cost_added`, `budget_set`, `plan_rate_set`).
 */

/** Un fait qui ne dit que son sujet. */
const named = () => fact(payload({ subjectLabel: subjectLabel() }));

/** Le fournisseur d'un carton ou d'une commande, par identifiant et par nom. */
const ofSupplier = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      supplierId: z.string().min(1),
      supplier: z.string().min(1),
      ...extra,
    }),
  );

/** Un contenu en pièces par SKU : celui d'un carton, ou d'une ligne de commande développée. */
const pieces = () => z.array(z.strictObject({ sku: z.string().min(1), pieces: count() })).min(1);

/** Un geste sur une ligne de commande, citée par son identifiant. */
const onLine = () => fact(payload({ subjectLabel: subjectLabel(), lineId: z.string().min(1) }));

/** Un frais d'approche : sa nature, jamais son montant. */
const landedCost = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      costId: z.string().min(1),
      kind: z.enum(["freight", "customs_duty", "forwarding", "insurance", "other"]),
    }),
  );

/** Un article de commande sur une facture : des pièces, jamais un prix. */
const invoicedItem = (extra: Readonly<Record<string, z.ZodType>> = {}) =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      orderItemId: z.string().min(1),
      order: z.string().min(1),
      sku: z.string().min(1),
      ...extra,
    }),
  );

/** Des pièces qui repartent d'une adresse : jamais leur valeur. */
const returnedItem = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      sku: z.string().min(1),
      pieces: count(),
      reason: z.enum(["defect", "wrong_item", "surplus"]),
      location: z.string().min(1),
      bin: z.string().min(1),
    }),
  );

/** Une saison et ses dates, des jours de Paris. */
const season = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      buyingFrom: day(),
      buyingTo: day(),
      salesFrom: day(),
      salesTo: day(),
    }),
  );

/** Le budget d'une catégorie, jamais son montant. */
const seasonBudget = () =>
  fact(
    payload({
      subjectLabel: subjectLabel(),
      categoryId: z.string().min(1),
      category: z.string().min(1),
    }),
  );

/** Le taux de plan d'une devise, jamais sa valeur. */
const planRate = () =>
  fact(payload({ subjectLabel: subjectLabel(), currencyCode: z.string().min(1) }));

export const FOLIE_SHOP_PURCHASING_FACTS = {
  /** `countryCode` : ISO 3166-1 alpha-2 ; `currencyCode` : ISO 4217. */
  "folie_shop_supplier.declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      countryCode: z.string().min(1),
      currencyCode: z.string().min(1),
    }),
  ),
  "folie_shop_supplier.details_changed": named(),
  "folie_shop_supplier.archived": named(),
  "folie_shop_supplier.restored": named(),
  /** `lines` : le contenu du carton, figé. */
  "folie_shop_supplier_pack.declared": ofSupplier({ lines: pieces() }),
  "folie_shop_supplier_pack.archived": ofSupplier(),
  /** `destinationId` : l'entrepôt du stock ; `estimatedArrivalOn` : le jour de Paris. */
  "folie_shop_purchase_order.drafted": ofSupplier({
    destinationId: z.string().min(1),
    estimatedArrivalOn: day(),
  }),
  /**
   * `packId` et `packCount` : la ligne en cartons, `null` pour une ligne en
   * pièces ; `items` : la ligne développée en pièces par SKU.
   */
  "folie_shop_purchase_order.line_added": fact(
    payload({
      subjectLabel: subjectLabel(),
      lineId: z.string().min(1),
      packId: z.string().min(1).nullable(),
      packCount: count().nullable(),
      items: pieces(),
    }),
  ),
  "folie_shop_purchase_order.line_removed": onLine(),
  /** « Le fournisseur ne livrera que 80 » : `from` et `to`, en pièces de ce SKU. */
  "folie_shop_purchase_order.line_reduced": fact(
    payload({
      subjectLabel: subjectLabel(),
      lineId: z.string().min(1),
      sku: z.string().min(1),
      from: count(),
      to: count(),
    }),
  ),
  /** Le prix posé ne s'écrit pas ici : il est sous le droit de la valeur. */
  "folie_shop_purchase_order.line_priced": onLine(),
  "folie_shop_purchase_order.estimated_arrival_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: day(), to: day() }),
  ),
  /** `from` et `to` : la référence du fournisseur, `null` : aucune. */
  "folie_shop_purchase_order.supplier_reference_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
  /** `from` et `to` : des codes de saison, `null` : aucune. */
  "folie_shop_purchase_order.season_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().nullable(),
      to: z.string().nullable(),
    }),
  ),
  /**
   * Un brouillon peut dépasser le budget de sa saison, ou passer sans qu'on
   * puisse le dire ; `categories` : leurs noms. De combien reste sous le droit de la valeur.
   */
  "folie_shop_purchase_order.budget_overrun_accepted": fact(
    payload({
      subjectLabel: subjectLabel(),
      seasonId: z.string().min(1),
      season: z.string().min(1),
      categories: z.array(z.string().min(1)).min(1),
    }),
  ),
  /** `pieces` : le total commandé, toutes lignes développées. */
  "folie_shop_purchase_order.placed": ofSupplier({ pieces: count() }),
  "folie_shop_purchase_order.cancelled": named(),
  "folie_shop_purchase_order.closed": named(),
  /** `destinationId` : l'entrepôt du stock ; `expectedArrivalOn` : le jour de Paris, `null` : inconnu. */
  "folie_shop_shipment.planned": fact(
    payload({
      subjectLabel: subjectLabel(),
      destinationId: z.string().min(1),
      expectedArrivalOn: day().nullable(),
    }),
  ),
  "folie_shop_shipment.details_changed": named(),
  /** `order` : la référence de la commande ; `pieces` : la quantité posée, pas l'écart. */
  "folie_shop_shipment.line_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      orderItemId: z.string().min(1),
      order: z.string().min(1),
      sku: z.string().min(1),
      pieces: count(),
    }),
  ),
  "folie_shop_shipment.line_removed": fact(
    payload({ subjectLabel: subjectLabel(), orderItemId: z.string().min(1) }),
  ),
  /** La liste de colisage d'un fournisseur a rempli ses lignes du conteneur. */
  "folie_shop_shipment.packing_list_imported": ofSupplier({
    fileName: z.string().min(1),
    cartons: count(),
    pieces: count(),
  }),
  /** `from` et `to` : deux entrepôts du stock. */
  "folie_shop_shipment.destination_changed": fact(
    payload({
      subjectLabel: subjectLabel(),
      from: z.string().min(1),
      to: z.string().min(1),
    }),
  ),
  "folie_shop_shipment.departed": fact(
    payload({ subjectLabel: subjectLabel(), departedOn: day() }),
  ),
  /** `from` : `null` quand l'arrivée prévue n'était pas encore connue. */
  "folie_shop_shipment.eta_changed": fact(
    payload({ subjectLabel: subjectLabel(), from: day().nullable(), to: day() }),
  ),
  "folie_shop_shipment.arrived": fact(payload({ subjectLabel: subjectLabel(), arrivedOn: day() })),
  /** La réception est validée au stock ; `pieces` : le reçu, abîmé compris, sans le hors commande. */
  "folie_shop_shipment.received": fact(payload({ subjectLabel: subjectLabel(), pieces: count() })),
  "folie_shop_shipment.cancelled": named(),
  "folie_shop_shipment.lost": named(),
  "folie_shop_shipment.cost_added": landedCost(),
  "folie_shop_shipment.cost_withdrawn": landedCost(),
  /** Un frais connu après la réception : il a revalorisé le stock. */
  "folie_shop_shipment.late_cost_added": landedCost(),
  /** Le motif reste au conteneur, sous le droit de la valeur : il peut citer un montant. */
  "folie_shop_shipment.late_cost_reversed": landedCost(),
  /** Une facture fournisseur commencée ; `issuedOn` : le jour qu'elle porte. */
  "folie_shop_supplier_invoice.drafted": ofSupplier({
    issuedOn: day(),
    currencyCode: z.string().min(1),
  }),
  "folie_shop_supplier_invoice.details_changed": fact(
    payload({ subjectLabel: subjectLabel(), issuedOn: day() }),
  ),
  "folie_shop_supplier_invoice.line_set": invoicedItem({ pieces: count() }),
  "folie_shop_supplier_invoice.line_removed": invoicedItem(),
  /**
   * Un écart accepté ; son motif reste sur la facture, sous le droit de la
   * valeur : il peut citer un montant.
   */
  "folie_shop_supplier_invoice.gap_accepted": invoicedItem({
    gap: z.enum(["unreceived", "price", "uninvoiced"]),
    pieces: count(),
  }),
  /** `pieces` : le total facturé. */
  "folie_shop_supplier_invoice.validated": ofSupplier({ pieces: count() }),
  "folie_shop_supplier_invoice.cancelled": named(),
  /** Validée par erreur, et contre-passée ; le motif reste sur la facture. */
  "folie_shop_supplier_invoice.reversed": ofSupplier({ pieces: count() }),
  /** `order` : la commande d'origine, `null` si on ne la connaît pas. */
  "folie_shop_supplier_return.drafted": ofSupplier({ order: z.string().min(1).nullable() }),
  "folie_shop_supplier_return.line_set": returnedItem(),
  "folie_shop_supplier_return.line_removed": returnedItem(),
  /** `pieces` : le total sorti du stock. */
  "folie_shop_supplier_return.shipped": ofSupplier({ pieces: count() }),
  /** Soldé par un avoir, cité par son numéro, jamais par son montant. */
  "folie_shop_supplier_return.credited": ofSupplier({
    pieces: count(),
    creditNumber: z.string().min(1),
  }),
  /** Soldé sans rien ; le motif du fournisseur reste sur le retour. */
  "folie_shop_supplier_return.refused": ofSupplier({ pieces: count() }),
  "folie_shop_supplier_return.cancelled": named(),
  "folie_shop_season.declared": season(),
  "folie_shop_season.details_changed": season(),
  "folie_shop_season.archived": named(),
  "folie_shop_season.restored": named(),
  /** `carryOver` : permanent ; `targetPieces` : les pièces à vendre, `null` : pas encore visées. */
  "folie_shop_season.product_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      productId: z.string().min(1),
      product: z.string().min(1),
      carryOver: z.boolean(),
      targetPieces: count().nullable(),
      referenceProducts: z.array(z.string().min(1)),
    }),
  ),
  "folie_shop_season.product_removed": fact(
    payload({
      subjectLabel: subjectLabel(),
      productId: z.string().min(1),
      product: z.string().min(1),
    }),
  ),
  "folie_shop_season.budget_set": seasonBudget(),
  "folie_shop_season.budget_withdrawn": seasonBudget(),
  "folie_shop_season.plan_rate_set": planRate(),
  "folie_shop_season.plan_rate_withdrawn": planRate(),
  /** La courbe de tailles d'une catégorie : des parts, relatives entre elles. */
  "folie_shop_purchasing.size_curve_set": fact(
    payload({
      subjectLabel: subjectLabel(),
      weights: z.array(payload({ sizeCode: z.string().min(1), weight: count() })).min(1),
    }),
  ),
  "folie_shop_purchasing.size_curve_withdrawn": named(),
  /** Combien de semaines de ventes une commande doit couvrir. */
  "folie_shop_purchasing.coverage_set": fact(
    payload({ subjectLabel: subjectLabel(), coverageWeeks: count() }),
  ),
  "folie_shop_purchasing.coverage_withdrawn": named(),
} as const satisfies JournalFactFamily;
