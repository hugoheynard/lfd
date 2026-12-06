import { JOURNAL_FACTS } from "@lfd/backoffice-contracts/journal-facts";

import {
  bagged,
  binContainer,
  BinLoadedRefusal,
  DAY,
  NEXT_DAY,
  NOW,
  sealed,
  setup,
  sheetRow,
  STAFF,
} from "./undelivered-desk-scene.js";

/**
 * **La feuille d'une commande qui ne partira jamais** —
 * `PackingSheetWithdrawalDesk.closeUndelivered`
 * (`le-pointage-et-les-rattrapages.md` S2, révisé avec Hugo le
 * 2026-11-29) : la marchandise revient à la réserve d'un jour d'aujourd'hui
 * ou à venir, et se met de côté pour un jour passé.
 *
 * Le jour de la feuille n'est comparé qu'à l'horloge FIXE du test, jamais au
 * mur : `SAME_DAY` et `NEXT_DAY` sont posés de part et d'autre de `DAY`.
 */

describe("PackingSheetWithdrawalDesk.closeUndelivered — le jour de service aujourd'hui", () => {
  it("feuille ouverte : sacs annulés, lignes RENDUES à la réserve", async () => {
    const context = setup();
    context.sheets.put(sheetRow());
    await bagged(context, 4);

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "withdrawn",
    );

    expect(context.stocks.packedOf(DAY, "CRO")).toBe(0);
    expect(context.stocks.missingOf(DAY, "CRO")).toBe(0);
    expect(context.sheets.of(DAY, "ord_1")?.withdrawnAt).toBe(NOW);
  });

  it("feuille FERMÉE : elle sort, et ses pièces reviennent au libre de la réserve", async () => {
    const context = setup();
    context.sheets.put(sheetRow());
    await bagged(context, 6);
    sealed(context);

    await context.desk.closeUndelivered(DAY, "ord_1", "staff_obs");

    expect(context.stocks.packedOf(DAY, "CRO")).toBe(0);
    expect(context.stocks.missingOf(DAY, "CRO")).toBe(0);
    const row = context.sheets.of(DAY, "ord_1");
    expect(row?.withdrawnAt).toBe(NOW);
    expect(row?.packed).toBeNull();
    expect(row?.containerList.map((container) => container.voided)).toEqual([
      { at: NOW, by: "staff_obs" },
    ]);
    expect(context.events.factTypes()).toContain("packing_container.voided");
  });

  it("le fait part marqué `undelivered`, AVEC les lignes rendues", async () => {
    const context = setup();
    context.sheets.put(sheetRow());
    await bagged(context, 4);

    await context.desk.closeUndelivered(DAY, "ord_1", "staff_obs");

    expect(context.durable.of("packing.sheet_withdrawn")).toEqual([
      {
        type: "packing.sheet_withdrawn",
        key: `packing.sheet_withdrawn:${DAY}:ord_1`,
        payload: {
          serviceDay: DAY,
          orderId: "ord_1",
          rank: 1,
          reference: "ORD-0001",
          withdrawnAt: NOW.toISOString(),
          released: [{ sku: "CRO", productName: "Croissant", quantity: 4 }],
          undelivered: true,
        },
      },
    ]);
    const journaled = context.events.traced.map((event) => event.journalFact()).at(-1)?.payload;
    expect(journaled).toEqual({
      subjectLabel: "ORD-0001",
      serviceDay: DAY,
      released: [{ sku: "CRO", productName: "Croissant", quantity: 4 }],
      undelivered: true,
    });
    // Le contrat du journal admet la clé : une charge refusée serait une ligne illisible.
    expect(JOURNAL_FACTS["packing_sheet.withdrawn"].payload.safeParse(journaled).success).toBe(
      true,
    );
  });
});

