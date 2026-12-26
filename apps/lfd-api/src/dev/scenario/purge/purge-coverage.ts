/**
 * **Ce que la purge du scénario sait de ses clés étrangères** — la déclaration
 * que `test/dev-scenario-purge-coverage.e2e-spec.ts` confronte au catalogue
 * Postgres.
 *
 * Pourquoi elle existe : le 2026-10-25, « Remettre à l'état de base » est tombé
 * en panne parce qu'une table neuve (`order_shortfall_decision`) tenait
 * `orders` en `RESTRICT` sans que la purge le sache (commit `82f2d3971`). Rien
 * ne relie une migration aux fichiers `*.purge.ts` : seule une lecture du
 * schéma réel le peut, et elle a besoin de savoir ce que la purge PRÉTEND
 * couvrir.
 *
 * Seules comptent les clés qui BLOQUENT une suppression (`RESTRICT`,
 * `NO ACTION`) : une clé en cascade ou en `SET NULL` suit d'elle-même. Chaque
 * table supprimée liste les tables qui la tiennent ainsi ET que la purge
 * supprime avant elle ; toute table ainsi listée est à son tour une table
 * supprimée, et doit donc être déclarée ici (la règle est transitive).
 *
 * Dressée en lisant les fichiers `*.purge.ts` et les clés du schéma le
 * 2026-10-25.
 */

/** Une table que la purge supprime (au moins en partie), et ceux qui la tiennent. */
export interface PurgedTable {
  /** `schéma.table`, tel que Postgres le nomme. */
  readonly table: string;
  /** Le fichier de purge qui la supprime — là où ajouter un enfant oublié. */
  readonly purgedIn: string;
  /** Les tables qui la tiennent par une clé bloquante, supprimées avant elle. */
  readonly referencedBy: readonly string[];
}

/** Une table qui tient une table purgée et que la purge laisse VOLONTAIREMENT. */
export interface PurgeExemption {
  readonly table: string;
  /** La table purgée qu'elle tient. */
  readonly references: string;
  readonly reason: string;
}

/** Le fichier où se déclare la couverture, nommé par les messages d'échec. */
export const PURGE_COVERAGE_FILE = "apps/lfd-api/src/dev/scenario/purge/purge-coverage.ts";

const COMMERCE = "commerce.purge.ts";
const DELIVERY = "delivery.purge.ts";
const PACKING = "packing.purge.ts";
const PRODUCTION = "production.purge.ts";
const RESUPPLY = "resupply.purge.ts";

