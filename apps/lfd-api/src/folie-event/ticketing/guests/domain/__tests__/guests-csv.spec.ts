import { GUESTS_CSV_HEADERS, guestsCsv } from "../guests-csv.js";
import type { Guest, GuestTicket } from "../ports/guest-list.reader.js";

// Les dates sont le sujet : rien ne les compare à l'horloge.
const ticket: GuestTicket = {
  id: "k1",
  code: "ABCD2345",
  sessionId: "s1",
  startsAt: new Date("2030-07-14T19:00:00.000Z"),
  ticketTypeId: "t1",
  ticketTypeName: { fr: "Entrée" },
  state: "valid",
  cancelledAt: null,
  enteredAt: null,
  given: false,
  resold: false,
  holder: null,
  attendee: null,
};
const buyer: Guest = {
  kind: "purchase",
  id: "o1",
  name: "Léa Martin",
  email: "lea@exemple.fr",
  at: new Date("2030-01-02T10:00:00.000Z"),
  purchase: { state: "paid", totalCents: 3050 },
  tickets: [ticket],
};

const rowsOf = (guests: readonly Guest[]) =>
  guestsCsv(guests)
    .trimEnd()
    .split("\r\n")
    .slice(1)
    .map((row) =>
      Object.fromEntries(
        row
          .split(";")
          .map((cell, rank) => [GUESTS_CSV_HEADERS[rank] ?? "", cell.replace(/^"|"$/gu, "")]),
      ),
    );

describe("les inscrits en CSV", () => {
  it("un billet par ligne, à l'heure de Paris", () => {
    expect(rowsOf([buyer])).toEqual([
      {
        Séance: "14/07/2030 21:00",
        Tarif: "Entrée",
        Billet: "ABCD2345",
        "État du billet": "Valide",
        Porteur: "Léa Martin",
        "E-mail du porteur": "lea@exemple.fr",
        "Qui vient": "",
        "E-mail de qui vient": "",
        "Entré le": "",
        Origine: "Achat",
        "Pris par": "Léa Martin",
        "E-mail de qui l'a pris": "lea@exemple.fr",
        "Pris le": "02/01/2030 11:00",
        Commande: "Payée",
        "Total de la commande": "30,50",
      },
    ]);
  });

  it("un billet donné : l'ancien se dit « Donné », le nouveau porte son porteur", () => {
    const [old, held] = rowsOf([
      {
        ...buyer,
        tickets: [
          { ...ticket, state: "cancelled", given: true },
          { ...ticket, state: "used", holder: { name: "Paul", email: "paul@exemple.fr" } },
        ],
      },
    ]);
    expect(old?.["État du billet"]).toBe("Donné");
    expect(held).toMatchObject({
      "État du billet": "Entré",
      Porteur: "Paul",
      "Pris par": "Léa Martin",
    });
  });

  it("une commande payée sans billet garde sa ligne", () => {
    const [row] = rowsOf([
      { ...buyer, purchase: { state: "paid_unfulfilled", totalCents: 3050 }, tickets: [] },
    ]);
    expect(row).toMatchObject({ Billet: "", Porteur: "", Commande: "Payée sans billet" });
  });

  it("un nom qui ressemble à une formule reste du texte", () => {
    expect(guestsCsv([{ ...buyer, name: "=1+1" }])).toContain('"\'=1+1"');
  });
});
