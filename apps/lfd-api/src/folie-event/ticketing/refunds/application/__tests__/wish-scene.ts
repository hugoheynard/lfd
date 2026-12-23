import { liveListings } from "../../../resale/application/__tests__/resale-doubles.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { Scopes } from "../../../offers/application/__tests__/offer-doubles.js";
import { PurchaseLocks } from "../../../purchase/application/purchase-locks.js";
import { LOCKED_EVENT } from "../../../purchase/application/__tests__/purchase-doubles.js";
import { PAID_SESSION } from "../../../purchase/application/__tests__/purchase-scene.js";
import {
  Keys,
  Names,
  openSession,
  Sessions,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { GuestDesk } from "../../../shared/application/guest-desk.js";
import { Transfers } from "../../../transfer/application/__tests__/transfer-doubles.js";
import { AskRefundCommand, AskRefundHandler } from "../ask-refund.js";
import { PreviewRefundHandler, PreviewRefundQuery } from "../preview-refund.js";
import { RefundWishGranting } from "../refund-wish-granting.js";
import {
  ValidateRefundWishesCommand,
  ValidateRefundWishesHandler,
} from "../validate-refund-wishes.js";
import { WishedTickets } from "../wished-tickets.js";
import { PurchaseTicketsFromRows, WholeFromDecisions } from "./refund-doubles.js";
import { refundScene } from "./refund-scene.js";
import { PendingFromWishes, Wishes } from "./wish-doubles.js";

/** Le délai de l'événement de la scène : deux jours avant la séance. */
export const HOURS_BEFORE = 48;

/**
 * Une commande payée de `count` billets, un événement qui accorde le
 * remboursement à la demande, et par-dessus les vrais gestes de la demande,
 * de sa validation en lot et de l'aperçu ; les ports doublés à la main.
 */
export interface WishSceneOptions {
  /** Le délai de l'événement ; `null` : pas de remboursement à la demande. */
  readonly hoursBefore?: number | null;
  /** Les sociétés que gère la personne qui valide. */
  readonly companies?: readonly string[];
}

export async function wishScene(
  count = 2,
  { hoursBefore = HOURS_BEFORE, companies = ["arcs"] }: WishSceneOptions = {},
) {
  const scene = await refundScene(count);
  scene.locks.event = { ...LOCKED_EVENT, buyerRefundHoursBefore: hoursBefore };
  const wishes = new Wishes();
  const transfers = new Transfers();
  const locks = new PurchaseLocks(scene.purchaseRows, scene.locks, scene.purchases);
  const purchaseTickets = new PurchaseTicketsFromRows(scene.tickets, scene.decisions);
  const whole = new WholeFromDecisions(scene.decisions);
  const wished = new WishedTickets(
    purchaseTickets,
    whole,
    new Sessions(scene.log, openSession(PAID_SESSION)),
  );
  const asker = new AskRefundHandler(
    new Keys(),
    scene.tickets,
    locks,
    wished,
    wishes,
    transfers,
    liveListings(scene.listings),
    new FixedIdGenerator("rw"),
    new DirectUnitOfWork(),
    scene.clock,
  );
  const desk = new GuestDesk(
    new Scopes(companies),
    new Names(),
    scene.journal,
    new DirectUnitOfWork(),
  );
  const validator = new ValidateRefundWishesHandler(
    desk,
    wishes,
    new RefundWishGranting(locks, wishes, wished, scene.refunds),
    new OncePerIntent(new InMemoryGestureIntentLedger(), scene.clock),
    scene.clock,
  );
  const previewer = new PreviewRefundHandler(
    desk,
    scene.purchaseRows,
    purchaseTickets,
    whole,
    new PendingFromWishes(wishes),
  );
  const token = `purchase:${scene.purchaseId}.ok`;
  const ask = (ticketId: string, access: string | null = token) =>
    asker.execute(new AskRefundCommand(access, ticketId));
  const validate = (ids: readonly string[], key = "v1") =>
    validator.execute(new ValidateRefundWishesCommand(ids, "staff-1", key));
  const preview = (id = scene.purchaseId) =>
    previewer.execute(new PreviewRefundQuery(id, "staff-1"));
  return { ...scene, wishes, ask, validate, preview };
}
