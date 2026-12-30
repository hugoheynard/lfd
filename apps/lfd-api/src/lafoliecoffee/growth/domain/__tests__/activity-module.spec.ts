import { JOURNAL_FACT_TYPES } from "@lfd/backoffice-contracts/journal-facts";

import { moduleOf, prefixesOf } from "../activity-module.js";

/**
 * Le rangement des faits de l'argent (lot 1 du plan du journal, 2026-09-19).
 * Un fait sans module ne se retrouve qu'en fouillant « tous les modules ».
 */
describe("moduleOf — les faits de l'argent", () => {
  it.each([
    ["order_late_fee.set", "commandes"],
    ["order_late_fee.cleared", "commandes"],
    ["order_cutoff_waiver.granted", "commandes"],
    ["order_cutoff_waiver.revoked", "commandes"],
    ["company.bank_account_changed", "comptes"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });

  /** Le point fait partie du préfixe : `order_cutoff.` ne couvre pas les dérogations. */
  it("garde les heures limites elles-mêmes sous commandes", () => {
    expect(moduleOf("order_cutoff.created")).toBe("commandes");
  });
});

/** Les décisions de catalogue (tranche (b) du lot 1, 2026-09-19). */
describe("moduleOf — les décisions de catalogue", () => {
  it.each([
    ["catalog_item.b2b_price_set", "commercial"],
    ["catalog_item.b2b_price_cleared", "commercial"],
    ["catalog_item.hidden", "commercial"],
    ["catalog_item.shown", "commercial"],
    ["catalog_item.featured", "commercial"],
    ["catalog_item.unfeatured", "commercial"],
    ["catalog_delivery.accepted", "commercial"],
    ["catalog_price_history.retraced", "commercial"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });
});

/**
 * Les gestes du client sur son compte et ses paniers récurrents (tranche (c)
 * du lot 1, 2026-09-19) : aucun préfixe neuf, tous déjà rangés sous comptes.
 */
describe("moduleOf — les gestes du client sur son compte", () => {
  it.each([
    ["subscription.status_changed", "comptes"],
    ["subscription.occurrence_overridden", "comptes"],
    ["subscription.deleted", "comptes"],
    ["company.identity_edited", "comptes"],
    ["company.payment_term_requested", "comptes"],
    ["company.access_opened", "comptes"],
    ["user.profile_updated", "comptes"],
    ["user.password_link_issued", "comptes"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });
});

/** La journée de production et ses contenants (tranche (d) du lot 1, 2026-09-19). */
describe("moduleOf — le fournil", () => {
  it.each([
    ["production_day.closed", "production"],
    ["production_day.retaken", "production"],
    ["production_container.set", "production"],
    ["production_container.removed", "production"],
    ["production_quality.checked", "production"],
    ["production_quality.hold_raised", "production"],
    ["production_quality.hold_lifted", "production"],
    ["production_settings.close_changed", "production"],
    ["production_closed_day.added", "production"],
    ["production_quality_settings.updated", "production"],
    ["production_dossier_recipient.added", "production"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });

  it("le filtre du module production ne ramène que ses dix-huit préfixes", () => {
    // Les contenants du colisage (K2b, 2026-10-04) : le poste est au fournil.
    // La feuille retirée après l'arrêt (plan A1, lot A1.3, 2026-10-25).
    // La sortie de réserve vers une boutique (plan A1, lot A1.4, 2026-10-25).
    // Les réglages du fournil (A1, 2026-10-06) : l'arrêt du plan, les jours fermés.
    // Où le contrôle qualité se rend (Réglages › Commandes, 2026-10-26).
    // Les tranches de production et les raccourcis du fournil (2026-10-28).
    // Les postes du fournil (2026-11-16).
    // Les niveaux de suivi et les rouges du fournil (2026-11-18).
    // Les étapes d'une ligne sur plusieurs postes (2026-11-25).
    // Les exemplaires du dossier (2026-11-29).
    expect(prefixesOf("production")).toEqual([
      "production_day.",
      "production_container.",
      "production_quality.",
      "production_quality_settings.",
      "packing_container.",
      "packing_sheet.",
      "packing_stock.",
      "production_settings.",
      "production_closed_day.",
      "production_tranche_settings.",
      "production_display_settings.",
      "production_dossier_copy_settings.",
      "production_plan_arrest_setting.",
      "production_batch_shortcut.",
      "production_workstation.",
      "production_tracking_settings.",
      "production_problem.",
      "production_line.",
      "production_dossier_recipient.",
    ]);
  });
});

/**
 * Les préfixes orphelins (plan du journal, lot 4, 2026-09-19) : un fait sans
 * module ne se retrouve qu'en fouillant « tous les modules ».
 */
describe("moduleOf — les préfixes qui n'étaient rangés nulle part", () => {
  it.each([
    ["accounting_rules.pro_ratio_changed", "pim"],
    ["accounting_rules.method_changed", "pim"],
    ["point_of_sale.created", "pim"],
    ["point_of_sale.table_qr_generated", "pim"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });

  /** Le point fait partie du préfixe : `product.` ne capte pas `product_category.`. */
  it("garde les familles et les fiches sous le référentiel sans se confondre", () => {
    expect(moduleOf("product_category.vat_changed")).toBe("pim");
    expect(moduleOf("production_day.closed")).toBe("production");
  });
});

/** Les préfixes orphelins jusqu'au 2026-09-19 : le référentiel et l'heure limite d'un produit. */
describe("moduleOf — les orphelins rangés", () => {
  it.each([
    ["variant.added", "pim"],
    ["catalog_revision.pushed", "pim"],
    ["sales_context.updated", "pim"],
    ["appellation.created", "pim"],
    ["ingredient.allergens_saved", "pim"],
    ["allergen_category.renamed", "pim"],
    ["allergen_entry.updated", "pim"],
    ["order_time_limit.set", "commandes"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });
});

/**
 * Le module de la comptabilité (Hugo, 2026-09-19) : l'entité émettrice et les
 * mandats SEPA sont son travail. Les règles comptables restent au référentiel,
 * à côté des taux.
 */
describe("moduleOf — la comptabilité", () => {
  it.each([
    ["legal_entity.declared", "comptabilite"],
    ["legal_entity.creditor_account_changed", "comptabilite"],
    ["legal_entity.mandate_scheme_changed", "comptabilite"],
    ["payment_mandate.minted", "comptabilite"],
    ["payment_mandate.signed", "comptabilite"],
    ["payment_mandate.revoked", "comptabilite"],
    // Les liens de paiement libres (2026-09-25) : un geste de la comptabilité.
    ["payment_link.created", "comptabilite"],
    ["payment_link.cancelled", "comptabilite"],
    ["collection.batch_constituted", "comptabilite"],
    ["collection.order_settled_otherwise", "comptabilite"],
    ["collection.invoice_settled_otherwise", "comptabilite"],
    // L'arrêté de facturation (F3, 2026-10-08) : figé et annulé avec son lot.
    ["billing_statement.issued", "comptabilite"],
    ["billing_statement.cancelled", "comptabilite"],
    // La facture émise et l'avoir (E2, 2026-10-08).
    ["invoice.issued", "comptabilite"],
    ["invoice.credit_note_issued", "comptabilite"],
    ["accounting_settings.payment_link_cap_set", "comptabilite"],
    ["accounting_settings.pointage_hold_set", "comptabilite"],
    ["order_pointage.pointed", "comptabilite"],
    ["order_pointage.retracted", "comptabilite"],
    ["in_house_orders.pointed", "comptabilite"],
    ["accounting_adjustment_proposal.approved", "comptabilite"],
    // La fidélité (2026-09-26) : le ratio, les bons et les ajustements.
    ["loyalty_settings.set", "comptabilite"],
    ["loyalty.voucher_issued", "comptabilite"],
    ["loyalty.points_adjusted", "comptabilite"],
    ["payment_refund.unmatched", "comptabilite"],
    // L'export des mandats pour la banque (M1, 2026-10-09).
    ["mandate_bank_export.created", "comptabilite"],
    ["mandate_bank_export.imported", "comptabilite"],
    // Son téléchargement et son abandon (lot P1, 2026-10-23).
    ["mandate_bank_export.downloaded", "comptabilite"],
    ["mandate_bank_export.abandoned", "comptabilite"],
    // L'export des comptes destinataires pour la banque (2026-10-23).
    ["account_bank_export.created", "comptabilite"],
    ["account_bank_export.downloaded", "comptabilite"],
    ["account_bank_export.account_known_declared", "comptabilite"],
    // « Retours contrôlés » (P3, 2026-10-23).
    ["bank_return_check.attested", "comptabilite"],
    ["bank_return_check.withdrawn", "comptabilite"],
    // Les attestations du lot (P3, 2026-10-24).
    ["collection_batch_attestation.attested", "comptabilite"],
    ["collection_batch_attestation.withdrawn", "comptabilite"],
    ["payer.billing_mode_changed", "comptabilite"],
    ["payer.ledger_code_assigned", "comptabilite"],
    ["ledger_export.created", "comptabilite"],
    // L'encaissement par carte et ses remboursements (plan M2, lot P1.b, 2026-11-10).
    ["card_payment.stopped", "comptabilite"],
    ["card_payment.settled_elsewhere", "comptabilite"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });

  it("le filtre du module ne ramène que ses trente préfixes", () => {
    expect(prefixesOf("comptabilite")).toEqual([
      "legal_entity.",
      "payment_mandate.",
      "payer.billing_mode",
      "payer.collection_means",
      "payer.ledger_code",
      "payer.card_invoicing",
      "payer.card_grouped_invoice",
      "accounting_activity.",
      "manual_invoice_article.",
      "manual_quote.",
      "bank_transfer.",
      "payment_link.",
      "payment_refund.",
      "card_payment.",
      "card_account.",
      "accounting_settings.",
      "loyalty_settings.",
      "loyalty.",
      "collection.",
      "billing_statement.",
      "invoice.",
      "mandate_bank_export.",
      "account_bank_export.",
      "ledger_export.",
      "bank_return_check.",
      "collection_batch_attestation.",
      "period_quote.",
      "order_pointage.",
      "in_house_orders.",
      "accounting_adjustment_proposal.",
    ]);
  });

  /** Le mandat a quitté les comptes clients ; le RIB du client, lui, y reste. */
  it("laisse le RIB d'une société cliente sous les comptes, sans le mandat", () => {
    expect(moduleOf("company.bank_account_changed")).toBe("comptes");
    expect(prefixesOf("comptes")).not.toContain("payment_mandate.");
  });

  it("garde les règles comptables au référentiel", () => {
    expect(moduleOf("accounting_rules.method_changed")).toBe("pim");
  });
});

/**
 * Régression : `feature_access.*` et `company_mercuriale.*` s'écrivaient sans
 * module — introuvables autrement qu'en fouillant « tous les modules » (relevé
 * au lot A du plan des phrases, rangés au lot B, 2026-09-19).
 */
describe("moduleOf — aucun type du catalogue sans module", () => {
  it.each([
    ["feature_access.override_set", "comptes"],
    ["feature_access.exemption_removed", "comptes"],
    ["company_mercuriale.posed", "commercial"],
    ["company_mercuriale.renamed", "commercial"],
  ])("%s se range sous %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });

  it("range chaque type du catalogue des faits, retirés compris", () => {
    expect(JOURNAL_FACT_TYPES.filter((type) => moduleOf(type) === null)).toEqual([]);
  });

  /** `company.` ne doit pas capter `company_mercuriale.` : le point fait partie du préfixe. */
  it("ne confond pas la mercuriale d'un client avec son compte", () => {
    expect(moduleOf("company.declared")).toBe("comptes");
    expect(moduleOf("company_mercuriale.archived")).toBe("commercial");
  });
});

/**
 * Régression : les faits du fonds d'images se rangeaient sous « Référentiel »,
 * alors que le fonds a son bloc et son droit depuis le 2026-09-23 (corrigé le
 * 2026-10-10).
 */
describe("moduleOf — la médiathèque", () => {
  it.each([
    ["media_asset.deposited", "mediatheque"],
    ["media_asset.described", "mediatheque"],
    ["media_asset.discarded", "mediatheque"],
    ["media_asset.replaced", "mediatheque"],
    ["media_tag.renamed", "mediatheque"],
    ["media_tag.removed", "mediatheque"],
    ["media_series.created", "mediatheque"],
    ["media_series.described", "mediatheque"],
  ])("%s → %s", (type, module) => {
    expect(moduleOf(type)).toBe(module);
  });
});
