import { deliveryOpenTo } from "../delivery-availability.values.js";

/** La livraison fermée au client et ouverte à l'équipe (Hugo, 2026-12-29). */
describe("deliveryOpenTo — le client et l'équipe", () => {
  const closedToCustomers = { openToB2b: true, openToB2c: false };

  it("suit le réglage du client tant que celui de l'équipe n'est pas posé", () => {
    expect(deliveryOpenTo(closedToCustomers, "b2c", "staff")).toBe(false);
    expect(deliveryOpenTo({ ...closedToCustomers, openToB2cStaff: null }, "b2c", "staff")).toBe(
      false,
    );
    expect(deliveryOpenTo({ openToB2b: true, openToB2c: true }, "b2c", "staff")).toBe(true);
  });

  it("ouvre à l'équipe seule", () => {
    const settings = { ...closedToCustomers, openToB2cStaff: true };

    expect(deliveryOpenTo(settings, "b2c", "staff")).toBe(true);
    expect(deliveryOpenTo(settings, "b2c", "customer")).toBe(false);
  });

  it("prend le demandeur pour un client quand l'appelant ne le dit pas", () => {
    expect(deliveryOpenTo({ ...closedToCustomers, openToB2cStaff: true }, "b2c")).toBe(false);
  });

  it("ne change rien pour un pro", () => {
    const settings = { openToB2b: false, openToB2c: true, openToB2cStaff: true };

    expect(deliveryOpenTo(settings, "b2b", "staff")).toBe(false);
  });
});
