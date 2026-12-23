import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { FixedIdGenerator } from "../../../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { RecordingJournal } from "../../../../../../platform/journal/__tests__/recording-journal.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import {
  FixedEntities,
  InMemoryRetailSales,
  InMemoryStarts,
  InMemoryUnrecorded,
  RecordingCreditNotes,
  RecordingLock,
  retailMoney,
  retailOrder,
  StubRetailMoney,
  StubRetailOrders,
} from "../../__tests__/retail-sale-doubles.js";
import { RetailSaleRecorder } from "../../services/retail-sale-recorder.js";
import { RetryRetailSaleCommand } from "../retry-retail-sale.command.js";
import { RetryRetailSaleHandler } from "../retry-retail-sale.handler.js";

function world() {
  const money = new StubRetailMoney(retailMoney({ adjustmentPending: true }));
  const recorder = new RetailSaleRecorder(
    new RecordingLock(),
    new StubRetailOrders(retailOrder()),
    money,
    new InMemoryRetailSales(),
    new InMemoryStarts("2026-12-22"),
    new InMemoryUnrecorded(),
    new FixedEntities(["le_1"]),
    new RecordingJournal(),
    new FixedIdGenerator("rs"),
    new FixedClock(new Date(0)),
    new DirectUnitOfWork(),
    new RecordingCreditNotes(),
  );
  const handler = new RetryRetailSaleHandler(recorder, inMemoryIntents(), new DirectUnitOfWork());
  return {
    money,
    retry: (key: string) => handler.execute(new RetryRetailSaleCommand("ord_1", "staff_1", key)),
  };
}

describe("RetryRetailSaleHandler", () => {
  it("rend la même issue au même clic, et rejuge à un clic neuf", async () => {
    const w = world();
    const first = await w.retry("k_1");
    expect(first.outcome).toBe("unrecorded");
    w.money.money = retailMoney();
    expect(await w.retry("k_1")).toEqual(first);
    expect(await w.retry("k_2")).toEqual({ outcome: "recorded", message: null });
    expect(await w.retry("k_2")).toEqual({ outcome: "recorded", message: null });
  });
});
