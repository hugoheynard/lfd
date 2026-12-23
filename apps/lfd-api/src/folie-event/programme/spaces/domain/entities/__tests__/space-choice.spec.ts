import { StaleVersionError } from "../../../../shared/domain/programme-errors.js";
import {
  NothingToFollowError,
  SpaceNotSelectableError,
  TooManySpacesError,
} from "../../errors/space-errors.js";
import { SpaceChoice, effectiveSpaces } from "../space-choice.js";

const HOLDER = { type: "event", id: "e1" } as const;
const GROUND = { id: "ground", archived: false };
const BAR = { id: "bar", archived: false };
const OLD = { id: "old", archived: true };
const OFFERED = [GROUND, BAR, OLD];
const fresh = () => SpaceChoice.none(HOLDER, "arcs");

describe("choisir où se tient un événement", () => {
  it("retient les espaces du lieu, une fois chacun ; rejoué, rien ne change", () => {
    const choice = fresh();
    expect(choice.choose(["ground", "bar", "ground"], OFFERED, 0, "Fondance")).toBe(true);
    expect(choice.toPersistence()).toMatchObject({ spaceIds: ["bar", "ground"], version: 1 });
    expect(choice.choose(["bar", "ground"], OFFERED, 0, "Fondance")).toBe(false);
  });

  it("refuse un espace d'un autre lieu, un archivé, et une fiche dépassée", () => {
    expect(() => fresh().choose(["ailleurs"], OFFERED, 0, "x")).toThrow(SpaceNotSelectableError);
    expect(() => fresh().choose(["old"], OFFERED, 0, "x")).toThrow(SpaceNotSelectableError);
    expect(() => fresh().choose(["bar"], OFFERED, 3, "x")).toThrow(StaleVersionError);
    const many = Array.from({ length: 21 }, (_, i) => ({ id: `s${String(i)}`, archived: false }));
    expect(() =>
      fresh().choose(
        many.map(({ id }) => id),
        many,
        0,
        "x",
      ),
    ).toThrow(TooManySpacesError);
  });

  it("garde un espace archivé déjà choisi", () => {
    const row = { holder: HOLDER, legalEntityId: "arcs", spaceIds: ["old"], version: 1 };
    expect(SpaceChoice.rehydrate(row).choose(["old", "bar"], OFFERED, 1, "x")).toBe(true);
  });

  it("une date peut suivre de nouveau son événement récurrent, un événement seul non", () => {
    const row = { holder: HOLDER, legalEntityId: "arcs", spaceIds: ["bar"], version: 1 };
    const choice = SpaceChoice.rehydrate(row);
    expect(() => choice.follow(false, 1, "x")).toThrow(NothingToFollowError);
    expect(choice.follow(true, 1, "x")).toBe(true);
    expect(choice.toPersistence()).toMatchObject({ spaceIds: null, version: 2 });
  });
});

describe("où il se tient vraiment", () => {
  it("son choix, sinon celui du récurrent ; « nulle part » est un choix", () => {
    expect(effectiveSpaces(["bar"], ["ground"], OFFERED)).toEqual([BAR]);
    expect(effectiveSpaces(null, ["ground"], OFFERED)).toEqual([GROUND]);
    expect(effectiveSpaces([], ["ground"], OFFERED)).toEqual([]);
    expect(effectiveSpaces(null, null, OFFERED)).toEqual([]);
  });

  it("un espace de l'ancien lieu ne compte plus", () => {
    expect(effectiveSpaces(["ground"], null, [{ id: "ailleurs" }])).toEqual([]);
  });
});
