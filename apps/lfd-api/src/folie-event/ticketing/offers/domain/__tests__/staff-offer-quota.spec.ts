import { StaffOfferQuotaReachedError } from "../offer-errors.js";
import { assertWithinStaffQuota } from "../offer-quota.js";

describe("la part d'offerts de chaque personne", () => {
  it("sans limite, ou jusqu'à la limite comprise", () => {
    expect(() => assertWithinStaffQuota(null, 900, 100)).not.toThrow();
    expect(() => assertWithinStaffQuota(10, 7, 3)).not.toThrow();
  });

  it("au-delà, dit ce qu'il reste à cette personne, jamais un nombre négatif", () => {
    expect(() => assertWithinStaffQuota(10, 7, 4)).toThrow(/il vous en reste 3/u);
    expect(() => assertWithinStaffQuota(5, 7, 1)).toThrow(/il vous en reste 0/u);
    expect(() => assertWithinStaffQuota(5, 7, 1)).toThrow(StaffOfferQuotaReachedError);
  });
});
