import {
  Listings,
  liveListings,
  StockLocks,
} from "../../../resale/application/__tests__/resale-doubles.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { HoldersFromTickets } from "../../../mails/application/__tests__/mail-doubles.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { PurchaseLocks } from "../../../purchase/application/purchase-locks.js";
import { LOCKED_EVENT } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { PaySelectionCommand } from "../../../purchase/application/pay-selection.js";
import { orderSubject } from "../../../purchase/application/purchase-subject.js";
import {
  PAID_SESSION,
  purchaseScene,
} from "../../../purchase/application/__tests__/purchase-scene.js";
import {
  Names,
  openSession,
  Sessions,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { PurchaseRefunds } from "../purchase-refunds.js";
import { RefundPurchaseCommand, RefundPurchaseHandler } from "../refund-purchase.js";
import { RefundedTickets } from "../refunded-tickets.js";
import {
  Decisions,
  PurchaseTicketsFromRows,
  RecordingCardRefunds,
  RecordingCreditNotes,
  WholeFromDecisions,
} from "./refund-doubles.js";

/**
 * Une commande payée de `count` billets, et par-dessus les vrais gestes du
 * remboursement, les ports doublés à la main : la scène d'achat, une
 * décision en mémoire, `payment` qui enregistre ses demandes.
 */
export async function refundScene(
  count = 2,
  companies: readonly string[] = ["arcs"],
  { cancelledEvent = false } = {},
) {
  const scene = purchaseScene();
  const opened = await scene.holding(count);
  const { purchaseId } = await scene.payer.execute(
    new PaySelectionCommand(opened.id, opened.secret),
  );
  // Une soirée annulée avant l'encaissement : payée sans place, à rembourser entière.
  scene.locks.event = { ...LOCKED_EVENT, cancelled: cancelledEvent };
  await scene.settlement.onPaid(orderSubject(purchaseId), "pay", 1500 * count, "first");
  const decisions = new Decisions();
  const cardRefunds = new RecordingCardRefunds();
  const creditNotes = new RecordingCreditNotes();
  const listings = new Listings(scene.log);
  const refunded = new RefundedTickets(
    scene.tickets,
    new Sessions(scene.log, openSession(PAID_SESSION)),
    scene.stock,
    new StockLocks(scene.log),
    liveListings(listings),
    new HoldersFromTickets(scene.tickets),
    scene.mails,
  );
  const refunds = new PurchaseRefunds(
    new PurchaseLocks(scene.purchaseRows, scene.locks, scene.purchases),
    new PurchaseTicketsFromRows(scene.tickets, decisions),
    refunded,
    cardRefunds,
    decisions,
    new WholeFromDecisions(decisions),
    creditNotes,
    new FixedIdGenerator("rd"),
  );
  const desk = new GuestDesk(
    new Scopes(companies),
    new Names(),
    scene.journal,
    new DirectUnitOfWork(),
  );
  const handler = new RefundPurchaseHandler(
    desk,
    scene.purchaseRows,
    refunds,
    new OncePerIntent(new InMemoryGestureIntentLedger(), scene.clock),
    scene.clock,
  );
  const ticketIds = scene.tickets.rows.map(({ id }) => id);
  const refund = (ids: readonly string[], key = "k1", id = purchaseId) =>
    handler.execute(new RefundPurchaseCommand(id, ids, "staff-1", key));
  return {
    ...scene,
    purchaseId,
    decisions,
    cardRefunds,
    creditNotes,
    refunds,
    ticketIds,
    listings,
    refund,
  };
}
