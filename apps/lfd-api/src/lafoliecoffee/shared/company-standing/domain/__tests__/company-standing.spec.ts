import {
  billingReadingRole,
  type CompanyStanding,
  managesBank,
  readsBilling,
  standingRole,
} from "../company-standing.js";
import type { StandingRole } from "../standing-role.js";

/** Une place : propre et/ou héritée d'un principal, au rôle donné. */
function standing(own: StandingRole | null, viaRole: StandingRole | null): CompanyStanding {
  return {
    companyStatus: "active",
    own,
    ownAccepted: own !== null,
    via: viaRole === null ? null : { companyId: "co_principal", name: "Hip", role: viaRole },
  };
}

describe("standingRole — le rôle effectif des gestes (S6, R2)", () => {
  it("aucune place : aucun rôle", () => {
    expect(standingRole(null)).toBeNull();
  });

  it("le propre seul parle tel quel", () => {
    expect(standingRole(standing("orders", null))).toBe("orders");
    expect(standingRole(standing("owner", null))).toBe("owner");
  });

  it("🔴 le détenteur du principal est admin du site, jamais détenteur", () => {
    expect(standingRole(standing(null, "owner"))).toBe("admin");
  });

  it("l'admin du principal est admin du site", () => {
    expect(standingRole(standing(null, "admin"))).toBe("admin");
  });

  it("le MAX : un propre plus large l'emporte, un plus étroit ne rétrograde pas", () => {
    expect(standingRole(standing("owner", "admin"))).toBe("owner");
    expect(standingRole(standing("billing", "owner"))).toBe("admin");
  });

  it("orders et billing du principal gardent leur rôle sur le site", () => {
    expect(standingRole(standing(null, "orders"))).toBe("orders");
    expect(standingRole(standing(null, "billing"))).toBe("billing");
  });
});

describe("billingReadingRole — lire factures, impayés, compte bancaire (Q1)", () => {
  it("aucune place : rien", () => {
    expect(billingReadingRole(null)).toBeNull();
  });

  it("🔴 le détenteur du principal lit comme la facturation", () => {
    expect(billingReadingRole(standing(null, "owner"))).toBe("billing");
    expect(billingReadingRole(standing("orders", "owner"))).toBe("billing");
    expect(billingReadingRole(standing("admin", "owner"))).toBe("billing");
  });

  it("le `billing` du principal lit la facturation du site", () => {
    expect(billingReadingRole(standing(null, "billing"))).toBe("billing");
    expect(billingReadingRole(standing("orders", "billing"))).toBe("billing");
    expect(billingReadingRole(standing("admin", "billing"))).toBe("billing");
  });

  it("🔴 un `orders` hérité ne lit rien de plus que sa membership propre", () => {
    expect(billingReadingRole(standing(null, "orders"))).toBeNull();
    expect(billingReadingRole(standing("orders", "orders"))).toBe("orders");
  });

  it("le détenteur du site reste détenteur", () => {
    expect(billingReadingRole(standing("owner", "owner"))).toBe("owner");
  });

  it("🔴 un admin hérité SEUL ne lit rien", () => {
    expect(billingReadingRole(standing(null, "admin"))).toBeNull();
  });

  it("l'admin du principal ajouté en direct au site y vaut admin (Hugo, 2026-12-25)", () => {
    expect(billingReadingRole(standing("orders", "admin"))).toBe("admin");
    expect(billingReadingRole(standing("billing", "admin"))).toBe("admin");
  });

  it("sans héritage, la membership propre parle seule", () => {
    expect(billingReadingRole(standing("admin", null))).toBe("admin");
  });
});

describe("readsBilling et managesBank — ce que la boutique affiche", () => {
  it("le détenteur du principal, `orders` dans le site : lit, ne gère pas la banque", () => {
    expect(readsBilling(standing("orders", "owner"))).toBe(true);
    expect(managesBank(standing("orders", "owner"))).toBe(false);
  });

  it("🔴 un simple `orders` ne lit ni ne gère", () => {
    expect(readsBilling(standing("orders", null))).toBe(false);
    expect(readsBilling(standing("orders", "orders"))).toBe(false);
    expect(managesBank(standing("orders", null))).toBe(false);
  });

  it("un `admin` propre lit et gère ; personne, rien", () => {
    expect(readsBilling(standing("admin", null))).toBe(true);
    expect(managesBank(standing("admin", null))).toBe(true);
    expect(managesBank(standing(null, "owner"))).toBe(false);
    expect(readsBilling(null)).toBe(false);
    expect(managesBank(null)).toBe(false);
  });
});
