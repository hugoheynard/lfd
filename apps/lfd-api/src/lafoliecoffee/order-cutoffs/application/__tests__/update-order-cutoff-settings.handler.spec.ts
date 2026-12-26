import {
  DEFAULT_ORDER_CUTOFF_SETTINGS,
  type OrderCutoffSettingsView,
} from "@lfd/backoffice-contracts";

import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  StaffDirectory,
  type StaffIdentity,
} from "../../../account/domain/ports/staff-directory.js";
import {
  InvalidNudgeDelayError,
  InvalidResupplyCutoffTimeError,
  InvalidShelfHoldMinutesError,
} from "../../domain/order-cutoff-errors.js";
import type { OrderCutoffSettings } from "../../domain/order-cutoff-settings.js";
import { OrderCutoffSettingsReader } from "../../domain/order-cutoff-settings.reader.js";
import { OrderCutoffSettingsRepository } from "../../domain/order-cutoff-settings.repository.js";
import { GetOrderCutoffSettingsHandler } from "../get-order-cutoff-settings.handler.js";
import {
  catalogItem,
  DefaultsCatalog,
} from "../../../catalog/application/__tests__/sale-operations-doubles.js";
import {
  type ReceivedOperation,
  ReceivedOperationsReader,
} from "../../../catalog/domain/ports/received-operations.reader.js";
import { KnownSameDaySelection } from "../known-same-day-selection.service.js";
import { UpdateOrderCutoffSettingsCommand } from "../update-order-cutoff-settings.command.js";
import { UpdateOrderCutoffSettingsHandler } from "../update-order-cutoff-settings.handler.js";

/** Le jour même (§8.3) — l'interrupteur de l'heure limite générale est retiré le 2026-10-21. */

const AT = new Date(0);

class Current extends OrderCutoffSettingsReader {
  constructor(private readonly view: OrderCutoffSettingsView) {
    super();
  }
  current(): Promise<OrderCutoffSettingsView> {
    return Promise.resolve(this.view);
  }
}

