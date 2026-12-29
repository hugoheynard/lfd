import { DEFAULT_DELIVERY_AVAILABILITY, type DeliveryAvailabilityView } from "@lfd/contracts";

import { HeldAfterCommit } from "../../../../platform/database/__tests__/held-after-commit.js";
import { RecordingPublicSettingsEdgeCache } from "../../../shared/public-settings-cache/domain/__tests__/recording-public-settings-edge-cache.js";
import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  StaffDirectory,
  type StaffIdentity,
} from "../../../account/domain/ports/staff-directory.js";
import type { DeliveryAvailability } from "../../domain/delivery-availability.js";
import { InvalidProductionMarginError } from "../../domain/production-margin.js";
import { DeliveryAvailabilityReader } from "../../domain/ports/delivery-availability.reader.js";
import { DeliveryAvailabilityRepository } from "../../domain/ports/delivery-availability.repository.js";
import { UpdateDeliveryAvailabilityCommand } from "../commands/update-delivery-availability.command.js";
import { UpdateDeliveryAvailabilityHandler } from "../commands/update-delivery-availability.handler.js";
import { GetDeliveryAvailabilityHandler } from "../queries/get-delivery-availability.handler.js";

const AT = new Date(0);

class Current extends DeliveryAvailabilityReader {
  constructor(private readonly view: DeliveryAvailabilityView) {
    super();
  }
  current(): Promise<DeliveryAvailabilityView> {
    return Promise.resolve(this.view);
  }
}

class Written extends DeliveryAvailabilityRepository {
  last: DeliveryAvailability | null = null;
  put(settings: DeliveryAvailability): Promise<void> {
    this.last = settings;
    return Promise.resolve();
  }
}

class Directory extends StaffDirectory {
  constructor(private readonly identity: StaffIdentity | null) {
    super();
  }
  identify(): Promise<StaffIdentity | null> {
    return Promise.resolve(this.identity);
  }
}

function handler(
  current: DeliveryAvailabilityView,
  written: Written,
  events: RecordingPublisher,
  identity: StaffIdentity | null = { name: "Camille Durand", role: "commercial" },
  edge = new RecordingPublicSettingsEdgeCache(),
  afterCommit = new HeldAfterCommit(),
): UpdateDeliveryAvailabilityHandler {
  return new UpdateDeliveryAvailabilityHandler(
    new Current(current),
    written,
    new Directory(identity),
    new FixedClock(AT),
    events,
    new DirectUnitOfWork(),
    afterCommit,
    edge,
  );
}

describe("UpdateDeliveryAvailabilityHandler", () => {
  it("ferme une clientèle en gardant l'autre, et fige l'instant et l'auteur", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(DEFAULT_DELIVERY_AVAILABILITY, written, events).execute(
      new UpdateDeliveryAvailabilityCommand({ openToB2c: false }, "staff_agent"),
    );

    expect(written.last?.openToB2b).toBe(true);
    expect(written.last?.openToB2c).toBe(false);
    expect(written.last?.at).toBe(AT);
    expect(written.last?.author).toEqual({
      staffUserId: "staff_agent",
      name: "Camille Durand",
      role: "commercial",
    });
  });

  it("part d'un réglage déjà posé, pas du défaut", async () => {
    const written = new Written();

    await handler(
      {
        openToB2b: false,
        openToB2c: false,
        windowMode: "slot",
        updatedAt: AT.toISOString(),
        updatedBy: "Alex",
      },
      written,
      new RecordingPublisher(),
    ).execute(new UpdateDeliveryAvailabilityCommand({ openToB2c: true }, "staff_agent"));

    expect([written.last?.openToB2b, written.last?.openToB2c]).toEqual([false, true]);
  });

  it("journalise le geste, avec l'état remplacé", async () => {
    const events = new RecordingPublisher();

    await handler(DEFAULT_DELIVERY_AVAILABILITY, new Written(), events).execute(
      new UpdateDeliveryAvailabilityCommand({ openToB2b: false }, "staff_agent"),
    );

    expect(events.factTypes()).toEqual(["delivery_availability.updated"]);
    expect(events.traced[0]?.journalFact().payload).toEqual({
      openToB2b: false,
      openToB2c: true,
      openToB2cStaff: null,
      windowMode: "deadline",
      deliveryMarginMinutes: null,
      pickupMarginMinutes: null,
      previous: {
        openToB2b: true,
        openToB2c: true,
        openToB2cStaff: null,
        windowMode: "deadline",
        deliveryMarginMinutes: null,
        pickupMarginMinutes: null,
      },
    });
  });

  // Le défaut est l'échéance depuis le 2026-10-04 (§14.2) : on pose le créneau.
  it("pose le mode créneau et le journalise avec le mode remplacé", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(DEFAULT_DELIVERY_AVAILABILITY, written, events).execute(
      new UpdateDeliveryAvailabilityCommand({ windowMode: "slot" }, "staff_agent"),
    );

    expect(written.last?.windowMode).toBe("slot");
    expect(events.traced[0]?.journalFact().payload).toMatchObject({
      windowMode: "slot",
      previous: { windowMode: "deadline" },
    });
  });

  it("un agent inconnu de l'annuaire est figé sans nom inventé", async () => {
    const written = new Written();

    await handler(DEFAULT_DELIVERY_AVAILABILITY, written, new RecordingPublisher(), null).execute(
      new UpdateDeliveryAvailabilityCommand({ openToB2b: false }, "staff_inconnu"),
    );

    expect(written.last?.author).toEqual({ staffUserId: "staff_inconnu", name: "", role: "" });
  });
});

