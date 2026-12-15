import { isOrderVisible } from "../order-access.js";

/** Le mur de visibilité d'une commande, côté client. */
describe("isOrderVisible", () => {
  const COMPANY = { companyId: "cmp_1", placedByUserId: "u_1" };

  it("une commande d'entreprise se voit par ses membres, une personnelle par son auteur", () => {
    expect(isOrderVisible(COMPANY, "u_2", "owner")).toBe(true);
    expect(isOrderVisible(COMPANY, "u_1", null)).toBe(false);
    expect(isOrderVisible({ ...COMPANY, companyId: null }, "u_1", null)).toBe(true);
    expect(isOrderVisible({ ...COMPANY, companyId: null }, "u_2", null)).toBe(false);
  });

  it("🔴 un geste ramené sur le bon de son origine ne se voit par personne", () => {
    expect(isOrderVisible({ ...COMPANY, movedToNote: true }, "u_1", "owner")).toBe(false);
  });
});
