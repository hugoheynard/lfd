import { spaceFit } from "../space-fit.js";

const spaces = (...rooms: readonly (number | null)[]) =>
  rooms.map((maxAttendance) => ({ maxAttendance }));

describe("spaceFit", () => {
  it.each([
    [140, spaces(140), "fits"],
    [141, spaces(140), "short"],
    [230, spaces(140, 90), "fits"],
    [0, spaces(), "unassigned"],
    [500, spaces(140, null), "unknown"],
    [500, undefined, "unknown"],
  ] as const)("%i billets dans %j : %s", (sold, held, fit) => {
    expect(spaceFit(sold, held)).toBe(fit);
  });
});
