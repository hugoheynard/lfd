/**
 * Les contrats de fil que seule la boutique lit.
 *
 * Un nom vit ici parce que le fichier qui le déclare appartient à cette
 * audience (`dev-toolbox/contracts-split/audiences.json`) ; un nom partagé
 * s'importe de `@lfd/contracts`.
 */
export type { LoginMethodView, LoginMethodsView } from "./login-method.js";
export { myInvoicesQuerySchema } from "./my-issued-invoices.js";
export { myInvoicesArchiveQuerySchema } from "./my-invoices-archive.js";
export type { MyInvoicesArchiveQuery } from "./my-invoices-archive.js";
export type {
  MyAmountDueView,
  MyInvoiceSettlementStatus,
  MyInvoiceSettlementView,
  MyInvoicesQuery,
  MyIssuedInvoicesView,
  MyIssuedInvoiceView,
} from "./my-issued-invoices.js";
export { orderPreflightPayloadSchema, orderPreflightLineSchema } from "./order-preflight.js";
export type {
  OrderPreflightPayload,
  OrderPreflightWarning,
  OrderPreflightView,
} from "./order-preflight.js";
export type {
  ShopFeaturedAudience,
  ShopFeaturedItemView,
  ShopFeaturedView,
} from "./shop-featured.js";

export {
  companyOrdersQuerySchema,
  companyOrderSummaryRequestSchema,
  ORDER_SUMMARY_EXCLUSION_REASONS,
  ORDER_SUMMARY_FORMATS,
  ORDER_SUMMARY_MAX_ORDERS,
} from "./company-orders.js";
export type {
  CompanyOrderSummaryRequest,
  CompanyOrderSummaryView,
  OrderSummaryBottomView,
  OrderSummaryCompanyView,
  OrderSummaryExcludedView,
  OrderSummaryExclusionReason,
  OrderSummaryFormat,
  OrderSummaryOrdersPretaxView,
  OrderSummaryOrderView,
  OrderSummaryProductView,
  OrderSummaryTableView,
  CompanyOrdersQuery,
  CompanyOrderSiteView,
  CompanyOrderAuthorView,
  CompanyOrderListItemView,
} from "./company-orders.js";
export type {
  AccessibilityAuditView,
  AccessibilityConformityCounts,
  AccessibilityConformityView,
  AccessibilityCorrectionStatus,
  AccessibilityCorrectionView,
  AccessibilityFollowUpView,
  AccessibilityThemeConformity,
} from "./accessibility-follow-up.js";
export {
  productSuggestionsPayloadSchema,
  type ProductSuggestionsPayload,
  type ProductSuggestionView,
} from "./product-suggestions.js";
export {
  homeSuggestionsPayloadSchema,
  type HomeSuggestionsPayload,
  type HomeSuggestionView,
} from "./home-suggestions.js";
export {
  usualSuggestionsPayloadSchema,
  type FrequentSuggestionReason,
  type SuggestionReason,
  type SuggestionView,
  type UsualSuggestionReason,
  type UsualSuggestionsPayload,
  type UsualSuggestionView,
  type WeeklyRhythmSuggestionReason,
} from "./usual-suggestions.js";

/** L'adresse d'une fiche article — partagée par la boutique et le flux de la vitrine. */
export { PRODUCT_SEGMENT, productPath, productUrl, SHOP_PATH } from "./product-path.js";
export { shelfStockTodayPickupSchema } from "./shelf-stock-today.js";
export type {
  ShelfStockTodayAnswer,
  ShelfStockTodayLineView,
  ShelfStockTodayView,
} from "./shelf-stock-today.js";
export {
  PAY_LINK_TOKEN_LENGTH,
  payLinkTokenPayloadSchema,
  type PayLinkIntent,
  type PayLinkTokenPayload,
  type PayLinkUnpayableReason,
  type PayLinkView,
} from "./pay-link.js";
export {
  FAVORITE_SKU_MAX_LENGTH,
  favoriteSkuSchema,
  type MyFavoritesView,
} from "./shop-favorites.js";
export {
  PLANNER_MAX_LINES,
  PLANNER_SKU_MAX_LENGTH,
  openPlannedColumnPayloadSchema,
  plannedRoutingSchema,
  plannerDaySchema,
  plannerQuerySchema,
  plannerSkuSchema,
  putPlannedColumnPayloadSchema,
  type OpenPlannedColumnPayload,
  type PlannerAccessView,
  type PlannerDirectOrderStatus,
  type PlannerDirectOrderView,
  type PlannedColumnOpened,
  type PlannedColumnStatus,
  type PlannedColumnView,
  type PlannedColumnWritten,
  type PlannedDayView,
  type PlannedLineCheckView,
  type PlannedRoutingPayload,
  type PlannedRoutingView,
  type PlannerQuery,
  type PlannerView,
  type PutPlannedColumnPayload,
} from "./planner.js";
export type { ShopGiftName, ShopGiftsView, ShopGiftView } from "./shop-gifts.js";
