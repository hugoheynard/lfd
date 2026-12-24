import type { SeatingRoomView } from "@lfd/backoffice-contracts";

import { setupLabel, spaceShelves } from "../library";

const ROOM: SeatingRoomView = {
  id: "room_1",
  place: { type: "venue", id: "v" },
  name: "Folie Ground",
  maxAttendance: null,
  widthCm: 1200,
  lengthCm: 850,
  doors: [],
  partitions: [],
  blocks: [],
  setups: [{ id: "room_1", name: "Mise en place de base", tables: [] }],
  archived: false,
  version: 1,
};

describe("la bibliothèque des espaces", () => {
  it("donne une entrée par mise en place, puis « sans table »", () => {
    const [shelf] = spaceShelves([ROOM]);
    expect(shelf?.size).toBe("12 × 8,5 m");
    expect(shelf?.items.map(({ label, setupId }) => [label, setupId])).toEqual([
      ["Mise en place de base", "room_1"],
      ["Sans table", null],
    ]);
  });

  it("une mise en place au même identifiant que son espace garde sa propre clé", () => {
    const keys = spaceShelves([ROOM]).flatMap(({ items }) => items.map(({ key }) => key));
    expect(new Set(keys).size).toBe(2);
  });

  it("dit ses places", () => {
    expect(setupLabel({ id: "a", name: "Cabaret", tables: [] })).toBe("Cabaret — 0 place");
  });
});
