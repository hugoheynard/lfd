import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import {
  ChronologicalNumbering,
  FixedSellerSource,
  MemoryInvoices,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import {
  SELLER,
  SELLER_FACTS,
} from "../../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import { RecordingDurable } from "../../../application/commands/__tests__/notice-doubles.js";
import { memoryRequests } from "../../../application/services/__tests__/invoice-issuer-doubles.js";
import { OneOffBuyer } from "../../../manual-invoicing/domain/entities/one-off-buyer.js";
import {
  DAY,
  PAID_AT,
  type SoldScene,
} from "../../domain/services/__tests__/retail-invoice.fixture.js";
import { vatBreakdownOfSale } from "../../domain/services/retail-invoice-vat.js";
import type { RetailSaleAmounts } from "../../domain/value-objects/retail-sale-amounts.js";
import { retailInvoiceRequest } from "../retail-invoice-composition.js";

/** Une personne, telle que l'équipe la saisit. */
export function retailBuyer(): OneOffBuyer {
  return OneOffBuyer.registerForSale({
    id: "oob_1",
    orderId: "ord_1",
    name: "Camille Martin",
    addressLines: ["3 rue de Boigne", "73000 Chambéry"],
    countryCode: "FR",
    email: "camille@test.fr",
    legalEntityId: "le_1",
    createdAt: PAID_AT,
    createdByStaffId: "staff_1",
  });
}

/** Un vendeur complet, comme l'émission l'exige : son pays et son numéro de TVA. */
const COMPLETE_SELLER = new FixedSellerSource({
  facts: SELLER_FACTS,
  seller: {
    ...SELLER,
    vatNumber: SELLER_FACTS.vatNumber,
    addressLines: ["Route de la Balme", "73000 Chambéry", "FR"],
  },
});

/** L'émission réelle, sur des doubles : la porte, le compteur et les pièces. */
export function issuance() {
  const numbering = new ChronologicalNumbering();
  const invoices = new MemoryInvoices();
  const events = new RecordingPublisher();
  const durable = new RecordingDurable();
  const clock = new FixedClock(PAID_AT);
  const uow = new DirectUnitOfWork();
  const requests = memoryRequests({
    numbering,
    invoices,
    clock,
    events,
    uow,
    durable,
    sellers: COMPLETE_SELLER,
  });
  return { numbering, invoices, events, durable, clock, uow, requests };
}

export type Issuance = ReturnType<typeof issuance>;

/** La facture d'une vente, par la vraie demande. */
export async function issued({ requests }: Issuance, scene: SoldScene): Promise<Invoice> {
  const request = await retailInvoiceRequest(
    { id: "inv_1", issuedOn: DAY, buyer: retailBuyer(), ...scene },
    requests,
  );
  await requests.checkIndividual(request.invoice);
  return requests.invoiceIndividual(request);
}

/** Les avoirs de mouvements successifs, chacun à ses montants exacts. */
export async function credited(
  { requests }: Issuance,
  invoice: Invoice,
  movements: readonly RetailSaleAmounts[],
): Promise<readonly Invoice[]> {
  const notes: Invoice[] = [];
  for (const amounts of movements) {
    const part = vatBreakdownOfSale(amounts);
    const outcome = await requests.creditNote({
      issuedOn: DAY,
      corrected: invoice,
      priorCreditNotes: notes,
      orders: invoice.toState().orders.map((order) => ({ ...order, orderId: "ord_1" })),
      amountCents: part.totalCents,
      part,
    });
    if (outcome.kind !== "credited") {
      throw new Error(`avoir refusé : ${outcome.reason}`);
    }
    notes.push(outcome.creditNote);
  }
  return notes;
}

/** Ce que chaque remboursement retire de la vente, dans l'ordre. */
export function refundedParts(
  amounts: RetailSaleAmounts,
  refunds: readonly number[],
): readonly RetailSaleAmounts[] {
  const parts: RetailSaleAmounts[] = [];
  for (const cents of refunds) {
    const part = amounts.minus(parts).shareOf(cents);
    if (part === null) {
      throw new Error(`remboursement de ${String(cents)} c impossible`);
    }
    parts.push(part);
  }
  return parts;
}