describe("GetDeliveryAvailabilityHandler", () => {
  it("rend ce que le port lit — ligne absente comprise", async () => {
    const view = await new GetDeliveryAvailabilityHandler(
      new Current(DEFAULT_DELIVERY_AVAILABILITY),
    ).execute();

    expect(view).toEqual(DEFAULT_DELIVERY_AVAILABILITY);
  });

  it("pose une marge de livraison sur un réglage qui portait déjà celle du retrait", async () => {
    const written = new Written();

    await handler(
      { ...DEFAULT_DELIVERY_AVAILABILITY, pickupMarginMinutes: 20 },
      written,
      new RecordingPublisher(),
    ).execute(new UpdateDeliveryAvailabilityCommand({ deliveryMarginMinutes: 45 }, "staff_agent"));

    expect([written.last?.deliveryMarginMinutes, written.last?.pickupMarginMinutes]).toEqual([
      45, 20,
    ]);
  });

  it("refuse une marge hors de la journée, sans rien écrire ni journaliser", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await expect(
      handler(DEFAULT_DELIVERY_AVAILABILITY, written, events).execute(
        new UpdateDeliveryAvailabilityCommand({ pickupMarginMinutes: -10 }, "staff_agent"),
      ),
    ).rejects.toThrow(InvalidProductionMarginError);
    expect(written.last).toBeNull();
    expect(events.factTypes()).toEqual([]);
  });
});

describe("purger les réglages publics gardés par Workers Cache", () => {
  const IDENTITY = { name: "Camille Durand", role: "commercial" } as const;

  it("après la validation, et pas avant", async () => {
    const edge = new RecordingPublicSettingsEdgeCache();
    const afterCommit = new HeldAfterCommit();

    await handler(
      DEFAULT_DELIVERY_AVAILABILITY,
      new Written(),
      new RecordingPublisher(),
      IDENTITY,
      edge,
      afterCommit,
    ).execute(new UpdateDeliveryAvailabilityCommand({ openToB2c: false }, "staff_agent"));
    expect(edge.purges).toBe(0);

    await afterCommit.commit();
    expect(edge.purges).toBe(1);
  });

  it("rien sur un refus", async () => {
    const edge = new RecordingPublicSettingsEdgeCache();
    const afterCommit = new HeldAfterCommit();

    await expect(
      handler(
        DEFAULT_DELIVERY_AVAILABILITY,
        new Written(),
        new RecordingPublisher(),
        IDENTITY,
        edge,
        afterCommit,
      ).execute(new UpdateDeliveryAvailabilityCommand({ pickupMarginMinutes: -10 }, "staff_agent")),
    ).rejects.toThrow(InvalidProductionMarginError);
    await afterCommit.commit();

    expect(edge.purges).toBe(0);
  });
});
