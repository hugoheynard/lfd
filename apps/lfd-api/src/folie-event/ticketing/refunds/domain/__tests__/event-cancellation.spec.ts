import { EventCancellation, type EventCancellationInput } from "../event-cancellation.js";
import { CancellationPreviewOutdatedError } from "../event-cancellation-errors.js";

function input(over: Partial<EventCancellationInput> = {}): EventCancellationInput {
  return {
    id: "ec1",
    eventId: "e1",
    legalEntityId: "arcs",
    decidedBy: "staff-1",
    at: new Date(0),
    seen: { purchases: 3, amountCents: 4500 },
    current: { purchases: 3, amountCents: 4500 },
    ...over,
  };
}

describe("EventCancellation.decide (plan-e5 § 6.4)", () => {
  it("l'aperçu lu dit ce que la base dit : la décision garde l'annonce", () => {
    expect(EventCancellation.decide(input()).snapshot()).toEqual({
      id: "ec1",
      eventId: "e1",
      legalEntityId: "arcs",
      decidedBy: "staff-1",
      decidedAt: new Date(0),
      announced: { purchases: 3, amountCents: 4500 },
    });
  });

  it("une commande payée depuis l'aperçu : refus nommé, qui dit le compte d'aujourd'hui", () => {
    const decide = () =>
      EventCancellation.decide(input({ current: { purchases: 4, amountCents: 6000 } }));
    expect(decide).toThrow(CancellationPreviewOutdatedError);
    expect(decide).toThrow(/4 commande\(s\) et 60,00 €/);
  });

  it("un montant changé à nombre égal (un billet remboursé entre-temps) : refusé aussi", () => {
    expect(() =>
      EventCancellation.decide(input({ current: { purchases: 3, amountCents: 3000 } })),
    ).toThrow(CancellationPreviewOutdatedError);
  });
});
