import { roleColumns } from "../role-assignment.js";

/**
 * Régression : l'ancien enum `role` était recopié depuis la clé. Plus rien ne
 * le lit ; écrit à nul, il ne réveille pas le déclencheur qui l'aurait
 * recopié dans `role_key`, et le défaut `commercial` ne s'applique jamais.
 */
describe("roleColumns", () => {
  it("écrit la clé d'un rôle livré, et l'ancien enum à nul", () => {
    expect(roleColumns("admin")).toEqual({ roleKey: "admin", role: null });
  });

  it("écrit la clé d'un rôle créé à l'écran, et l'ancien enum à nul", () => {
    expect(roleColumns("vendeur-marche")).toEqual({ roleKey: "vendeur-marche", role: null });
  });
});
