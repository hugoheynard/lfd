/**
 * **Les valeurs que la boutique lit au démarrage**, sans zod — l'entrée
 * `@lfd/contracts/shop-values`.
 *
 * 🔴 Le 2026-09-15, le déploiement de la boutique a échoué sur son budget
 * `cloudflare` (1,52 Mo pour 1,30 Mo) : cinq modules chargés au démarrage
 * prenaient ces valeurs au baril du paquet, qui embarque zod et tous les
 * schémas (354 Ko de zod dans le bundle initial, mesuré dans les stats esbuild).
 *
 * Chaque module réexporté ici n'importe ni zod ni un module qui l'importe — que
 * des types. Ajouter une ligne qui viole ça ramène le baril au démarrage, et le
 * budget le dira au déploiement, pas avant.
 */
export { audienceOf, type CustomerAudience } from "./customer-audience.js";
export {
  DEFAULT_DELIVERY_AVAILABILITY,
  DELIVERY_CLOSED_FOR_AUDIENCE,
  deliveryOpenTo,
  type DeliveryRequester,
  ADDRESS_WINDOW_MODES,
  type AddressWindowMode,
  exactWindowOf,
  isExactWindow,
  resolveWindowMode,
  WINDOW_MODES,
  type WindowMode,
  type DeliveryAvailabilityView,
  type PublicDeliveryAvailabilityView,
} from "./delivery-availability.values.js";
export {
  CUSTOMER_CANCEL_CODE_PREFIX,
  CUSTOMER_CANCELLATION_REASON_CODES,
  CUSTOMER_CANCELLATION_REASON_MAX_LENGTH,
  type CustomerCancellationMoney,
  type CustomerCancellationReasonCode,
  type CustomerCancellationRefusal,
  type GuestOrderCancellationView,
  type OrderCancellability,
} from "./customer-cancellation.values.js";
export {
  ORDER_REVISION_CARD_REFUSALS,
  ORDER_REVISION_REFUSALS,
  type OrderRevisability,
  type OrderRevisionCardRefusal,
  type OrderRevisionQuoteSettlement,
  type OrderRevisionRefusal,
} from "./order-revision.values.js";
export {
  MARKETING_CONSENT_SPACES,
  MARKETING_CONSENT_TEXT_VERSIONS,
  SHOP_MARKETING_SPACE,
  type MarketingConsentSpace,
  type MarketingPreferenceState,
  type MyMarketingPreferencesView,
  type MyMarketingSpaceView,
} from "./marketing-consent.values.js";
export { SALES_TERMS_OUTDATED, type AcceptedSalesTerms } from "./sales-terms-acceptance.values.js";
export {
  DEFAULT_ORDER_OPENING,
  ORDERS_CLOSED_FOR_AUDIENCE,
  OUTSIDE_PUBLIC_OPERATION,
  SERVICE_DAY_BEFORE_FIRST_ORDERABLE_DAY,
  ordersOpenTo,
  type GuestOrderAdmissionView,
  type MyOrderAdmissionView,
  type OrderOpeningView,
  type PublicOrderOpeningView,
} from "./order-opening.values.js";
export {
  CONTACT_BOUNDS,
  CONTACT_CARD_DEFAULTS,
  type ContactCardFallback,
  DEFAULT_CONTACT_SETTINGS,
  type ContactCardText,
  type ContactLocalizedText,
  type OrderChangeRequestStatusResponse,
  type OrderChangeRequestStatusView,
  type PublicContactPhoneView,
  type AudienceContactSettingsView,
  type PublicRequestReasonView,
  REQUEST_PHOTO_BOUNDS,
} from "./contact.values.js";
export { ALL_DISCOUNT_AUDIENCES } from "./pickup-discount-audiences.js";
export {
  NO_PICKUP_DISCOUNTS,
  pickupDiscountCovers,
  pickupAnnouncementOf,
  pickupDiscountFor,
} from "./pickup-discount-scope.js";
export type { PickupAnnouncementKey } from "./pickup-discount-scope.js";
export {
  PICKUP_CHOICE_REQUIRED,
  PICKUP_CLOSED_FOR_AUDIENCE,
  pickupOpenTo,
  preselectedPickupId,
} from "./pickup-audiences.values.js";
export { PERSONAL_WORKSPACE, WORKSPACE_HEADER } from "./workspace.js";
export {
  customerReadsAmounts,
  exposedHandoverToken,
  isSettled,
} from "./order-settlement.values.js";
export { ORDER_TOTAL_CHANGED } from "./seen-total.values.js";
export {
  MAX_AUDIENCE_EVENTS_PER_BATCH,
  type ProductAudienceBatchPayload,
  type ProductAudienceEvent,
  type ProductAudienceEventInput,
} from "./product-audience.values.js";
export type { ProductAudienceSource } from "./product-audience-sources.values.js";
export { fileNameCustomerPart, orderDocumentFileName } from "./document-file-name.js";
