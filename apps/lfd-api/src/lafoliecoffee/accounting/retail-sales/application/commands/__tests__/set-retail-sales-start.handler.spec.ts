import { EntityNames } from "../../../../../../legal-entities/channels/readings/index.js";
import { DirectUnitOfWork } from "../../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../../platform/events/__tests__/recording-publisher.js";
import { inMemoryIntents } from "../../../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { LegalEntityNotFoundError } from "../../../../domain/errors/accounting-errors.js";
import {
  RetailSalesStartInThePastError,
  RetailSalesStartLockedError,
  RetailSalesStartNeedsLedgerExportError,
} from "../../../domain/errors/retail-sales-start-errors.js";
import { FixedStartConditions, InMemoryStarts } from "../../__tests__/retail-sale-doubles.js";
import { SetRetailSalesStartCommand } from "../set-retail-sales-start.command.js";
import { SetRetailSalesStartHandler } from "../set-retail-sales-start.handler.js";

/** 23 h 30 UTC : à Paris, le jour suivant est commencé. */
const NOW = new Date("2026-12-21T23:30:00.000Z");
const TODAY_IN_PARIS = "2026-12-22";
const YESTERDAY = "2026-12-21";

class OneEntity extends EntityNames {
  namesOf(ids: readonly string[]): Promise<ReadonlyMap<string, string>> {
    return Promise.resolve(
      new Map(ids.filter((id) => id === "le_1").map((id) => [id, "CRZ"] as const)),
    );
  }
}

function world(given: { hasSale?: boolean; hasLedgerExport?: boolean } = {}) {
  const starts = new InMemoryStarts(null);
  const events = new RecordingPublisher();
  const handler = new SetRetailSalesStartHandler(
    starts,
    new FixedStartConditions(given.hasSale ?? false, given.hasLedgerExport ?? true),
    new OneEntity(),
    events,
    new DirectUnitOfWork(),
    inMemoryIntents(),
    new FixedClock(NOW),
  );
  const set = (startsOn: string | null, key = "k_1", entityId = "le_1") =>
    handler.execute(new SetRetailSalesStartCommand(entityId, startsOn, "staff_1", key));
  return { starts, events, set };
}

describe("SetRetailSalesStartHandler", () => {
  it("pose la date du jour de Paris et la journalise ; le même clic n'écrit rien de plus", async () => {
    const w = world();
    await w.set(TODAY_IN_PARIS);
    await w.set(TODAY_IN_PARIS);
    await w.set(TODAY_IN_PARIS, "k_2");
    expect(w.starts.saved).toEqual([TODAY_IN_PARIS]);
    expect(w.events.factTypes()).toEqual(["legal_entity.retail_sales_start_set"]);
  });

  it("retire la date", async () => {
    const w = world();
    await w.set(TODAY_IN_PARIS);
    await w.set(null, "k_2");
    expect(w.starts.saved).toEqual([TODAY_IN_PARIS, null]);
  });

  it("refuse un jour passé, une société sans export, une vente existante, une inconnue", async () => {
    await expect(world().set(YESTERDAY)).rejects.toThrow(RetailSalesStartInThePastError);
    await expect(world({ hasLedgerExport: false }).set(TODAY_IN_PARIS)).rejects.toThrow(
      RetailSalesStartNeedsLedgerExportError,
    );
    await expect(world({ hasSale: true }).set(TODAY_IN_PARIS)).rejects.toThrow(
      RetailSalesStartLockedError,
    );
    await expect(world().set(TODAY_IN_PARIS, "k_1", "le_x")).rejects.toThrow(
      LegalEntityNotFoundError,
    );
  });
});
