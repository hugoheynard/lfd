import { OnlineChangesClosedError } from "../errors/guest-errors.js";
import { assertStillOpen, onlineWindow } from "../online-window.js";
import { PUBLIC_ANSWERS_OPEN } from "../public-answers.js";

const HOUR_MS = 3_600_000;
const NOW = new Date();
const startingIn = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);

describe("la date limite des clients", () => {
  it("ferme à l'heure dite, pas avant", () => {
    expect(onlineWindow(startingIn(49), 48, NOW)).toEqual({ open: true, closesAt: startingIn(1) });
    const closed = onlineWindow(startingIn(48), 48, NOW);
    expect(closed.open).toBe(false);
    expect(() => {
      assertStillOpen(closed);
    }).toThrow(OnlineChangesClosedError);
  });

  /** 🔴 L'ouvrir est une décision, après l'avis d'un juriste : ce test la rend visible. */
  it("les allergies ne se déclarent pas en ligne", () => {
    expect(PUBLIC_ANSWERS_OPEN).toBe(false);
  });
});
