import { cursorText, readCursor } from "../event-cursor.js";

describe("Le curseur de la liste des événements", () => {
  it("se relit tel qu'il a été écrit, avec ou sans date", () => {
    for (const cursor of [
      { at: new Date(1_798_700_400_000), id: "ev_1" },
      { at: null, id: "01J_ABC" },
    ]) {
      expect(readCursor(cursorText(cursor))).toEqual(cursor);
    }
  });

  it("autre chose qu'un curseur se refuse", () => {
    for (const text of ["", "ev", "demain_ev_1", "123_", "-5_ev"]) {
      expect(readCursor(text)).toBeNull();
    }
  });
});
