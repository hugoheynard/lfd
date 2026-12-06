import type { LateFeeAdjustment, OrderCutoffView } from "@lfd/contracts";

import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import { JudgingOrderDeadline } from "../../application/deadline/judging-order-deadline.service.js";
import type {
  ItemOrderLimit,
  WaiverAvailable,
} from "../../domain/deadline/order-deadline-verdict.js";
import {
  ItemOrderLimitsReader,
  LateFeeSettingReader,
  OpenWaiverReader,
} from "../../domain/deadline/ports/deadline-sources.js";
import { OrderCutoffsInForce } from "../../domain/order-cutoffs-in-force.js";
import { CommercePlannedDayClosures } from "../planned-day-closures.reader.js";

/**
 * Dates **absolues, l'exception écrite** : la fermeture ne dépend pas de
 * l'horloge (elle se calcule du jour servi), et l'instant de la question est
 * un paramètre. Le 12 août 2026 est en heure d'été : « la veille à 18 h »
 * tombe le 11 à `16:00Z`.
 */
const DAY = "2026-08-12";
const AT = new Date("2026-08-11T09:00:00.000Z");

const GENERAL: OrderCutoffView = {
  id: "general",
  pickupAddressId: null,
  pickupLabel: null,
  weekday: null,
  daysBefore: 1,
  time: "18:00",
  graceMinutes: 30,
};

class Rules extends OrderCutoffsInForce {
  constructor(private readonly rules: readonly OrderCutoffView[]) {
    super();
  }
  list(): Promise<readonly OrderCutoffView[]> {
    return Promise.resolve(this.rules);
  }
}

class NoItemLimits extends ItemOrderLimitsReader {
  limitsOf(): Promise<ReadonlyMap<string, ItemOrderLimit | null>> {
    return Promise.resolve(new Map());
  }
}

class NoWaiver extends OpenWaiverReader {
  openFor(): Promise<WaiverAvailable | null> {
    return Promise.resolve(null);
  }
}

class NoFee extends LateFeeSettingReader {
  current(): Promise<LateFeeAdjustment | null> {
    return Promise.resolve(null);
  }
}

const closuresWith = (rules: readonly OrderCutoffView[]) =>
  new CommercePlannedDayClosures(
    new JudgingOrderDeadline(new Rules(rules), new NoItemLimits(), new NoWaiver(), new NoFee()),
    new FixedClock(AT),
  );

describe("CommercePlannedDayClosures — la fermeture générale d'un jour, pour le planificateur", () => {
  it("rend l'heure limite que la boutique oppose à un panier pour ce jour", async () => {
    const shop = await new JudgingOrderDeadline(
      new Rules([GENERAL]),
      new NoItemLimits(),
      new NoWaiver(),
      new NoFee(),
    ).verdict({
      skus: ["CRO-01"],
      serviceDay: DAY,
      at: AT,
      asker: {
        audience: "pro",
        companyId: "chalet",
        waiver: "ignore",
        exceedItemLimits: false,
        itemLimitFloor: "general_rule_open",
      },
    });
    const closures = await closuresWith([GENERAL]).closuresOf([DAY]);
    expect(closures.get(DAY)).toEqual(new Date("2026-08-11T16:00:00.000Z"));
    expect(closures.get(DAY)).toEqual(shop.lines.get("CRO-01")?.limit);
  });

  it("la limite, jamais la fin du rattrapage", async () => {
    const closures = await closuresWith([GENERAL]).closuresOf([DAY]);
    expect(closures.get(DAY)).not.toEqual(new Date("2026-08-11T16:30:00.000Z"));
  });

  it("sans règle générale, rien à opposer : null", async () => {
    expect((await closuresWith([]).closuresOf([DAY])).get(DAY)).toBeNull();
  });

  it("une réponse par jour demandé", async () => {
    const closures = await closuresWith([GENERAL]).closuresOf([DAY, "2026-08-13"]);
    expect([...closures.keys()]).toEqual([DAY, "2026-08-13"]);
  });
});
