/**
 * **Les ports que `card-payment` DÉCLARE et IMPLÉMENTE pour les blocs
 * métier** (plan M2, §3.3) — la seule surface qu'un autre bloc atteint
 * (`lint:context-boundaries` : `b2b → payment` par `payment/channels/`).
 */
export {
  type AttachedCardPayment,
  type CardCollection,
  type CardIntentState,
  type CardPaymentCancellation,
  type CardPaymentLabel,
  type CardPaymentPayer,
  type CardPaymentPreparation,
  CardPayments,
  type CardPaymentSource,
  type CardProviderSettlement,
  type NamedCardAccount,
  type PreparedCardPayment,
  type RetrievedCardPayment,
} from "./card-payments.js";
export { type CardPaymentDescription, CardPaymentLabels } from "./card-payment-labels.js";
export { CardCustomerErasure } from "./card-customer-erasure.js";
export {
  type CardPaymentLine,
  type CardRefundForm,
  type CardRefundNature,
  type CardRefundRequestState,
  type CardRefundRequestView,
  type CardRefundSource,
  type CardRefundStatus,
  type CardRefundView,
  type CardSettlementPosition,
  CardSettlementReader,
  type OpenCardRefundRequest,
  type SubjectCardRefundRequests,
  type SubjectCardRefunds,
  type SubjectRefundPosition,
  type SucceededCardRefund,
} from "./card-settlement.reader.js";
export {
  type AmountRefundRequest,
  CardRefunds,
  type CardRefundSchedule,
  type CardRefundTarget,
  type RemainderRefundRequest,
  type RequestedCardRefund,
} from "./card-refunds.js";
export {
  BankTransfers,
  type RecordedTransferView,
  type TransferAllocationView,
  type TransferPart,
  type TransferToRecord,
} from "./bank-transfers.js";
export {
  type SubjectSucceededRefund,
  SucceededCardRefundsReader,
} from "./succeeded-card-refunds.reader.js";
export { GetCardPublishableKeyQuery } from "./get-card-publishable-key.query.js";
export {
  type OpenedPayLink,
  type PayLinkRequest,
  PayLinks,
  type SubjectPayLinkUrl,
  SYSTEM_PAY_LINK_AUTHOR,
} from "./pay-links.js";
// Ce que l'encaissement sait répondre d'une société (folie-event/plan-e4.md, § 6).
export { CardAccountsOfEntity } from "./card-accounts-of-entity.js";
export { type EntityPaymentMethods, PaymentMethodsOfEntity } from "./payment-methods-of-entity.js";