class Written extends OrderCutoffSettingsRepository {
  readonly puts: OrderCutoffSettings[] = [];
  put(settings: OrderCutoffSettings): Promise<void> {
    this.puts.push(settings);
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

const SAME_DAY_OPEN: OrderCutoffSettingsView = {
  ...DEFAULT_ORDER_CUTOFF_SETTINGS,
  sameDayAllowed: true,
  updatedAt: AT.toISOString(),
  updatedBy: "Alex",
};

/** Les réglages du circuit du jour J (lot L3), tels qu'une ligne neuve les porte. */
const JOUR_J_CLOSED = {
  sameDayPublicAllowed: false,
  sameDayPublicSelection: null,
  sameDayProAllowed: false,
  sameDayProOnline: false,
  sameDayProWithoutCredit: "refuse",
  shelfHoldMinutes: 30,
} as const;

/** Au catalogue des particuliers : l'opération « galette » et le pain. */
function knownSelection(): KnownSameDaySelection {
  class Received extends ReceivedOperationsReader {
    list(): Promise<readonly ReceivedOperation[]> {
      const of = (key: string, audience: "public" | "pro", withdrawnAt: Date | null = null) => ({
        received: {
          key,
          name: { fr: key },
          lede: null,
          image: null,
          announceFrom: AT,
          orderFrom: null,
          orderUntil: null,
          pickupFrom: "2026-12-20",
          pickupUntil: null,
          audience,
          skus: [],
          receivedAt: AT,
        },
        withdrawnAt,
        hidden: false,
      });
      return Promise.resolve([
        of("galette", "public"),
        of("salon-pro", "pro"),
        of("noel", "public", AT),
      ]);
    }
  }
  return new KnownSameDaySelection(new Received(), new DefaultsCatalog([catalogItem("PAI-001")]));
}

function handler(
  current: OrderCutoffSettingsView,
  written: Written,
  events: RecordingPublisher,
  identity: StaffIdentity | null = { name: "Camille Durand", role: "admin" },
): UpdateOrderCutoffSettingsHandler {
  return new UpdateOrderCutoffSettingsHandler(
    new Current(current),
    written,
    new Directory(identity),
    new FixedClock(AT),
    events,
    new DirectUnitOfWork(),
    knownSelection(),
  );
}

describe("UpdateOrderCutoffSettingsHandler", () => {
  it("ouvre le jour même, et fige l'instant et l'auteur", async () => {
    const written = new Written();

    await handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, new RecordingPublisher()).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayAllowed: true }, "staff_agent"),
    );

    expect(written.puts).toHaveLength(1);
    expect(written.puts[0]?.sameDayAllowed).toBe(true);
    expect(written.puts[0]?.at).toBe(AT);
    expect(written.puts[0]?.author).toEqual({
      staffUserId: "staff_agent",
      name: "Camille Durand",
      role: "admin",
    });
  });

  /**
   * Le fait ne porte plus `enabled` depuis le 2026-10-21 : l'interrupteur est
   * retiré, et l'écrire figerait au journal un réglage que plus rien ne lit.
   */
  it("journalise chaque bascule, avec l'état remplacé — sans l'interrupteur retiré", async () => {
    const events = new RecordingPublisher();

    await handler(SAME_DAY_OPEN, new Written(), events).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayAllowed: false }, "staff_agent"),
    );

    expect(events.factTypes()).toEqual(["order_cutoff_settings.updated"]);
    expect(events.traced[0]?.journalFact()).toMatchObject({
      subjectType: "order_cutoff_settings",
      subjectId: "orders",
    });
    expect(events.traced[0]?.journalFact().payload).toEqual({
      ...JOUR_J_CLOSED,
      sameDayAllowed: false,
      resupplyCutoffTime: "20:00",
      pickupReminderDelayMinutes: 0,
      delayWarningDelayMinutes: 0,
      lateToleranceMinutes: 15,
      previous: {
        ...JOUR_J_CLOSED,
        sameDayAllowed: true,
        resupplyCutoffTime: "20:00",
        pickupReminderDelayMinutes: 0,
        delayWarningDelayMinutes: 0,
        lateToleranceMinutes: 15,
      },
    });
  });

  /** L'heure du réassort (lot R3a, 2026-10-21) : une page n'envoie que sa clé. */
  it("pose l'heure du réassort sans toucher au jour même", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(SAME_DAY_OPEN, written, events).execute(
      new UpdateOrderCutoffSettingsCommand({ resupplyCutoffTime: "21:30" }, "staff_agent"),
    );

    expect(written.puts[0]?.sameDayAllowed).toBe(true);
    expect(written.puts[0]?.resupplyCutoffTime).toBe("21:30");
    expect(events.traced[0]?.journalFact().payload).toEqual({
      ...JOUR_J_CLOSED,
      sameDayAllowed: true,
      resupplyCutoffTime: "21:30",
      pickupReminderDelayMinutes: 0,
      delayWarningDelayMinutes: 0,
      lateToleranceMinutes: 15,
      previous: {
        ...JOUR_J_CLOSED,
        sameDayAllowed: true,
        resupplyCutoffTime: "20:00",
        pickupReminderDelayMinutes: 0,
        delayWarningDelayMinutes: 0,
        lateToleranceMinutes: 15,
      },
    });
  });

  /** Les délais des deux relances d'un retrait en retard (2026-10-25) : une carte, ses deux clés. */
  it("pose les délais des relances sans toucher au reste, et les journalise", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(SAME_DAY_OPEN, written, events).execute(
      new UpdateOrderCutoffSettingsCommand(
        { pickupReminderDelayMinutes: 15, delayWarningDelayMinutes: 5 },
        "staff_agent",
      ),
    );

    expect(written.puts[0]?.pickupReminderDelayMinutes).toBe(15);
    expect(written.puts[0]?.delayWarningDelayMinutes).toBe(5);
    expect(written.puts[0]?.resupplyCutoffTime).toBe("20:00");
    expect(events.traced[0]?.journalFact().payload).toMatchObject({
      pickupReminderDelayMinutes: 15,
      delayWarningDelayMinutes: 5,
      previous: { pickupReminderDelayMinutes: 0, delayWarningDelayMinutes: 0 },
    });
  });

  /** La tolérance de retard (Hugo, 2026-11-03) : posée seule, journalisée avec l'ancienne. */
  it("pose la tolérance de retard sans toucher au reste, et la journalise", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(SAME_DAY_OPEN, written, events).execute(
      new UpdateOrderCutoffSettingsCommand({ lateToleranceMinutes: 20 }, "staff_agent"),
    );

    expect(written.puts[0]?.lateToleranceMinutes).toBe(20);
    expect(written.puts[0]?.pickupReminderDelayMinutes).toBe(0);
    expect(events.traced[0]?.journalFact().payload).toMatchObject({
      lateToleranceMinutes: 20,
      previous: { lateToleranceMinutes: 15 },
    });
  });

  it.each([-1, 2.5])(
    "refuse un délai de relance de %s minute(s), sans rien écrire",
    async (minutes) => {
      const written = new Written();

      const refusal = handler(SAME_DAY_OPEN, written, new RecordingPublisher()).execute(
        new UpdateOrderCutoffSettingsCommand({ delayWarningDelayMinutes: minutes }, "staff_agent"),
      );

      await expect(refusal).rejects.toThrow(InvalidNudgeDelayError);
      expect(written.puts).toEqual([]);
    },
  );

  it("le jour même posé seul garde l'heure du réassort courante", async () => {
    const written = new Written();

    await handler(
      { ...SAME_DAY_OPEN, resupplyCutoffTime: "22:15" },
      written,
      new RecordingPublisher(),
    ).execute(new UpdateOrderCutoffSettingsCommand({ sameDayAllowed: false }, "staff_agent"));

    expect(written.puts[0]?.resupplyCutoffTime).toBe("22:15");
  });

  it("refuse une heure du réassort qui n'existe pas, sans rien écrire", async () => {
    const written = new Written();

    const refusal = handler(SAME_DAY_OPEN, written, new RecordingPublisher()).execute(
      new UpdateOrderCutoffSettingsCommand({ resupplyCutoffTime: "24:00" }, "staff_agent"),
    );

    await expect(refusal).rejects.toThrow(InvalidResupplyCutoffTimeError);
    expect(written.puts).toEqual([]);
  });

  it("reposer l'état courant n'écrit rien et ne journalise rien", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(SAME_DAY_OPEN, written, events).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayAllowed: true }, "staff_agent"),
    );

    expect(written.puts).toEqual([]);
    expect(events.factTypes()).toEqual([]);
  });

  it("un agent inconnu de l'annuaire est figé sans nom inventé", async () => {
    const written = new Written();

    await handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, new RecordingPublisher(), null).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayAllowed: true }, "staff_inconnu"),
    );

    expect(written.puts[0]?.author).toEqual({ staffUserId: "staff_inconnu", name: "", role: "" });
  });
});

