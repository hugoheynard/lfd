import type { TableLayout } from "../table-layout.js";

/** Une table ronde de 8 places, au milieu d'une salle de 10 m sur 10 m. */
export function table(over: Partial<TableLayout> = {}): TableLayout {
  return {
    number: 7,
    shape: "round",
    xCm: 500,
    yCm: 500,
    widthCm: 180,
    lengthCm: 180,
    rotationDeg: 0,
    seats: 8,
    arrangement: "around",
    sections: [],
    closedSeats: [],
    modelId: null,
    ...over,
  };
}

export const FLOOR = { widthCm: 1_000, lengthCm: 1_000 };
