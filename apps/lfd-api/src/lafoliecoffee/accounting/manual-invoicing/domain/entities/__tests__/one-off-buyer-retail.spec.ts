import { OneOffBuyer } from "../one-off-buyer.js";

const INPUT = {
  id: "buyer_1",
  orderId: "ord_1",
  name: " Camille Martin ",
  addressLines: ["3 rue de Boigne", "73000 Chambéry"],
  countryCode: "fr",
  email: "",
  legalEntityId: "le_1",
  createdAt: new Date(0),
  createdByStaffId: "staff_1",
};

describe("l'acheteur d'une vente à un particulier", () => {
  it("est une personne hors de l'export, rattachée à sa commande", () => {
    expect(OneOffBuyer.registerForSale(INPUT).toState()).toMatchObject({
      kind: "person",
      name: "Camille Martin",
      countryCode: "FR",
      email: null,
      ledgerChoice: "retail",
      orderId: "ord_1",
    });
  });

  it("l'acheteur d'une facture libre ne se rattache à aucune commande", () => {
    const state = OneOffBuyer.registerForSale(INPUT).toState();
    expect(() => OneOffBuyer.register({ ...state, ledgerChoice: "common" })).toThrow(
      /rattaché à une commande/u,
    );
    expect(
      OneOffBuyer.register({ ...state, ledgerChoice: "common", orderId: null }).toState().orderId,
    ).toBeNull();
  });
});
