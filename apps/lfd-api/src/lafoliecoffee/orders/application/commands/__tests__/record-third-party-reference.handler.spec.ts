import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { InMemoryGestureIntentLedger } from "../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { OncePerIntent } from "../../../../../platform/intent/once-per-intent.js";
import { RecordingJournal } from "../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  OrderThirdPartyReference,
  type OrderThirdPartyReferenceSnapshot,
} from "../../../domain/entities/order-third-party-reference.js";
import { OrderNotFoundError } from "../../../domain/errors/order-errors.js";
import {
  ThirdPartyReferenceAlreadyRecordedError,
  ThirdPartyReferenceNotApplicableError,
} from "../../../domain/errors/third-party-settlement-errors.js";
import {
  OrderThirdPartyReferenceRepository,
  type LockedOrderThirdPartyReference,
} from "../../../domain/ports/order-third-party-reference.repository.js";
import { RecordThirdPartyReferenceCommand } from "../record-third-party-reference.command.js";
import { RecordThirdPartyReferenceHandler } from "../record-third-party-reference.handler.js";

/** « Noter la référence de l'application » : une fois, tracée au journal de la commande. */

const BLANK: OrderThirdPartyReferenceSnapshot = {
  orderId: "ord_1",
  reference: "ORD-0001",
  settlementVenue: "third_party_app",
  orderReference: null,
};

/** Une commande verrouillée par le test ; garde ce que le handler écrit. */
class OneOrderReference extends OrderThirdPartyReferenceRepository {
  readonly saved: OrderThirdPartyReferenceSnapshot[] = [];

  constructor(private snapshot: OrderThirdPartyReferenceSnapshot | null) {
    super();
  }

  override lock(): Promise<LockedOrderThirdPartyReference | null> {
    return Promise.resolve(
      this.snapshot === null
        ? null
        : {
            thirdParty: OrderThirdPartyReference.fromSnapshot(this.snapshot),
            placedByUserId: "user_7",
          },
    );
  }

  override save(thirdParty: OrderThirdPartyReference): Promise<void> {
    this.snapshot = thirdParty.toSnapshot();
    this.saved.push(this.snapshot);
    return Promise.resolve();
  }
}

function scene(snapshot: OrderThirdPartyReferenceSnapshot | null = BLANK) {
  const references = new OneOrderReference(snapshot);
  const journal = new RecordingJournal();
  const handler = new RecordThirdPartyReferenceHandler(
    references,
    journal,
    new OncePerIntent(new InMemoryGestureIntentLedger(), new FixedClock(new Date(5_000))),
    new DirectUnitOfWork(),
  );
  const record = (reference = " UE-4471 ", key = "key_1"): Promise<void> =>
    handler.execute(new RecordThirdPartyReferenceCommand("ord_1", "staff_1", reference, key));
  return { references, journal, record };
}

describe("RecordThirdPartyReferenceHandler", () => {
  it("note la référence rognée et l'écrit au journal de la commande", async () => {
    const { references, journal, record } = scene();

    await record();

    expect(references.saved).toEqual([{ ...BLANK, orderReference: "UE-4471" }]);
    expect(journal.facts).toEqual([
      {
        type: "order.third_party_reference_recorded",
        subjectType: "order",
        subjectId: "ord_1",
        payload: { subjectLabel: "ORD-0001", orderReference: "UE-4471" },
        idempotencyKey: "order.third_party_reference_recorded:ord_1",
      },
    ]);
  });

  it("rejouée avec la même clé, rend le même succès sans rien réécrire", async () => {
    const { references, journal, record } = scene();

    await record(" UE-4471 ", "key_1");
    await record(" UE-4471 ", "key_1");

    expect(references.saved).toHaveLength(1);
    expect(journal.facts).toHaveLength(1);
  });

  it("🔴 une seconde référence est refusée, et rien n'est écrit", async () => {
    const { references, journal, record } = scene({ ...BLANK, orderReference: "UE-1" });

    await expect(record("UE-2")).rejects.toThrow(ThirdPartyReferenceAlreadyRecordedError);
    expect(references.saved).toEqual([]);
    expect(journal.facts).toEqual([]);
  });

  it("refuse une commande qui n'est pas réglée par une application", async () => {
    const { record } = scene({ ...BLANK, settlementVenue: "shop_till_prepaid" });

    await expect(record()).rejects.toThrow(ThirdPartyReferenceNotApplicableError);
  });

  it("une commande inconnue est un 404", async () => {
    const { record } = scene(null);

    await expect(record()).rejects.toThrow(OrderNotFoundError);
  });
});
