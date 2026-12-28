import type { DoorPassage, DoorPassageOutcome } from "../door-passage.js";
import { doorPassageChange, ticketTypesOf, type DoorTicket } from "../door-roster.js";

function ticket(id: string, ticketTypeId: string, name: string): DoorTicket {
  return {
    id,
    code: "ABCDEFGH",
    ticketTypeId,
    ticketTypeName: { fr: name },
    state: "valid",
    given: false,
    resold: false,
    holderName: "Ana",
    attendeeName: null,
    firstEntryAt: null,
    firstEntryDeviceAt: null,
    firstEntryAccessId: null,
  };
}

describe("les tarifs que portent les billets de la porte", () => {
  it("un tarif par identifiant, dans l'ordre où il paraît, sous le nom du premier billet", () => {
    const types = ticketTypesOf([
      ticket("t1", "standard", "Entrée"),
      ticket("t2", "vip", "Carré"),
      ticket("t3", "standard", "Entrée"),
    ]);
    expect(types).toEqual([
      { id: "standard", name: { fr: "Entrée" } },
      { id: "vip", name: { fr: "Carré" } },
    ]);
  });

  it("aucun billet, aucun tarif", () => {
    expect(ticketTypesOf([])).toEqual([]);
  });
});

function passage(outcome: DoorPassageOutcome): DoorPassage {
  const at = new Date();
  return {
    accessId: "a1",
    clientId: "p1",
    legalEntityId: "arcs",
    sessionId: "s1",
    kind: "ticket_entry",
    ticketId: "t-ailleurs",
    outcome,
    deviceAt: at,
    receivedAt: at,
    afterService: false,
  };
}

describe("un passage tel que les portes l'apprennent", () => {
  it.each<DoorPassageOutcome>(["foreign", "unknown"])(
    "un billet classé %s n'est pas nommé : son identifiant dirait qu'il existe ailleurs",
    (outcome) => {
      expect(doorPassageChange(passage(outcome))).toMatchObject({ outcome, ticketId: null });
    },
  );

  it.each<DoorPassageOutcome>(["admitted", "duplicate", "cancelled"])(
    "un billet de la séance (%s) reste nommé, sans la société, la séance ni l'heure du serveur",
    (outcome) => {
      const change = doorPassageChange(passage(outcome));
      expect(change.ticketId).toBe("t-ailleurs");
      expect(Object.keys(change).sort()).toEqual([
        "accessId",
        "afterService",
        "clientId",
        "deviceAt",
        "kind",
        "outcome",
        "ticketId",
      ]);
    },
  );
});