describe("PackingSheetWithdrawalDesk.closeUndelivered — le jour de service passé", () => {
  /** Les pièces mises au bac le jour même, la commande constatée le lendemain. */
  async function bookedTheDayBefore(seal: boolean) {
    const before = setup();
    before.sheets.put(sheetRow());
    await bagged(before, 6);
    if (seal) {
      sealed(before);
    }
    const after = setup(NEXT_DAY);
    after.sheets.put(before.sheets.of(DAY, "ord_1") ?? sheetRow());
    await after.stocks.save(await before.stocks.lock(DAY, "CRO"));
    return after;
  }

  it("feuille FERMÉE : ses pièces passent au manquant, rien n'est rendu", async () => {
    const context = await bookedTheDayBefore(true);

    await context.desk.closeUndelivered(DAY, "ord_1", "staff_obs");

    expect(context.stocks.packedOf(DAY, "CRO")).toBe(0);
    expect(context.stocks.missingOf(DAY, "CRO")).toBe(6);
    expect(context.sheets.of(DAY, "ord_1")?.withdrawnAt).toBe(NEXT_DAY);
    expect(context.durable.of("packing.sheet_withdrawn")[0]?.payload["released"]).toEqual([]);
  });

  it("feuille ouverte : rien n'est rendu non plus", async () => {
    const context = await bookedTheDayBefore(false);

    await context.desk.closeUndelivered(DAY, "ord_1", "staff_obs");

    expect(context.stocks.missingOf(DAY, "CRO")).toBe(6);
    expect(context.durable.of("packing.sheet_withdrawn")[0]?.payload).toMatchObject({
      released: [],
      undelivered: true,
    });
  });
});

describe("PackingSheetWithdrawalDesk.closeUndelivered — les refus et les rejeux", () => {
  it("un bac de livraison à portée de main est annulé chez la livraison, puis la feuille sort", async () => {
    const context = setup();
    context.sheets.put(sheetRow({ containerList: [binContainer] }));

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "withdrawn",
    );

    expect(context.binDesk.checkedAtHand).toEqual([{ orderId: "ord_1", binIds: ["bin_1"] }]);
    expect(context.binDesk.voided).toEqual(["bin_1"]);
    expect(context.sheets.of(DAY, "ord_1")?.withdrawnAt).toBe(NOW);
  });

  it("un bac chargé, ou sa tournée partie : `delivery_bin_loaded`, et rien n'est écrit", async () => {
    const context = setup();
    context.sheets.put(sheetRow({ containerList: [binContainer] }));
    context.binDesk.refusal = new BinLoadedRefusal();

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "delivery_bin_loaded",
    );

    expect(context.binDesk.voided).toEqual([]);
    expect(context.sheets.of(DAY, "ord_1")?.withdrawnAt).toBeUndefined();
    expect(context.durable.facts).toEqual([]);
  });

  it("une panne de la livraison n'est pas un refus : elle remonte", async () => {
    const context = setup();
    context.sheets.put(sheetRow({ containerList: [binContainer] }));
    context.binDesk.refusal = new RangeError("la base de la livraison est tombée");

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).rejects.toThrow(
      RangeError,
    );
  });

  it("une feuille de l'ancien poste : `counted_sheet`, et rien n'est écrit", async () => {
    const context = setup();
    context.sheets.put(sheetRow({ containerMode: "counted", packed: { at: NOW, by: STAFF } }));

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "counted_sheet",
    );
    expect(context.sheets.of(DAY, "ord_1")?.withdrawnAt).toBeUndefined();
    expect(context.durable.facts).toEqual([]);
  });

  it("pas encore de feuille : la pierre tombale, et son fait marqué `undelivered`", async () => {
    const context = setup();

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "withdrawn",
    );

    expect(context.tombstones.laid).toHaveLength(1);
    expect(context.durable.of("packing.sheet_withdrawn")[0]?.payload["undelivered"]).toBe(true);
  });

  it("une feuille déjà retirée : rien de plus", async () => {
    const context = setup();
    context.sheets.put(sheetRow({ withdrawnAt: NOW }));

    await expect(context.desk.closeUndelivered(DAY, "ord_1", "staff_obs")).resolves.toBe(
      "withdrawn",
    );
    expect(context.durable.facts).toEqual([]);
  });
});