/** Le circuit du jour J (lot L3, 2026-11-02) : ses réglages se posent sans effet sur le reste. */
describe("UpdateOrderCutoffSettingsHandler — le circuit du jour J", () => {
  it("pose les réglages du jour J sans toucher à l'interrupteur actuel, et les journalise", async () => {
    const written = new Written();
    const events = new RecordingPublisher();

    await handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, events).execute(
      new UpdateOrderCutoffSettingsCommand(
        {
          sameDayPublicAllowed: true,
          sameDayProAllowed: true,
          sameDayProOnline: true,
          sameDayProWithoutCredit: "payment_link",
          shelfHoldMinutes: 15,
        },
        "staff_agent",
      ),
    );

    expect(written.puts[0]).toMatchObject({
      sameDayAllowed: false,
      sameDayPublicAllowed: true,
      sameDayProAllowed: true,
      sameDayProOnline: true,
      sameDayProWithoutCredit: "payment_link",
      shelfHoldMinutes: 15,
    });
    expect(events.traced[0]?.journalFact().payload).toMatchObject({
      sameDayPublicAllowed: true,
      sameDayProWithoutCredit: "payment_link",
      shelfHoldMinutes: 15,
      previous: { ...JOUR_J_CLOSED, sameDayAllowed: false },
    });
  });

  it("ouvrir les particuliers n'ouvre pas l'interrupteur actuel, ni les pros", async () => {
    const written = new Written();

    await handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, new RecordingPublisher()).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayPublicAllowed: true }, "staff_agent"),
    );

    expect(written.puts[0]?.sameDayAllowed).toBe(false);
    expect(written.puts[0]?.sameDayProAllowed).toBe(false);
  });

  it.each([4, 121, 12.5])(
    "refuse une tenue du stock de %s minute(s), sans rien écrire ni journaliser",
    async (minutes) => {
      const written = new Written();
      const events = new RecordingPublisher();

      const refusal = handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, events).execute(
        new UpdateOrderCutoffSettingsCommand({ shelfHoldMinutes: minutes }, "staff_agent"),
      );

      await expect(refusal).rejects.toThrow(InvalidShelfHoldMinutesError);
      expect(written.puts).toEqual([]);
      expect(events.factTypes()).toEqual([]);
    },
  );

  it("reposer la même tenue n'écrit rien", async () => {
    const written = new Written();

    await handler(DEFAULT_ORDER_CUTOFF_SETTINGS, written, new RecordingPublisher()).execute(
      new UpdateOrderCutoffSettingsCommand({ shelfHoldMinutes: 30 }, "staff_agent"),
    );

    expect(written.puts).toEqual([]);
  });
});

