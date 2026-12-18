import { ticketTypesOf, type DoorTicket } from "../door-roster.js";

function ticket(id: string, ticketTypeId: string, name: string): DoorTicket {
  return {
    id,
    code: "ABCDEFGH",
    ticketTypeId,
    ticketTypeName: { fr: name },
    state: "valid",
    holderName: "Ana",
    firstEntryAt: null,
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
