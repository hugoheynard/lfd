import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { OpenSession } from "../../../../programme/channels/index.js";
import {
  NOW,
  openSession,
  publishedEvent,
  Published,
  Sessions,
  Stock,
  Upkeep,
} from "../../../registration/application/__tests__/registration-doubles.js";
import { RecordingFunnelTally } from "../../../funnel/application/__tests__/funnel-doubles.js";
import { PaymentAbandonment } from "../../../purchase/application/payment-abandonment.js";
import {
  Cards,
  Locks,
  PurchaseRows,
  Purchases,
} from "../../../purchase/application/__tests__/purchase-doubles.js";
import { HoldSeatsHandler } from "../hold-seats.js";
import { OpenSelectionHandler } from "../open-selection.js";
import { ReleaseHoldHandler } from "../release-hold.js";
import { SelectionExpiry } from "../selection-expiry.js";
import { SweepExpiredSelectionsHandler } from "../sweep-expired-selections.js";
import {
  Addresses,
  Due,
  Openings,
  Ranked,
  Reader,
  Secrets,
  Selections,
} from "./selection-doubles.js";

export const MINUTE = 60_000;

/**
 * Une scène de sélection : les vrais gestionnaires, les ports doublés à la
 * main, une horloge qu'on avance. Une seule jauge (`stock.taken`) : la prise
 * et le retour comptent au même endroit.
 */
export function selectionScene(open: Partial<OpenSession> = {}) {
  const log: string[] = [];
  const clock = new FixedClock(NOW);
  const selections = new Selections(log);
  const reader = new Reader(selections);
  const due = new Due(selections);
  const stock = new Stock(log);
  const ranked = new Ranked(log, stock);
  const addresses = new Addresses(log);
  const secrets = new Secrets();
  const sessions = new Sessions(log, openSession(open));
  const unitOfWork = new DirectUnitOfWork();
  const ids = new FixedIdGenerator("sel");
  const locks = new Locks(log);
  const purchases = new Purchases(log);
  const purchaseRows = new PurchaseRows(purchases);
  const cards = new Cards(log);
  const tally = new RecordingFunnelTally();
  const expiry = new SelectionExpiry(reader, locks, selections, stock, tally, unitOfWork);
  const opener = new OpenSelectionHandler(
    new Published(publishedEvent()),
    sessions,
    new Openings(log, selections),
    selections,
    reader,
    locks,
    due,
    expiry,
    secrets,
    ids,
    unitOfWork,
    clock,
  );
  const holder = new HoldSeatsHandler(
    sessions,
    selections,
    addresses,
    ranked,
    secrets,
    due,
    expiry,
    tally,
    new FixedIdGenerator("hold"),
    unitOfWork,
    clock,
  );
  const releaser = new ReleaseHoldHandler(
    reader,
    locks,
    selections,
    stock,
    secrets,
    unitOfWork,
    clock,
  );
  const abandonment = new PaymentAbandonment(
    reader,
    purchaseRows,
    cards,
    locks,
    purchases,
    selections,
    stock,
    tally,
    unitOfWork,
  );
  const keys = new Upkeep();
  const sweeper = new SweepExpiredSelectionsHandler(due, expiry, abandonment, keys, clock);
  const advance = (minutes: number) => {
    clock.set(new Date(clock.now().getTime() + minutes * MINUTE));
  };
  return {
    log,
    clock,
    advance,
    selections,
    reader,
    secrets,
    locks,
    purchases,
    purchaseRows,
    cards,
    unitOfWork,
    stock,
    ranked,
    addresses,
    opener,
    holder,
    releaser,
    sweeper,
    keys,
    tally,
  };
}
