import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  UndeliveredSheetReader,
  type UndeliveredSheetFacts,
} from "../../../domain/ports/undelivered-sheet.reader.js";
import { ScriptedBinDesk } from "../../__tests__/bin-desk-double.js";
import { PackingUndeliveredClosurePreview } from "../packing-undelivered-closure-preview.js";

/**
 * L'aperçu de l'annulation constatée au colisage (`plan-pointage-avant-facture.md`,
 * § 30, mineurs) : les questions du geste, sans verrou ni écriture, l'instant
 * de fermeture du bac, et ce que deviendrait la marchandise.
 *
 * Le jour de la feuille n'est comparé qu'à l'horloge FIXE du test.
 */

const DAY = "2030-03-12";
/** 10 h à Paris le jour de la feuille. */
const SAME_DAY = new FixedClock(new Date(Date.UTC(2030, 2, 12, 9)));
/** Le lendemain. */
const NEXT_DAY = new FixedClock(new Date(Date.UTC(2030, 2, 13, 9)));
const PACKED_AT = new Date(Date.UTC(2030, 2, 12, 7));

class FixedSheet extends UndeliveredSheetReader {
  constructor(private readonly facts: UndeliveredSheetFacts | null) {
    super();
  }

  factsOf(): Promise<UndeliveredSheetFacts | null> {
    return Promise.resolve(this.facts);
  }
}

class BinLoadedRefusal extends BusinessError {
  constructor() {
    super("delivery.bin_loaded", "Le bac est chargé dans le véhicule.");
  }
}

const LIVE: UndeliveredSheetFacts = {
  withdrawn: false,
  packedAt: null,
  listed: true,
  liveBinIds: ["bin_1"],
};

function preview(
  facts: UndeliveredSheetFacts | null,
  bins = new ScriptedBinDesk(),
  clock = SAME_DAY,
) {
  return { reader: new PackingUndeliveredClosurePreview(new FixedSheet(facts), bins, clock), bins };
}

const verdictOf = async (reader: PackingUndeliveredClosurePreview) =>
  (await reader.previewOf(DAY, "ord_1")).verdict;

describe("PackingUndeliveredClosurePreview", () => {
  it.each([
    ["aucune feuille", null],
    ["une feuille déjà retirée", { ...LIVE, withdrawn: true }],
    ["une feuille sans bac", { ...LIVE, liveBinIds: [] }],
  ])("%s → `closable`", async (_, facts) => {
    await expect(verdictOf(preview(facts).reader)).resolves.toBe("closable");
  });

  it("une feuille de l'ancien poste → `counted_sheet`", async () => {
    await expect(verdictOf(preview({ ...LIVE, listed: false }).reader)).resolves.toBe(
      "counted_sheet",
    );
  });

  it("un bac à portée de main → `closable`, demandé à la livraison sans rien écrire", async () => {
    const { reader, bins } = preview(LIVE);

    await expect(verdictOf(reader)).resolves.toBe("closable");
    expect(bins.checkedAtHand).toEqual([{ orderId: "ord_1", binIds: ["bin_1"] }]);
    expect(bins.voided).toEqual([]);
  });

  it("un bac déjà annulé chez la livraison ne compte pas", async () => {
    const bins = new ScriptedBinDesk();
    bins.dead.add("bin_1");
    bins.refusal = new BinLoadedRefusal();

    await expect(verdictOf(preview(LIVE, bins).reader)).resolves.toBe("closable");
  });

  it("un bac chargé, ou une tournée partie → `delivery_bin_loaded`", async () => {
    const bins = new ScriptedBinDesk();
    bins.refusal = new BinLoadedRefusal();

    await expect(verdictOf(preview(LIVE, bins).reader)).resolves.toBe("delivery_bin_loaded");
  });

  it("dit l'instant de fermeture du bac", async () => {
    const { reader } = preview({ ...LIVE, packedAt: PACKED_AT, liveBinIds: [] });

    await expect(reader.previewOf(DAY, "ord_1")).resolves.toEqual({
      verdict: "closable",
      packedAt: PACKED_AT,
      goods: "returned_to_stock",
    });
  });

  it.each([
    ["le jour même, une feuille", LIVE, SAME_DAY, "returned_to_stock"],
    ["le jour même, sans feuille", null, SAME_DAY, "returned_to_stock"],
    ["un jour passé, une feuille fermée", { ...LIVE, packedAt: PACKED_AT }, NEXT_DAY, "set_aside"],
    ["un jour passé, sans feuille", null, NEXT_DAY, "set_aside"],
  ] as const)("%s → `goods` = %s", async (_, facts, clock, goods) => {
    const { reader } = preview(facts, new ScriptedBinDesk(), clock);

    await expect(reader.previewOf(DAY, "ord_1")).resolves.toMatchObject({ goods });
  });
});
