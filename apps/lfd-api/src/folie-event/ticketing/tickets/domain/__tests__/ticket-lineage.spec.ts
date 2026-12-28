import { standingFrom, wasRescheduled, type LineageTicket } from "../ticket-lineage.js";

function link(
  id: string,
  reissuedFrom: string | null,
  cancellationReason: LineageTicket["cancellationReason"] = null,
): LineageTicket {
  return { id, reissuedFrom, cancellationReason };
}

describe("ticket-lineage", () => {
  it("un billet jamais réémis tient sa propre place", () => {
    expect(standingFrom("a", [link("a", null)])).toEqual({
      ticket: link("a", null),
      rescheduled: false,
    });
    expect(wasRescheduled("a", [link("a", null)])).toBe(false);
  });

  it("un billet donné, sans report : la place est au neuf, et rien n'a été reporté", () => {
    const tickets = [link("a", null, "transferred"), link("b", "a")];
    expect(standingFrom("a", tickets)).toEqual({ ticket: tickets[1], rescheduled: false });
    expect(wasRescheduled("b", tickets)).toBe(false);
  });

  it("donné puis reporté : reporté depuis le don", () => {
    const tickets = [link("c", "b"), link("a", null, "transferred"), link("b", "a", "rescheduled")];
    expect(standingFrom("a", tickets)).toEqual({ ticket: tickets[0], rescheduled: true });
    expect(wasRescheduled("c", tickets)).toBe(true);
  });

  it("reporté puis donné : pas reporté DEPUIS le don", () => {
    const tickets = [link("a", null, "rescheduled"), link("b", "a", "transferred"), link("c", "b")];
    expect(standingFrom("b", tickets)).toEqual({ ticket: tickets[2], rescheduled: false });
    expect(wasRescheduled("c", tickets)).toBe(true);
  });

  it("un billet inconnu n'a pas de place", () => {
    expect(standingFrom("x", [link("a", null)])).toBeNull();
    expect(wasRescheduled("x", [link("a", null)])).toBe(false);
  });
});
