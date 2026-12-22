import { PLACEMENT_POLICY } from "../order-drafting.service.js";
import { CounterFichePromotionBuyer } from "../counter-fiche-promotion-buyer.js";
import { FixedCounterFicheAudience, FixedLogins } from "./counter-fiche-promotion-buyer.doubles.js";

const WITH_LOGIN = "usr_connected";
const FICHE = "usr_fiche";

function service(audience: "registered" | "guest" | "none") {
  const logins = new FixedLogins([WITH_LOGIN]);
  const setting = new FixedCounterFicheAudience(audience);
  return { logins, setting, buyers: new CounterFichePromotionBuyer(logins, setting) };
}

describe("le public des promotions d'une fiche saisie par l'équipe", () => {
  it("une fiche avec compte est une inscrite, quel que soit le réglage — qu'il ne lit pas", async () => {
    const { buyers, setting } = service("none");

    await expect(buyers.of(WITH_LOGIN, PLACEMENT_POLICY)).resolves.toBe("registered");
    expect(setting.reads).toBe(0);
  });

  it.each([
    ["registered", "registered"],
    ["guest", "guest"],
    ["none", "unknown"],
  ] as const)("une fiche sans compte suit le réglage « %s »", async (audience, expected) => {
    await expect(service(audience).buyers.of(FICHE, PLACEMENT_POLICY)).resolves.toBe(expected);
  });

  it("le public hérité de la politique (le reliquat) l'emporte, sans rien relire", async () => {
    const { buyers, logins, setting } = service("registered");

    await expect(
      buyers.of(FICHE, { ...PLACEMENT_POLICY, promotionBuyerKind: "unknown" }),
    ).resolves.toBe("unknown");
    expect([logins.reads, setting.reads]).toEqual([0, 0]);
  });
});
