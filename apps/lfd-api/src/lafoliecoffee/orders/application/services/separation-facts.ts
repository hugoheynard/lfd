import type { InHousePayerReader } from "../../../account/domain/ports/in-house-payer.reader.js";
import type {
  AccountingStanding,
  OrderInvoiceSeparation,
  SeparationFacts,
} from "../../domain/entities/order-invoice-separation.js";
import type { AccountOrderEngagementReader } from "../../domain/ports/account-order-engagement.js";
import type { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import type { QuotedOrdersReader } from "../../domain/ports/quoted-orders.reader.js";
import { PRIVATE_PAYER } from "../../domain/services/budget-commitment-rule.js";

/** Ce que juger la facture à part lit chez les autres. */
export interface SeparationFactsReaders {
  readonly inHouse: InHousePayerReader;
  readonly requirements: PayerCommitmentRequirements;
  readonly engagement: AccountOrderEngagementReader;
  readonly quoted: QuotedOrdersReader;
}

/**
 * **Les faits qui jugent une facture à part**, lus une fois pour le geste et
 * pour l'écran : les deux disent alors le même refus. En série : sous les
 * verrous du geste, les lectures partagent le client de la transaction.
 */
export async function readSeparationFacts(
  readers: SeparationFactsReaders,
  separation: OrderInvoiceSeparation,
): Promise<SeparationFacts> {
  const payerId = separation.payerCompanyId;
  const payerInHouse = payerId !== null && (await readers.inHouse.isInHousePayer(payerId));
  const payerTerms = payerId === null ? PRIVATE_PAYER : await readers.requirements.of(payerId);
  const standings = new Map<string, AccountingStanding>();
  for (const orderId of separation.orderIds) {
    standings.set(orderId, {
      engagement: await readers.engagement.engagementOf(orderId),
      quote: await readers.quoted.awaitingQuoteOf(orderId),
    });
  }
  return { payerInHouse, payerTerms, standings };
}
