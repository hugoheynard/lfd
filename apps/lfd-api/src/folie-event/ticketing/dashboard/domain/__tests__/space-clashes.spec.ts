import { clashingSessions, type PlacedSession } from "../space-clashes.js";

/** Les heures sont le sujet : elles ne se comparent qu'entre elles. */
const session = (
  sessionId: string,
  from: number,
  to: number,
  over: Partial<PlacedSession> = {},
): PlacedSession => ({
  sessionId,
  eventId: `event-${sessionId}`,
  startsAt: new Date(from),
  endsAt: new Date(to),
  cancelled: false,
  spaceIds: ["ground"],
  ...over,
});
const clashes = (...sessions: PlacedSession[]) => [...clashingSessions(sessions)];

describe("deux soirées au même endroit", () => {
  it("se gênent quand leurs heures se croisent, toutes les deux signalées", () => {
    expect(clashes(session("a", 1, 5), session("b", 4, 8))).toEqual(["a", "b"]);
  });

  it("pas quand l'une finit au moment où l'autre commence", () => {
    expect(clashes(session("a", 1, 5), session("b", 5, 8))).toEqual([]);
  });

  it("ni dans deux espaces, ni avec une annulée, ni entre séances d'un même événement", () => {
    expect(clashes(session("a", 1, 5), session("b", 1, 5, { spaceIds: ["bar"] }))).toEqual([]);
    expect(clashes(session("a", 1, 5), session("b", 1, 5, { cancelled: true }))).toEqual([]);
    expect(clashes(session("a", 1, 5), session("b", 1, 5, { eventId: "event-a" }))).toEqual([]);
    expect(clashes(session("a", 1, 5, { spaceIds: [] }), session("b", 1, 5))).toEqual([]);
  });
});
