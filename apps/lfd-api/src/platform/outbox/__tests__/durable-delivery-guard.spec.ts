import { UnitOfWork, type UnitOfWorkOptions } from "../../database/unit-of-work.js";
import { DurableDeliveryGuard } from "../durable-delivery-guard.js";
import { CountingSubscriber, InMemoryRelayStore } from "./outbox-doubles.js";

/**
 * Le délai de la transaction du reçu : celui que l'abonné déclare, ou le
 * défaut. Régression : l'arrêt du 2026-11-28 (quinze commandes, un BL
 * chacune) a dépassé les 5 s de Prisma et a été rejoué trois minutes plus tard.
 */
class RecordingUnitOfWork extends UnitOfWork {
  readonly options: UnitOfWorkOptions[] = [];

  run<T>(work: () => Promise<T>, options: UnitOfWorkOptions = {}): Promise<T> {
    this.options.push(options);
    return work();
  }
}

const NOW = new Date(1_800_000_000_000);
const CLAIMED = {
  eventId: "outbox_1",
  subscriber: "test.slow",
  type: "test.happened",
  payload: {},
  attempts: 0,
};

describe("DurableDeliveryGuard — le délai de la transaction", () => {
  it("ouvre la transaction avec le délai que l'abonné déclare", async () => {
    const unitOfWork = new RecordingUnitOfWork();
    const guard = new DurableDeliveryGuard(unitOfWork, new InMemoryRelayStore());

    await guard.deliver(
      CLAIMED,
      { name: "test.slow", handler: new CountingSubscriber(), transactionTimeoutMs: 30_000 },
      NOW,
    );

    expect(unitOfWork.options).toEqual([{ timeoutMs: 30_000 }]);
  });

  it("garde le défaut pour un abonné qui n'en déclare pas", async () => {
    const unitOfWork = new RecordingUnitOfWork();
    const guard = new DurableDeliveryGuard(unitOfWork, new InMemoryRelayStore());

    await guard.deliver(
      { ...CLAIMED, subscriber: "test.quick" },
      { name: "test.quick", handler: new CountingSubscriber() },
      NOW,
    );

    expect(unitOfWork.options).toEqual([{}]);
  });
});
