import {
  ArchivedTableModelError,
  InvalidTableModelError,
  InvalidTableModelNameError,
} from "../../errors/table-model-errors.js";
import { StaleSeatingVersionError } from "../../../../shared/domain/layout-errors.js";
import { TableModel, type TableModelDescription } from "../table-model.js";

const IDENTITY = { id: "m1", place: { type: "venue", id: "v1" } };
const BANQUET: TableModelDescription = {
  name: "Banquet",
  stock: 12,
  shape: "rectangle",
  widthCm: 240,
  lengthCm: 80,
  seats: 8,
  arrangement: "facing",
};
const NOW = new Date(0);

describe("TableModel", () => {
  it("naît en service, son nom nettoyé", () => {
    const model = TableModel.add(IDENTITY, { ...BANQUET, name: "  Banquet " });
    expect(model.toPersistence()).toEqual({
      ...IDENTITY,
      ...BANQUET,
      archivedAt: null,
      version: 1,
    });
  });

  it.each([
    [{ name: " " }, InvalidTableModelNameError],
    [{ seats: 0 }, InvalidTableModelError],
    [{ stock: -1 }, InvalidTableModelError],
    [{ stock: 2.5 }, InvalidTableModelError],
    [{ widthCm: 10 }, InvalidTableModelError],
    [{ shape: "round", lengthCm: 240 }, InvalidTableModelError],
    [{ shape: "round", lengthCm: 80 }, InvalidTableModelError],
  ] as const)("refuse %j", (over, error) => {
    expect(() => TableModel.add(IDENTITY, { ...BANQUET, ...over })).toThrow(error);
  });

  it("corrigé à l'identique, rien ne change ; sur une fiche dépassée, il refuse", () => {
    const model = TableModel.add(IDENTITY, BANQUET);
    expect(model.correct(BANQUET, 7)).toBe(false);
    expect(() => model.correct({ ...BANQUET, seats: 6 }, 7)).toThrow(StaleSeatingVersionError);
    expect(model.correct({ ...BANQUET, seats: 6 }, 1)).toBe(true);
    expect(model.toPersistence()).toMatchObject({ seats: 6, version: 2 });
  });

  it("archivé, il ne se corrige plus avant d'être remis en service", () => {
    const model = TableModel.add(IDENTITY, BANQUET);
    expect(model.archive(NOW, 1)).toBe(true);
    expect(model.archive(NOW, 1)).toBe(false);
    expect(() => model.correct({ ...BANQUET, seats: 6 }, 2)).toThrow(ArchivedTableModelError);
    expect(model.restoreToService(2)).toBe(true);
    expect(model.correct({ ...BANQUET, seats: 6 }, 3)).toBe(true);
  });
});
