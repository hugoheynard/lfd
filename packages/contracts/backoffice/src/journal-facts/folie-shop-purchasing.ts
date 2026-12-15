import { z } from "zod";

import { count, day, fact, payload, subjectLabel, type JournalFactFamily } from "./fact.js";

/**
 * **Les achats de la Folie Shop** — fournisseurs, cartons fournisseur,
 * commandes fournisseur (`documentation/folie-shop/plan-stock.md`, § 4.1–4.3
 * et § 11). Écrits par les handlers de `folie-shop/purchasing/`, par
 * `journal.append`, dans la transaction du geste.
 *
 * Un fournisseur s'y cite par son nom figé à l'écriture, un carton par sa
 * référence chez le fournisseur, une commande par sa référence à nous
 * (`PO-2026-0001`).
 *
 * 🔴 Aucun prix : le journal se lit avec le droit de l'application, et le
 * coût est sous `folie_shop_stock_value` (§ 2). Un prix posé se dit sans son
 * montant (`line_priced`).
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

export const FOLIE_SHOP_PURCHASING_FACTS = {
  /** `countryCode` : ISO 3166-1 alpha-2 ; `currencyCode` : ISO 4217. */
  "folie_shop_supplier.declared": fact(
    payload({
      subjectLabel: subjectLabel(),
      countryCode: z.string().length(2),
      currencyCode: z.string().length(3),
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
  /** `pieces` : le total commandé, toutes lignes développées. */
  "folie_shop_purchase_order.placed": ofSupplier({ pieces: count() }),
  "folie_shop_purchase_order.cancelled": named(),
  "folie_shop_purchase_order.closed": named(),
} as const satisfies JournalFactFamily;
