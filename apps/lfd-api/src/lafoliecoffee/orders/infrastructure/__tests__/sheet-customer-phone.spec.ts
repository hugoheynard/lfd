import { sheetCustomerPhoneOf } from "../sheet-customer-phone.js";

const AGREED = { source: "order", name: "Paul Durand", phone: "06 11 11 11 11" } as const;
const HOLDER = { source: "holder", name: "Anne Titulaire", phone: "04 22 22 22 22" } as const;
const BUYER = { phone: "06 33 33 33 33" };

describe("sheetCustomerPhoneOf — le téléphone figé au bon", () => {
  it("le contact convenu passe avant l'acheteur", () => {
    expect(sheetCustomerPhoneOf(AGREED, BUYER)).toBe("06 11 11 11 11");
  });

  it("un particulier sans contact convenu : le téléphone de l'acheteur", () => {
    expect(sheetCustomerPhoneOf(null, BUYER)).toBe("06 33 33 33 33");
  });

  it("un contact convenu sans téléphone laisse la place à l'acheteur", () => {
    expect(sheetCustomerPhoneOf({ ...AGREED, phone: "" }, BUYER)).toBe("06 33 33 33 33");
  });

  it("une société sans contact convenu : le téléphone du détenteur", () => {
    expect(sheetCustomerPhoneOf(HOLDER, null)).toBe("04 22 22 22 22");
  });

  it('personne n\'a de téléphone : `""`, jamais un numéro inventé', () => {
    expect(sheetCustomerPhoneOf(null, { phone: "" })).toBe("");
    expect(sheetCustomerPhoneOf(null, null)).toBe("");
  });
});