/** Les tables supprimées par `purgeScenario`, domaine par domaine. */
export const SCENARIO_PURGED_TABLES: readonly PurgedTable[] = [
  {
    table: "public.orders",
    purgedIn: COMMERCE,
    referencedBy: [
      "public.backorder",
      "public.delivery_note",
      "public.delivery_note_correction",
      "public.order_discounts",
      "public.order_item_limit_overrides",
      "public.order_reviews",
      "public.order_revision",
      "public.order_revision_proposal",
      "public.order_shortfall",
      "public.order_shortfall_decision",
      // Le complément constaté après coup tient sa commande et son origine.
      "public.order_supplement",
      // Le doublon constaté cite la commande gardée.
      "public.orders",
      // Une vente à un particulier à reprendre : une file, pas une pièce.
      "public.unrecorded_retail_sale",
    ],
  },
  // Les lignes partent en cascade avec leur commande.
  { table: "public.order_lines", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_gifts", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_idempotency", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_item_limit_overrides", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_reviews", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.unrecorded_retail_sale", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.account_alerts", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.staff_notifications", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.day_change", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_shortfall_decision", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.backorder", purgedIn: COMMERCE, referencedBy: [] },
  {
    table: "public.order_supplement",
    purgedIn: COMMERCE,
    // Les paires d'un remplacement tiennent leur lien ; elles partent avant lui.
    referencedBy: ["public.order_supplement_replaced"],
  },
  { table: "public.order_supplement_replaced", purgedIn: COMMERCE, referencedBy: [] },
  {
    table: "public.order_shortfall",
    purgedIn: COMMERCE,
    referencedBy: ["public.order_shortfall_decision"],
  },
  { table: "public.order_revision", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.order_revision_proposal", purgedIn: COMMERCE, referencedBy: [] },
  {
    table: "public.delivery_note",
    purgedIn: COMMERCE,
    referencedBy: [
      "public.delivery_note_discounts",
      "public.delivery_note_line",
      "public.delivery_note_version",
      "public.in_house_recap_note",
    ],
  },
  { table: "public.in_house_recap_note", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.delivery_note_line", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.delivery_note_version", purgedIn: COMMERCE, referencedBy: [] },
  // Une correction remplacée est tenue par celle qui la remplace (NO ACTION).
  {
    table: "public.delivery_note_correction",
    purgedIn: COMMERCE,
    // Le remplacement d'un article nomme sa correction ; il part avant elle.
    referencedBy: ["public.delivery_note_correction", "public.order_supplement"],
  },
  {
    table: "public.order_discounts",
    purgedIn: COMMERCE,
    referencedBy: ["public.delivery_note_discounts", "public.order_line_discounts"],
  },
  { table: "public.order_line_discounts", purgedIn: COMMERCE, referencedBy: [] },
  { table: "public.delivery_note_discounts", purgedIn: COMMERCE, referencedBy: [] },

  {
    table: "public.site_resupply",
    purgedIn: RESUPPLY,
    referencedBy: ["public.resupply_receipt", "public.site_resupply_line"],
  },
  { table: "public.site_resupply_line", purgedIn: RESUPPLY, referencedBy: [] },
  {
    table: "public.resupply_receipt",
    purgedIn: RESUPPLY,
    referencedBy: ["public.resupply_receipt_line"],
  },
  { table: "public.resupply_receipt_line", purgedIn: RESUPPLY, referencedBy: [] },

  {
    table: "production.production_day",
    purgedIn: PRODUCTION,
    referencedBy: [
      "production.production_batch",
      "production.production_handoff",
      "production.production_return_request",
    ],
  },
  { table: "production.production_batch", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "production.production_handoff", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "production.production_return_request", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "production.day_change", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "handover.order_handover", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "handover.order_handover_proof", purgedIn: PRODUCTION, referencedBy: [] },
  { table: "handover.order_departure", purgedIn: PRODUCTION, referencedBy: [] },

  {
    table: "packing.packing_order",
    purgedIn: PACKING,
    referencedBy: ["packing.container", "packing.packing_line"],
  },
  { table: "packing.container", purgedIn: PACKING, referencedBy: ["packing.container_line"] },
  { table: "packing.container_line", purgedIn: PACKING, referencedBy: [] },
  { table: "packing.packing_line", purgedIn: PACKING, referencedBy: [] },
  { table: "packing.packing_stock", purgedIn: PACKING, referencedBy: [] },
  { table: "packing.packing_receipt", purgedIn: PACKING, referencedBy: [] },
  { table: "packing.packing_return", purgedIn: PACKING, referencedBy: [] },
  { table: "packing.day_change", purgedIn: PACKING, referencedBy: [] },

  {
    table: "delivery.delivery_round",
    purgedIn: DELIVERY,
    referencedBy: ["delivery.delivery_round_stop"],
  },
  {
    table: "delivery.delivery_round_stop",
    purgedIn: DELIVERY,
    referencedBy: ["delivery.delivery_bin_load", "delivery.delivery_stop_execution"],
  },
  {
    table: "delivery.delivery_bin",
    purgedIn: DELIVERY,
    referencedBy: ["delivery.delivery_bin_load"],
  },
  { table: "delivery.delivery_bin_load", purgedIn: DELIVERY, referencedBy: [] },
  { table: "delivery.delivery_stop_execution", purgedIn: DELIVERY, referencedBy: [] },
  { table: "delivery.stop_decision", purgedIn: DELIVERY, referencedBy: [] },
  { table: "delivery.delivery_incident", purgedIn: DELIVERY, referencedBy: [] },
  {
    table: "delivery.delivery_internal_transfer",
    purgedIn: DELIVERY,
    referencedBy: [
      "delivery.delivery_bin",
      "delivery.delivery_internal_transfer_item",
      "delivery.delivery_internal_transfer_manifest_line",
      "delivery.delivery_round_stop",
    ],
  },
  { table: "delivery.delivery_internal_transfer_item", purgedIn: DELIVERY, referencedBy: [] },
  {
    table: "delivery.delivery_internal_transfer_manifest_line",
    purgedIn: DELIVERY,
    referencedBy: [],
  },
  { table: "delivery.day_change", purgedIn: DELIVERY, referencedBy: [] },
  {
    table: "delivery.delivery_day_readiness",
    purgedIn: DELIVERY,
    referencedBy: ["delivery.delivery_day_readiness_shipment"],
  },
  { table: "delivery.delivery_day_readiness_shipment", purgedIn: DELIVERY, referencedBy: [] },

  {
    table: "platform.outbox",
    purgedIn: "outbox.purge.ts",
    referencedBy: ["platform.outbox_delivery"],
  },
  { table: "platform.outbox_delivery", purgedIn: "outbox.purge.ts", referencedBy: [] },
  { table: "mail.mail_request", purgedIn: "mail.purge.ts", referencedBy: [] },
  // Plan M2, §4.1 : aucune clé étrangère vers `public` (le bloc est
  // agnostique) ; déclarée pour que la couverture voie la table. Ses clés à
  // l'intérieur du schéma `payment` sont réelles (§5.4, v14) : le carnet et les
  // demandes la tiennent, et le carnet tient les demandes.
  // `public.refund_credit` n'y est pas : aucune clé ne la relie au carnet
  // (§5.1), elle est purgée par `refund_id` dans le même fichier.
  {
    table: "payment.card_payment",
    purgedIn: "card-payment.purge.ts",
    referencedBy: ["payment.card_refund", "payment.card_refund_request"],
  },
  {
    table: "payment.card_refund_request",
    purgedIn: "card-payment.purge.ts",
    referencedBy: ["payment.card_refund"],
  },
  { table: "payment.card_refund", purgedIn: "card-payment.purge.ts", referencedBy: [] },
  // Le schéma `recurring` n'a aucune clé vers le commerce : ses deux clés
  // internes tiennent le panier, et partent avant lui.
  {
    table: "recurring.basket",
    purgedIn: "recurring.purge.ts",
    referencedBy: ["recurring.basket_line", "recurring.occurrence"],
  },
  { table: "recurring.basket_line", purgedIn: "recurring.purge.ts", referencedBy: [] },
  { table: "recurring.occurrence", purgedIn: "recurring.purge.ts", referencedBy: [] },
  { table: "ops.mail_send", purgedIn: "journals.purge.ts", referencedBy: [] },
  { table: "growth.activity_events", purgedIn: "journals.purge.ts", referencedBy: [] },
  { table: "public.order_change", purgedIn: "journals.purge.ts", referencedBy: [] },
  { table: "public.company_change", purgedIn: "journals.purge.ts", referencedBy: [] },
  { table: "public.catalog_admin_change", purgedIn: "journals.purge.ts", referencedBy: [] },
  { table: "pim.pim_change", purgedIn: "journals.purge.ts", referencedBy: [] },
];

/** Ce que la purge laisse exprès, malgré une clé bloquante vers une table purgée. */
export const SCENARIO_PURGE_EXEMPTIONS: readonly PurgeExemption[] = [
  {
    table: "public.card_invoice_outcome",
    references: "public.orders",
    reason:
      "Trace de facturation d'un règlement par carte : elle ne s'efface pas avec la démo. " +
      "Une commande qui en porte une fait échouer la remise à l'état de base, et c'est voulu — " +
      "mieux vaut un refus nommé qu'une facture sans trace.",
  },
  {
    table: "public.retail_sale",
    references: "public.orders",
    reason:
      "Une vente enregistrée ne s'efface pas (`retail_sale_immutable`) : l'export comptable se " +
      "lit sur elle. Elle n'existe en développement que si on y a posé une date de départ ; une " +
      "commande qui en porte une fait alors échouer la remise à l'état de base, et c'est voulu.",
  },
];