describe("GetOrderCutoffSettingsHandler", () => {
  it("rend ce que le port lit — ligne absente comprise", async () => {
    await expect(
      new GetOrderCutoffSettingsHandler(new Current(DEFAULT_ORDER_CUTOFF_SETTINGS)).execute(),
    ).resolves.toEqual(DEFAULT_ORDER_CUTOFF_SETTINGS);
  });
});

describe("UpdateOrderCutoffSettingsHandler — la sélection du jour même", () => {
  const pose = async (
    sameDayPublicSelection: { operationKeys: string[]; skus: string[] } | null,
    current: OrderCutoffSettingsView = SAME_DAY_OPEN,
  ) => {
    const written = new Written();
    const events = new RecordingPublisher();
    await handler(current, written, events).execute(
      new UpdateOrderCutoffSettingsCommand({ sameDayPublicSelection }, "staff_agent"),
    );
    return { written, events };
  };

  it("la pose sans doublon, et la journalise avec l'ancienne", async () => {
    const { written, events } = await pose({
      operationKeys: ["galette", "galette"],
      skus: ["PAI-001-1"],
    });
    const selection = { operationKeys: ["galette"], skus: ["PAI-001-1"] };
    expect(written.puts[0]?.sameDayPublicSelection).toEqual(selection);
    expect(events.traced[0]?.journalFact().payload).toMatchObject({
      sameDayPublicSelection: selection,
      previous: { sameDayPublicSelection: null },
    });
  });

  it("refuse une sélection vide", async () => {
    await expect(pose({ operationKeys: [], skus: [] })).rejects.toMatchObject({
      code: "order_cutoff_settings.empty_same_day_selection",
    });
  });

  it.each([
    ["inconnue", { operationKeys: ["paques"], skus: [] }],
    ["réservée aux pros", { operationKeys: ["salon-pro"], skus: [] }],
    ["archivée", { operationKeys: ["noel"], skus: [] }],
    ["un article hors catalogue", { operationKeys: [], skus: ["XXX-001-1"] }],
  ])("refuse un ajout que les particuliers n'achètent pas : %s", async (_, selection) => {
    await expect(pose(selection)).rejects.toMatchObject({
      code: "order_cutoff_settings.unknown_same_day_selection",
    });
  });

  it("un article disparu du catalogue ne bloque pas le reste, et l'ordre ne compte pas", async () => {
    const current = {
      ...SAME_DAY_OPEN,
      sameDayPublicSelection: { operationKeys: ["noel"], skus: ["XXX-001-1"] },
    };
    const kept = await pose({ operationKeys: ["noel", "galette"], skus: ["XXX-001-1"] }, current);
    expect(kept.written.puts).toHaveLength(1);
    const same = await pose({ operationKeys: ["noel"], skus: ["XXX-001-1"] }, current);
    expect(same.written.puts).toHaveLength(0);
  });

  it("revient à tout le catalogue", async () => {
    const { written } = await pose(null, {
      ...SAME_DAY_OPEN,
      sameDayPublicSelection: { operationKeys: ["galette"], skus: [] },
    });
    expect(written.puts[0]?.sameDayPublicSelection).toBeNull();
  });
});
