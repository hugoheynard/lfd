import { InvalidOfferLinkError, InvitationOverError } from "../invitation-errors.js";
import { MAX_LINK_CLAIMS, OfferLink } from "../offer-link.js";

// Des instants comparés entre eux, jamais à l'horloge.
const NOW = new Date("2030-01-02T10:00:00.000Z");
const later = (ms: number) => new Date(NOW.getTime() + ms);
const DAY = 86_400_000;
const STARTS = later(10 * DAY);

const open = (over: Partial<Parameters<typeof OfferLink.open>[0]> = {}) =>
  OfferLink.open({
    id: "l1",
    legalEntityId: "arcs",
    eventId: "e1",
    sessionId: "s1",
    ticketTypeId: "t1",
    reason: "partner",
    note: " Pour Ricard ",
    maxClaims: 2,
    expiresAt: later(DAY),
    createdBy: "marie",
    createdAt: NOW,
    ...over,
  });

describe("un lien d'invitation", () => {
  it("s'ouvre avec ce qu'il donne", () => {
    expect(open().snapshot()).toMatchObject({ note: "Pour Ricard", closedAt: null });
  });

  it.each([0, 1.5, -1, MAX_LINK_CLAIMS + 1])("refuse %s places", (maxClaims) => {
    expect(() => open({ maxClaims })).toThrow(InvalidOfferLinkError);
  });

  it("refuse une fin passée et une note trop longue", () => {
    expect(() => open({ expiresAt: NOW })).toThrow(/déjà passé/u);
    expect(() => open({ note: "a".repeat(501) })).toThrow(InvalidOfferLinkError);
  });

  it("donne une place jusqu'au dernier instant, et la dernière place", () => {
    expect(open().isOpen(1, STARTS, later(DAY - 1))).toBe(true);
  });

  it.each([
    ["plein", 2, STARTS, NOW],
    ["fini", 0, STARTS, later(DAY)],
    ["la séance a commencé", 0, NOW, NOW],
  ])("%s : le même refus pour tous", (_why, claimed, startsAt, at) => {
    expect(() => {
      open().assertOpen(claimed, startsAt, at);
    }).toThrow(InvitationOverError);
  });

  it("se ferme une fois, à sa première heure", () => {
    const link = open();
    expect(link.close(NOW)).toBe(true);
    expect(link.close(later(1))).toBe(false);
    expect(link.snapshot().closedAt).toEqual(NOW);
    expect(link.isOpen(0, STARTS, NOW)).toBe(false);
  });
});
