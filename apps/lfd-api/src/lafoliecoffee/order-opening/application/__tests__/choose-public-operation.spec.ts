import { DEFAULT_ORDER_OPENING, type OrderOpeningView } from "@lfd/contracts";

import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { HeldAfterCommit } from "../../../../platform/database/__tests__/held-after-commit.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  StaffDirectory,
  type StaffIdentity,
} from "../../../account/domain/ports/staff-directory.js";
import { RecordingPublicSettingsEdgeCache } from "../../../shared/public-settings-cache/domain/__tests__/recording-public-settings-edge-cache.js";
import type { OrderOpening } from "../../domain/order-opening.js";
import { ChosenOperationReader } from "../../domain/ports/chosen-operation.reader.js";
import { OrderOpeningReader } from "../../domain/ports/order-opening.reader.js";
import { OrderOpeningRepository } from "../../domain/ports/order-opening.repository.js";
import type { ChosenOperation } from "../../domain/public-operation-choice.js";
import { UpdateOrderOpeningCommand } from "../commands/update-order-opening.command.js";
import { UpdateOrderOpeningHandler } from "../commands/update-order-opening.handler.js";

const KEY = "galette-2027";

class Current extends OrderOpeningReader {
  constructor(private readonly view: OrderOpeningView) {
    super();
  }
  current(): Promise<OrderOpeningView> {
    return Promise.resolve(this.view);
  }
}

class Written extends OrderOpeningRepository {
  readonly all: OrderOpening[] = [];
  put(settings: OrderOpening): Promise<void> {
    this.all.push(settings);
    return Promise.resolve();
  }
}

class Directory extends StaffDirectory {
  identify(): Promise<StaffIdentity | null> {
    return Promise.resolve({ name: "Camille Durand", role: "admin" });
  }
}

class Operations extends ChosenOperationReader {
  readonly asked: string[] = [];
  constructor(private readonly known: Readonly<Record<string, ChosenOperation>>) {
    super();
  }
  find(key: string): Promise<ChosenOperation | null> {
    this.asked.push(key);
    return Promise.resolve(this.known[key] ?? null);
  }
}

function scene(current: OrderOpeningView = DEFAULT_ORDER_OPENING) {
  const written = new Written();
  const events = new RecordingPublisher();
  const operations = new Operations({
    [KEY]: { name: "Galette", archived: false, hidden: false, reachesPublic: true },
  });
  const handler = new UpdateOrderOpeningHandler(
    new Current(current),
    written,
    new Directory(),
    new FixedClock(new Date(0)),
    events,
    new DirectUnitOfWork(),
    new HeldAfterCommit(),
    new RecordingPublicSettingsEdgeCache(),
    operations,
  );
  return { handler, written, events, operations };
}

describe("UpdateOrderOpeningHandler — l'opération montrée seule aux particuliers", () => {
  it("la pose après l'avoir lue, et le journalise", async () => {
    const { handler, written, events } = scene();

    await handler.execute(new UpdateOrderOpeningCommand({ b2cOperationKey: KEY }, "staff_agent"));

    expect(written.all.map((settings) => settings.b2cOperationKey)).toEqual([KEY]);
    expect(events.traced[0]?.journalFact().payload).toMatchObject({ b2cOperationKey: KEY });
  });

  it("refuse une clé inconnue sans rien écrire", async () => {
    const { handler, written, events } = scene();

    await expect(
      handler.execute(new UpdateOrderOpeningCommand({ b2cOperationKey: "paques" }, "staff_agent")),
    ).rejects.toMatchObject({ code: "order_opening.public_operation_unknown" });
    expect(written.all).toEqual([]);
    expect(events.factTypes()).toEqual([]);
  });

  it("ne lit aucune opération pour un patch qui ne la change pas", async () => {
    const { handler, written, operations } = scene({
      ...DEFAULT_ORDER_OPENING,
      b2cOperationKey: KEY,
    });

    await handler.execute(new UpdateOrderOpeningCommand({ ordersOpenToB2c: false }, "staff_agent"));
    await handler.execute(new UpdateOrderOpeningCommand({ b2cOperationKey: null }, "staff_agent"));

    expect(operations.asked).toEqual([]);
    expect(written.all.map((settings) => settings.b2cOperationKey)).toEqual([KEY, null]);
  });
});
