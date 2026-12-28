import { ACCOUNT_SCENARIOS } from "./account-scenarios.js";
import { ACCOUNTING_SCENARIOS } from "./accounting-scenarios.js";
import { ADJUSTMENT_PROPOSAL_SCENARIOS } from "./adjustment-proposal-scenarios.js";
import { BACKORDER_SCENARIOS } from "./backorder-scenarios.js";
import { CARD_PAYMENT_SCENARIOS } from "./card-payment-scenarios.js";
import { COMMERCE_SCENARIOS } from "./commerce-scenarios.js";
import { CONTACT_SCENARIOS } from "./contact-scenarios.js";
import { COUNTER_SCENARIOS } from "./counter-scenarios.js";
import { DELIVERED_CORRECTION_SCENARIOS } from "./delivered-correction-scenarios.js";
import { DELIVERED_SUPPLEMENT_SCENARIOS } from "./delivered-supplement-scenarios.js";
import { EVENTS_SCENARIOS } from "./events-scenarios.js";
import { FOLIE_EVENT_SCENARIOS } from "./folie-event-scenarios.js";
import { FOLIE_SHOP_SCENARIOS } from "./folie-shop-scenarios.js";
import { DOCUMENTS_SCENARIOS } from "./documents-scenarios.js";
import { GROWTH_SCENARIOS } from "./growth-scenarios.js";
import { IDENTITY_SCENARIOS } from "./identity-scenarios.js";
import { INVOICE_CARD_LINK_SCENARIOS } from "./invoice-card-link-scenarios.js";
import { INVOICE_RECAP_SCENARIOS } from "./invoice-recap-scenarios.js";
import { MAIL_SCENARIOS } from "./mail-scenarios.js";
import { MANUAL_INVOICE_SCENARIOS } from "./manual-invoice-scenarios.js";
import { MANUAL_QUOTE_SCENARIOS } from "./manual-quote-scenarios.js";
import { MEDIA_VITRINE_SCENARIOS } from "./media-vitrine-scenarios.js";
import { PAYMENTS_SCENARIOS } from "./payments-scenarios.js";
import { OPS_SCENARIOS } from "./ops-scenarios.js";
import { PACKING_SCENARIOS } from "./packing-scenarios.js";
import { PIM_SCENARIOS } from "./pim-scenarios.js";
import { POINTAGE_SCENARIOS } from "./pointage-scenarios.js";
import { PRICING_SCENARIOS } from "./pricing-scenarios.js";
import { PRODUCTION_SCENARIOS } from "./production-scenarios.js";
import { PRODUCTION_STEPS_SCENARIOS } from "./production-steps-scenarios.js";
import { REPORTING_SCENARIOS } from "./reporting-scenarios.js";
import { RETAIL_SALES_SCENARIOS } from "./retail-sales-scenarios.js";
import { REVIEW_SCENARIOS } from "./review-scenarios.js";
import type { ScenarioSet } from "./scenario.js";
import { SEATING_SCENARIOS } from "./seating-scenarios.js";
import { SETTINGS_SCENARIOS } from "./settings-scenarios.js";
import { SUBSTITUTION_SCENARIOS } from "./substitution-scenarios.js";
import { THIRD_PARTY_APP_SCENARIOS } from "./third-party-app-scenarios.js";
import { DELIVERED_REVIEW_SCENARIOS } from "./delivered-review-scenarios.js";

/**
 * Le registre des scénarios du rejeu, par `fichier#méthode` du contrôleur.
 * Un bloc, un fichier de scénarios : chacun reste lisible et sous 300 lignes.
 */
export const REPLAY_SCENARIOS: ScenarioSet = {
  ...ACCOUNT_SCENARIOS,
  ...ACCOUNTING_SCENARIOS,
  ...ADJUSTMENT_PROPOSAL_SCENARIOS,
  ...BACKORDER_SCENARIOS,
  ...CARD_PAYMENT_SCENARIOS,
  ...IDENTITY_SCENARIOS,
  ...INVOICE_CARD_LINK_SCENARIOS,
  ...INVOICE_RECAP_SCENARIOS,
  ...MAIL_SCENARIOS,
  ...MANUAL_INVOICE_SCENARIOS,
  ...MANUAL_QUOTE_SCENARIOS,
  ...MEDIA_VITRINE_SCENARIOS,
  ...PAYMENTS_SCENARIOS,
  ...COMMERCE_SCENARIOS,
  ...CONTACT_SCENARIOS,
  ...COUNTER_SCENARIOS,
  ...THIRD_PARTY_APP_SCENARIOS,
  ...DELIVERED_CORRECTION_SCENARIOS,
  ...DELIVERED_SUPPLEMENT_SCENARIOS,
  ...SUBSTITUTION_SCENARIOS,
  ...DELIVERED_REVIEW_SCENARIOS,
  ...DOCUMENTS_SCENARIOS,
  ...EVENTS_SCENARIOS,
  ...FOLIE_EVENT_SCENARIOS,
  ...SEATING_SCENARIOS,
  ...FOLIE_SHOP_SCENARIOS,
  ...GROWTH_SCENARIOS,
  ...OPS_SCENARIOS,
  ...PACKING_SCENARIOS,
  ...PIM_SCENARIOS,
  ...POINTAGE_SCENARIOS,
  ...PRICING_SCENARIOS,
  ...PRODUCTION_SCENARIOS,
  ...PRODUCTION_STEPS_SCENARIOS,
  ...REPORTING_SCENARIOS,
  ...RETAIL_SALES_SCENARIOS,
  ...REVIEW_SCENARIOS,
  ...SETTINGS_SCENARIOS,
};
