import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { inMemoryIntents } from "../../../../platform/intent/__tests__/in-memory-gesture-intent.ledger.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  InscribedOrderHeaderReader,
  type InscribedOrderHeader,
} from "../../../../production/channels/packing/index.js";
import type { PackingSheetSnapshot } from "../../../domain/entities/packing-sheet.js";
import {
  PackingSheetTombstones,
  type PackingSheetTombstone,
} from "../../../domain/ports/packing-sheet-tombstones.js";
import { RecordingPlanHold } from "../../__tests__/arrested-plan-doubles.js";
import { ScriptedBinDesk } from "../../__tests__/bin-desk-double.js";
import { InMemoryPackingSettings } from "../../__tests__/packing-settings-doubles.js";
import { InMemoryShadow } from "../../__tests__/shadow-doubles.js";
import {
  InMemorySheets,
  InMemoryStocks,
  RecordingDurable,
} from "../../__tests__/station-doubles.js";
import { AllocateToContainerCommand } from "../../containers/allocate-to-container.command.js";
import { AllocateToContainerHandler } from "../../containers/allocate-to-container.handler.js";
import { OpenPackingContainerCommand } from "../../containers/open-packing-container.command.js";
import { OpenPackingContainerHandler } from "../../containers/open-packing-container.handler.js";
import { PackingContainerVoiding } from "../../containers/packing-container-voiding.js";
import { PackingSheetWithdrawalDesk } from "../packing-sheet-withdrawal.desk.js";

/**
 * La scène du guichet du colisage pour une commande qui ne partira jamais :
 * les doubles du poste, le guichet réel, et une horloge FIXE posée de part et
 * d'autre du jour de la feuille — ce jour n'est comparé qu'à elle, jamais au mur.
 */

export const DAY = "2030-03-12";
/** 10 h à Paris le jour de la feuille. */
export const NOW = new Date(Date.UTC(2030, 2, 12, 9));
/** Le lendemain : le jour de la feuille est passé. */
export const NEXT_DAY = new Date(Date.UTC(2030, 2, 13, 9));
export const STAFF = "staff_1";
const HEADER: InscribedOrderHeader = {
  reference: "ORD-0001",
  customerLabel: "Camille",
  fulfillmentMethod: "pickup",
  dueAt: "09:00",
  clientele: "public",
  siteId: null,
};

let intentCount = 0;
const nextKey = (): string => `intent_${(intentCount += 1)}`;

class FixedHeaders extends InscribedOrderHeaderReader {
  headerOf(_serviceDay: string, orderId: string): Promise<InscribedOrderHeader | null> {
    return Promise.resolve(orderId === "ord_1" ? HEADER : null);
  }
}

class InMemoryTombstones extends PackingSheetTombstones {
  readonly laid: PackingSheetTombstone[] = [];

  constructor(private readonly sheets: InMemorySheets) {
    super();
  }

  lay(tombstone: PackingSheetTombstone): Promise<void> {
    this.laid.push(tombstone);
    this.sheets.put({
      serviceDay: tombstone.serviceDay,
      orderId: tombstone.orderId,
      reference: tombstone.reference,
      packed: null,
      containers: 0,
      lines: [],
      containerMode: "listed",
      containerList: [],
      fulfillmentMethod: tombstone.fulfillmentMethod,
      withdrawnAt: tombstone.withdrawnAt,
    });
    return Promise.resolve();
  }
}

/** Le refus de la livraison, tel que `assertAtHand` le lève : un `BusinessError`. */
export class BinLoadedRefusal extends BusinessError {
  constructor() {
    super("delivery.bin_loaded", "Le bac est chargé dans le véhicule.");
  }
}

export function sheetRow(overrides: Partial<PackingSheetSnapshot> = {}): PackingSheetSnapshot {
  return {
    serviceDay: DAY,
    orderId: "ord_1",
    reference: "ORD-0001",
    packed: null,
    containers: 0,
    lines: [{ sku: "CRO", productName: "Croissant", quantity: 6, packed: null, saleUnit: "piece" }],
    containerMode: "listed",
    containerList: [],
    fulfillmentMethod: "pickup",
    ...overrides,
  };
}

export function setup(now: Date = NOW) {
  const shadow = new InMemoryShadow();
  shadow.stocks.set(`${DAY}/CRO`, { received: 20, returned: 0 });
  const sheets = new InMemorySheets();
  const stocks = new InMemoryStocks(shadow);
  const binDesk = new ScriptedBinDesk();
  const events = new RecordingPublisher();
  const clock = new FixedClock(now);
  const uow = new DirectUnitOfWork();
  const tombstones = new InMemoryTombstones(sheets);
  const durable = new RecordingDurable();
  const desk = new PackingSheetWithdrawalDesk(
    sheets,
    tombstones,
    new FixedHeaders(),
    new PackingContainerVoiding(stocks, binDesk, events),
    clock,
    uow,
    events,
    durable,
  );
  const open = new OpenPackingContainerHandler(
    sheets,
    binDesk,
    new FixedIdGenerator("ctn"),
    clock,
    events,
    uow,
    InMemoryPackingSettings.sharingOpen().reader(),
    new RecordingPlanHold(),
    inMemoryIntents(),
  );
  const allocate = new AllocateToContainerHandler(
    sheets,
    stocks,
    binDesk,
    clock,
    events,
    uow,
    new RecordingPlanHold(),
    inMemoryIntents(),
  );
  return { desk, sheets, stocks, binDesk, events, durable, tombstones, open, allocate };
}

export async function bagged(context: ReturnType<typeof setup>, quantity: number): Promise<void> {
  const bag = await context.open.execute(
    new OpenPackingContainerCommand(DAY, "ord_1", { nature: "bag" }, STAFF, nextKey()),
  );
  await context.allocate.execute(
    new AllocateToContainerCommand(DAY, "ord_1", bag, "CRO", quantity, STAFF, nextKey()),
  );
}

export const binContainer = {
  id: "c1",
  nature: "bin" as const,
  bin: { binId: "bin_1", code: "ABC234", half: null },
  opened: { at: NOW, by: STAFF },
  voided: null,
  lines: [],
};

export const sealed = (context: ReturnType<typeof setup>): void => {
  const stored = context.sheets.of(DAY, "ord_1");
  context.sheets.put({ ...sheetRow(), ...stored, packed: { at: NOW, by: STAFF } });
};
