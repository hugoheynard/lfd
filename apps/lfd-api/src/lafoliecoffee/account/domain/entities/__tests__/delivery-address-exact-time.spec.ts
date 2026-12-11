import type { DeliveryAddressPayload, PreferredDeadlines } from "@lfd/contracts";

import { ExactDeliveryTimeReservedError } from "../../errors/exact-delivery-time-errors.js";
import { DeliveryAddressBook } from "../delivery-address-book.js";

/** L'heure précise se règle avec l'équipe (Hugo, 2026-12-11). Dates comparées entre elles. */
const AT = new Date("2026-01-01T08:00:00Z");
const SEVEN: PreferredDeadlines = { mode: "everyday", times: ["07:00"] };

function payload(specs: Partial<DeliveryAddressPayload["specs"]>): DeliveryAddressPayload {
  return {
    label: "Hôtel",
    ligne1: "12 rue du Test",
    ligne2: "",
    codePostal: "73150",
    ville: "Val d'Isère",
    pays: "France",
    isDefault: true,
    specs: {
      note: "",
      slotList: { mode: "everyday", slots: [] },
      deliveryContact: null,
      gps: null,
      signatureRequired: null,
      ...specs,
    },
  };
}

const exact = (times: string[] = ["07:00"]): DeliveryAddressPayload["specs"] =>
  payload({ windowMode: "exact", deadlines: { mode: "everyday", times } }).specs;

function bookWith(specs: Partial<DeliveryAddressPayload["specs"]>): DeliveryAddressBook {
  const book = DeliveryAddressBook.reconstitute({
    companyId: "co_1",
    entries: [],
    defaultId: null,
  });
  book.add("a", payload(specs), AT);
  return book;
}

describe("l'heure précise d'une adresse", () => {
  it("se pose par l'équipe, jamais par le client", () => {
    expect(bookWith(exact()).deliveries()[0]?.specs.windowMode).toBe("exact");
    const book = bookWith({});
    expect(() => {
      book.addByCustomer("b", payload(exact()), AT);
    }).toThrow(ExactDeliveryTimeReservedError);
    expect(() => book.editByCustomer("a", payload(exact()))).toThrow(
      ExactDeliveryTimeReservedError,
    );
  });

  it("le client n'en sort pas, et n'en change pas les heures", () => {
    const book = bookWith(exact());
    expect(() => book.editByCustomer("a", payload({ windowMode: "slot" }))).toThrow(
      ExactDeliveryTimeReservedError,
    );
    expect(() => book.editByCustomer("a", payload(exact(["09:00"])))).toThrow(
      ExactDeliveryTimeReservedError,
    );
    expect(book.deliveries()[0]?.specs.deadlines).toEqual(SEVEN);
  });

  it("le client change le reste de l'adresse", () => {
    const book = bookWith(exact());
    expect(book.editByCustomer("a", payload({ ...exact(), note: "sonner" }))).toBe(true);
    expect(book.deliveries()[0]?.specs).toMatchObject({ note: "sonner", windowMode: "exact" });
  });

  it("le client règle librement ses créneaux et échéances ailleurs", () => {
    const book = bookWith({});
    expect(book.editByCustomer("a", payload({ windowMode: "deadline", deadlines: SEVEN }))).toBe(
      true,
    );
  });

  it("l'équipe change les heures et retire le mode", () => {
    const book = bookWith(exact());
    expect(book.edit("a", payload(exact(["09:00"])))).toBe(true);
    expect(book.edit("a", payload({ windowMode: "slot" }))).toBe(true);
  });
});
