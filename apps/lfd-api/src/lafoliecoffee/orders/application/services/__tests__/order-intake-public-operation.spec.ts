import { OrderOpeningExemption } from "../../../../order-opening/domain/order-opening-exemption.js";
import {
  NO_PUBLIC_OPERATION,
  type PublicOperationReader,
} from "../../../../order-opening/domain/ports/public-operation.reader.js";
import { OutsidePublicOperationError } from "../../../domain/errors/outside-public-operation.error.js";
import { FixedPublicOperation, intakeAt } from "../../commands/__tests__/intake-doubles.js";

const KEY = "galette-2027";
const GUEST = { email: "camille@visiteur.fr" };
const AT = new Date(0);
const GALETTE_ON_SALE = new FixedPublicOperation(
  KEY,
  { name: "Galette des rois", skus: new Set(["GAL-001-1"]) },
  { "VIE-001-1": "Croissant" },
);

function intake(
  operations: PublicOperationReader = GALETTE_ON_SALE,
  exemptions: readonly OrderOpeningExemption[] = [],
  ordersOpenToB2c = true,
) {
  return intakeAt(
    { b2cOperationKey: KEY, ordersOpenToB2c },
    "active",
    exemptions,
    {},
    undefined,
    undefined,
    undefined,
    operations,
  );
}

/** « Une opération seule » pour les particuliers (`plan-galette-des-rois-b2c.md`, G3). */
describe("OrderIntake — l'opération montrée seule aux particuliers", () => {
  it("laisse passer un article de l'opération", async () => {
    await expect(intake().admit(null, GUEST, null, null, ["GAL-001-1"])).resolves.toBeUndefined();
  });

  it("refuse un autre article, en nommant l'article et l'opération", async () => {
    const refusal = intake().admit(null, GUEST, null, null, ["GAL-001-1", "VIE-001-1"]);

    await expect(refusal).rejects.toMatchObject({
      code: "orders.outside_public_operation",
      articles: ["Croissant"],
    });
    await expect(refusal).rejects.toThrow("Galette des rois");
  });

  it("échoue fermé : une opération qui n'est plus montrée ne vend plus rien", async () => {
    const refusal = intake(NO_PUBLIC_OPERATION).admit(null, GUEST, null, null, ["GAL-001-1"]);

    await expect(refusal).rejects.toBeInstanceOf(OutsidePublicOperationError);
    await expect(refusal).rejects.toThrow("rien à vendre aux particuliers");
  });

  it("refuse un appelant qui ne dit pas ce que la commande demande", async () => {
    await expect(intake().admit(null, GUEST, null, null)).rejects.toBeInstanceOf(
      OutsidePublicOperationError,
    );
  });

  it("ne retient jamais un pro", async () => {
    await expect(
      intake().admit("c1", { userId: "u1" }, null, null, ["VIE-001-1"]),
    ).resolves.toBeUndefined();
    await expect(
      intake().ensureWithinPublicOperation("c1", ["VIE-001-1"], AT),
    ).resolves.toBeUndefined();
  });

  it("une exemption ouvre la boutique fermée sans élargir ce qu'elle vend", async () => {
    const exempted = OrderOpeningExemption.grantToEmail({
      nextId: () => "ex1",
      email: GUEST.email,
      active: [],
      stamp: { at: AT, author: { staffUserId: "s1", name: "Colette", role: "admin" } },
    });
    const door = intake(GALETTE_ON_SALE, [exempted], false);

    await expect(door.admit(null, GUEST, null, null, ["GAL-001-1"])).resolves.toBeUndefined();
    await expect(door.admit(null, GUEST, null, null, ["VIE-001-1"])).rejects.toBeInstanceOf(
      OutsidePublicOperationError,
    );
  });

  it("sans article ajouté, une révision ne juge rien", async () => {
    await expect(
      intake(NO_PUBLIC_OPERATION).ensureWithinPublicOperation(null, [], AT),
    ).resolves.toBeUndefined();
  });
});
