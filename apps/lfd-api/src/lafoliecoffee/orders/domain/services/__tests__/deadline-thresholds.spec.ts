import {
  type DeadlineOrder,
  deadlineThresholds,
  destinationDueAt,
  dueClockOf,
  type ProductionMargins,
} from "../deadline-thresholds.js";

const MARGINS: ProductionMargins = { deliveryMinutes: 50, pickupMinutes: 20 };

function order(
  fulfillmentMethod: DeadlineOrder["fulfillmentMethod"],
  window: DeadlineOrder["window"],
  lines: Readonly<Record<string, number>>,
): DeadlineOrder {
  return {
    fulfillmentMethod,
    window,
    lines: Object.entries(lines).map(([sku, quantity]) => ({
      sku,
      productName: `Produit ${sku}`,
      quantity,
    })),
  };
}

const before = (end: string) => ({ start: null, end });

describe("deadlineThresholds — les options", () => {
  it("additionne les options de chaque échéance, sans changer les quantités", () => {
    const sliced = (quantity: number) => ({
      groupName: "Tranchage",
      choiceLabel: "tranché",
      quantity,
    });
    const cut = (end: string, quantity: number, count: number): DeadlineOrder => ({
      fulfillmentMethod: "delivery",
      window: before(end),
      lines: [{ sku: "CAM", productName: "Campagne", quantity, options: [sliced(count)] }],
    });

    const [line] = deadlineThresholds(
      [
        cut("06:00", 4, 2),
        cut("06:00", 6, 3),
        order("delivery", before("06:00"), { CAM: 1 }),
        order("delivery", before("08:00"), { CAM: 5 }),
      ],
      MARGINS,
    );

    expect(line?.thresholds).toEqual([
      { kind: "deadline", before: "05:10", quantity: 11, cumulative: 11, options: [sliced(5)] },
      { kind: "deadline", before: "07:10", quantity: 5, cumulative: 16 },
    ]);
  });
});

