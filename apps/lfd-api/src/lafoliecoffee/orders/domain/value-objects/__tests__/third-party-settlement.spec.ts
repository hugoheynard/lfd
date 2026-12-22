import {
  InvalidThirdPartyAppNameError,
  InvalidThirdPartyOrderReferenceError,
} from "../../errors/third-party-settlement-errors.js";
import { ThirdPartySettlement } from "../third-party-settlement.js";

describe("ThirdPartySettlement", () => {
  it("rogne le nom et la référence", () => {
    const app = ThirdPartySettlement.of({
      appId: " app_1 ",
      appName: "  Uber Eats ",
      orderReference: " UE-4471 ",
    });
    expect(app).toMatchObject({ appId: "app_1", appName: "Uber Eats", orderReference: "UE-4471" });
  });

  it("« Autre » : pas d'id, un id blanc vaut « Autre »", () => {
    expect(
      ThirdPartySettlement.of({ appId: "  ", appName: "Deliveroo", orderReference: null }).appId,
    ).toBeNull();
  });

  it("🔴 une référence blanche vaut null : elle se complétera plus tard", () => {
    expect(
      ThirdPartySettlement.of({ appId: null, appName: "Deliveroo", orderReference: "   " })
        .orderReference,
    ).toBeNull();
  });

  it("accepte 60 caractères de nom et 80 de référence", () => {
    const app = ThirdPartySettlement.of({
      appId: null,
      appName: "a".repeat(60),
      orderReference: "r".repeat(80),
    });
    expect(app.appName).toHaveLength(60);
    expect(app.orderReference).toHaveLength(80);
  });

  it("refuse un nom vide ou blanc", () => {
    expect(() =>
      ThirdPartySettlement.of({ appId: null, appName: "  ", orderReference: null }),
    ).toThrow(InvalidThirdPartyAppNameError);
  });

  it("refuse un nom de 61 caractères", () => {
    expect(() =>
      ThirdPartySettlement.of({ appId: null, appName: "a".repeat(61), orderReference: null }),
    ).toThrow(InvalidThirdPartyAppNameError);
  });

  it("refuse une référence de 81 caractères", () => {
    expect(() => ThirdPartySettlement.referenceOf("r".repeat(81))).toThrow(
      InvalidThirdPartyOrderReferenceError,
    );
  });
});
