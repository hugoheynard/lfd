import { OneOffBuyer, type OneOffBuyerState } from "../one-off-buyer.js";
import { InvalidManualInvoicingReferenceError } from "../../errors/manual-invoicing-reference-errors.js";

const AT = new Date(0);

function business(overrides: Partial<OneOffBuyerState> = {}): OneOffBuyerState {
  return {
    id: "buyer_1",
    kind: "business",
    name: "Comité des fêtes",
    legalForm: "Association",
    siren: "123 456 789",
    vatNumber: "",
    addressLines: ["1 place de l'Hôtel de ville", "  ", "73000 Chambéry"],
    countryCode: "fr",
    email: null,
    legalEntityId: "le_1",
    ledgerChoice: "own",
    createdAt: AT,
    createdByStaffId: "staff_1",
    ...overrides,
  };
}

function person(overrides: Partial<OneOffBuyerState> = {}): OneOffBuyerState {
  return business({
    kind: "person",
    name: "Camille Martin",
    legalForm: null,
    siren: null,
    vatNumber: null,
    ledgerChoice: "common",
    ...overrides,
  });
}

describe("un acheteur ponctuel", () => {
  it("un pro range son SIREN sans espaces, son pays en majuscules, son adresse sans vide", () => {
    const state = OneOffBuyer.register(business()).toState();

    expect(state.siren).toBe("123456789");
    expect(state.countryCode).toBe("FR");
    expect(state.vatNumber).toBeNull();
    expect(state.addressLines).toEqual(["1 place de l'Hôtel de ville", "73000 Chambéry"]);
  });

  it("un particulier n'a ni SIREN, ni TVA, ni forme", () => {
    const state = OneOffBuyer.register(person()).toState();

    expect(state).toMatchObject({ siren: null, vatNumber: null, legalForm: null });
  });

  it.each([
    ["un pro sans SIREN", business({ siren: null })],
    ["un pro au SIREN de huit chiffres", business({ siren: "12345678" })],
    ["un particulier avec un SIREN", person({ siren: "123456789" })],
    ["un particulier avec un numéro de TVA", person({ vatNumber: "FR00123456789" })],
    ["un nom vide", business({ name: " " })],
    ["une adresse vide", business({ addressLines: ["  "] })],
    ["un pays deviné en toutes lettres", business({ countryCode: "France" })],
    ["une adresse e-mail sans arobase", person({ email: "camille.martin.test" })],
    ["une adresse e-mail à blanc intérieur", person({ email: "camille martin@test.fr" })],
  ])("refuse %s", (_case, state) => {
    expect(() => OneOffBuyer.register(state)).toThrow(InvalidManualInvoicingReferenceError);
  });

  it("son adresse e-mail est facultative : vide, elle s'écrit null ; saisie, elle se range sans blanc", () => {
    expect(OneOffBuyer.register(person({ email: "  " })).toState().email).toBeNull();
    expect(OneOffBuyer.register(person({ email: " camille@martin.fr " })).toState().email).toBe(
      "camille@martin.fr",
    );
  });
});