describe("deadlineThresholds — le compte à rebours par échéance", () => {
  it("cumule les seuils d'un SKU dans l'ordre des heures, quel que soit l'ordre des commandes", () => {
    const result = deadlineThresholds(
      [
        order("delivery", before("11:20"), { BAG: 25 }),
        order("delivery", before("05:30"), { BAG: 120 }),
        order("delivery", before("09:00"), { BAG: 60 }),
      ],
      MARGINS,
    );

    expect(result).toEqual([
      {
        sku: "BAG",
        productName: "Produit BAG",
        total: 205,
        thresholds: [
          { kind: "deadline", before: "04:40", quantity: 120, cumulative: 120 },
          { kind: "deadline", before: "08:10", quantity: 60, cumulative: 180 },
          { kind: "deadline", before: "10:30", quantity: 25, cumulative: 205 },
        ],
      },
    ]);
  });

  it("fusionne deux commandes qui tombent à la même heure en un seul seuil", () => {
    const [bag] = deadlineThresholds(
      [
        order("delivery", before("07:00"), { BAG: 10 }),
        order("delivery", before("07:00"), { BAG: 5 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds).toEqual([
      { kind: "deadline", before: "06:10", quantity: 15, cumulative: 15 },
    ]);
  });

  it("fusionne une livraison et un retrait qui, marges retranchées, tombent à la même heure", () => {
    const [bag] = deadlineThresholds(
      [
        order("delivery", before("07:00"), { BAG: 10 }),
        order("pickup", before("06:30"), { BAG: 4 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds).toEqual([
      { kind: "deadline", before: "06:10", quantity: 14, cumulative: 14 },
    ]);
  });

  it("retranche la marge de son mode : retrait et livraison à la même échéance se séparent", () => {
    const [bag] = deadlineThresholds(
      [
        order("pickup", before("08:00"), { BAG: 3 }),
        order("delivery", before("08:00"), { BAG: 7 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds.map((t) => [t.before, t.quantity, t.cumulative])).toEqual([
      ["07:10", 7, 7],
      ["07:40", 3, 10],
    ]);
  });

  it("prend le DÉBUT d'un créneau comme échéance, et la fin seulement sans début", () => {
    const [bag] = deadlineThresholds(
      [
        order("pickup", { start: "10:00", end: "12:00" }, { BAG: 2 }),
        order("pickup", before("12:00"), { BAG: 1 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds.map((t) => t.before)).toEqual(["09:40", "11:40"]);
  });

  it("met les commandes sans échéance dans un dernier seuil, signalé et cumulé", () => {
    const [bag] = deadlineThresholds(
      [
        order("pickup", null, { BAG: 4 }),
        order("delivery", before("06:00"), { BAG: 10 }),
        order("delivery", null, { BAG: 1 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds).toEqual([
      { kind: "deadline", before: "05:10", quantity: 10, cumulative: 10 },
      { kind: "undated", before: null, quantity: 5, cumulative: 15 },
    ]);
    expect(bag?.total).toBe(15);
  });

  it("ramène à 00:00 une échéance que la marge ferait tomber la veille", () => {
    const [bag] = deadlineThresholds(
      [
        order("delivery", before("00:30"), { BAG: 6 }),
        order("delivery", before("00:50"), { BAG: 2 }),
      ],
      MARGINS,
    );

    expect(bag?.thresholds).toEqual([
      { kind: "deadline", before: "00:00", quantity: 8, cumulative: 8 },
    ]);
  });

  it("tient une échéance juste avant minuit, et une marge nulle", () => {
    const [bag] = deadlineThresholds([order("pickup", before("23:59"), { BAG: 1 })], {
      deliveryMinutes: 0,
      pickupMinutes: 0,
    });

    expect(bag?.thresholds.map((t) => t.before)).toEqual(["23:59"]);
  });

  it("sépare les SKU, triés par code, et somme les lignes d'un même SKU", () => {
    const result = deadlineThresholds(
      [order("delivery", before("07:00"), { CRO: 3, BAG: 2 }), order("pickup", null, { CRO: 1 })],
      MARGINS,
    );

    expect(result.map((item) => [item.sku, item.total])).toEqual([
      ["BAG", 2],
      ["CRO", 4],
    ]);
  });

  /** Une marge non réglée compte pour zéro (Hugo, 2026-10-28) : plus de seuil « la journée ». */
  describe("une marge non réglée compte pour zéro", () => {
    it.each<[string, ProductionMargins, string]>([
      ["aucune", { deliveryMinutes: null, pickupMinutes: null }, "05:30"],
      ["seule la livraison", { deliveryMinutes: 50, pickupMinutes: null }, "04:40"],
      ["seul le retrait", { deliveryMinutes: null, pickupMinutes: 20 }, "05:30"],
    ])("%s", (_label, margins, deliveryBefore) => {
      const [bag] = deadlineThresholds(
        [order("delivery", before("05:30"), { BAG: 120 }), order("pickup", null, { BAG: 5 })],
        margins,
      );

      expect(bag?.thresholds).toEqual([
        { kind: "deadline", before: deliveryBefore, quantity: 120, cumulative: 120 },
        { kind: "undated", before: null, quantity: 5, cumulative: 125 },
      ]);
    });
  });

  it("une journée sans commande ne rend rien", () => {
    expect(deadlineThresholds([], MARGINS)).toEqual([]);
  });

  it("une journée sans aucune échéance ne rend que le seuil signalé", () => {
    const [bag] = deadlineThresholds([order("pickup", null, { BAG: 3 })], MARGINS);

    expect(bag?.thresholds).toEqual([
      { kind: "undated", before: null, quantity: 3, cumulative: 3 },
    ]);
  });
});

describe("dueClockOf — l'heure d'échéance remise au fournil (colisage, §13)", () => {
  it("le début du créneau s'il y en a un", () => {
    expect(dueClockOf({ start: "06:00", end: "08:00" })).toBe("06:00");
  });

  it("sinon la fin de l'échéance", () => {
    expect(dueClockOf({ start: null, end: "09:30" })).toBe("09:30");
  });
});

describe("deadlineThresholds — le site qui remet (plan des sites, T0)", () => {
  const pickupAt = (site: DeadlineOrder["site"]): DeadlineOrder => ({
    ...order("pickup", { start: "08:00", end: "09:00" }, { BAG: 10 }),
    ...(site === undefined ? {} : { site }),
  });
  const firstBefore = (orders: readonly DeadlineOrder[], margins = MARGINS) =>
    deadlineThresholds(orders, margins)[0]?.thresholds[0];

  it("un site sur place à mise en place nulle ne change rien", () => {
    expect(firstBefore([pickupAt({ supply: "on_site", counterSetupMinutes: 0 })])).toEqual(
      firstBefore([pickupAt(undefined)]),
    );
    expect(firstBefore([pickupAt(undefined)])?.before).toBe("07:40");
  });

  it("la mise en place s'ajoute à la marge de retrait", () => {
    expect(firstBefore([pickupAt({ supply: "on_site", counterSetupMinutes: 15 })])?.before).toBe(
      "07:25",
    );
  });

  it("un site servi par transfert : départ requis moins la marge de livraison", () => {
    expect(
      firstBefore([pickupAt({ supply: "transfer", requiredBy: "06:20", arrivalBy: "07:20" })])
        ?.before,
    ).toBe("05:30");
  });

  it("un transfert sans départ calculable passe en « sans heure »", () => {
    expect(
      firstBefore([pickupAt({ supply: "transfer", requiredBy: null, arrivalBy: null })])?.kind,
    ).toBe("undated");
  });

  it("une marge de retrait non réglée ne retient pas le transfert : sa marge de livraison s'applique", () => {
    const threshold = firstBefore(
      [pickupAt({ supply: "transfer", requiredBy: "06:20", arrivalBy: "07:20" })],
      {
        deliveryMinutes: 50,
        pickupMinutes: null,
      },
    );
    expect(threshold).toMatchObject({ kind: "deadline", before: "05:30" });
  });
});

describe("destinationDueAt — l'heure où la marchandise doit être à destination (T0)", () => {
  const WINDOW = { start: "08:00", end: "09:00" } as const;
  const lines = [{ sku: "BAG", productName: "Baguette", quantity: 1 }];

  it("une livraison garde la fenêtre du client, quel que soit un site", () => {
    expect(
      destinationDueAt({
        fulfillmentMethod: "delivery",
        window: WINDOW,
        lines,
        site: { supply: "on_site", counterSetupMinutes: 30 },
      }),
    ).toBe("08:00");
  });

  it("un retrait sans site résolu (commande d'avant S2) garde la fenêtre", () => {
    expect(destinationDueAt({ fulfillmentMethod: "pickup", window: WINDOW, lines })).toBe("08:00");
  });

  it("un retrait sur place : la fenêtre moins la mise en place", () => {
    expect(
      destinationDueAt({
        fulfillmentMethod: "pickup",
        window: WINDOW,
        lines,
        site: { supply: "on_site", counterSetupMinutes: 15 },
      }),
    ).toBe("07:45");
  });

  it("une mise en place qui passerait minuit est ramenée à 00:00", () => {
    expect(
      destinationDueAt({
        fulfillmentMethod: "pickup",
        window: { start: "00:10", end: "01:00" },
        lines,
        site: { supply: "on_site", counterSetupMinutes: 30 },
      }),
    ).toBe("00:00");
  });

  it("un retrait par transfert : l'arrivée requise au site, pas la fenêtre du client", () => {
    expect(
      destinationDueAt({
        fulfillmentMethod: "pickup",
        window: WINDOW,
        lines,
        site: { supply: "transfer", requiredBy: "06:20", arrivalBy: "07:20" },
      }),
    ).toBe("07:20");
  });

  it("un transfert incalculable n'a pas d'heure, même avec une fenêtre", () => {
    expect(
      destinationDueAt({
        fulfillmentMethod: "pickup",
        window: WINDOW,
        lines,
        site: { supply: "transfer", requiredBy: null, arrivalBy: null },
      }),
    ).toBeNull();
  });

  it("sans fenêtre ni transfert : aucune heure", () => {
    expect(destinationDueAt({ fulfillmentMethod: "pickup", window: null, lines })).toBeNull();
  });
});
