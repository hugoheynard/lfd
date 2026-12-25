import { FixedClock } from "../../../../../../platform/time/fixed-clock.js";
import { OutsidePublicOperationError } from "../../../../domain/errors/outside-public-operation.error.js";
import {
  FixedPublicOperation,
  intakeAt,
} from "../../../../application/commands/__tests__/intake-doubles.js";
import { content, NOW, placedOrder, revisingAt } from "../../commands/__tests__/revision-scene.js";

/**
 * « Une opération seule » pour les particuliers : la révision ne juge que les
 * articles AJOUTÉS, et sur l'AUTEUR du geste — une demande du client se chiffre
 * aux règles de l'équipe, qui ne la dispense pas.
 */
const CUSTOMER = { kind: "customer", userId: "usr_1" } as const;
const STAFF = { kind: "staff", staffId: "stf_1" } as const;
const KEPT = { sku: "VIE-001", quantity: 12 };
const ADDED = { sku: "PAI-001", quantity: 1 };

function revising(onSale: readonly string[]) {
  const clock = new FixedClock(NOW);
  return revisingAt(clock, {
    intake: intakeAt(
      { b2cOperationKey: "galette" },
      "active",
      [],
      {},
      undefined,
      clock,
      undefined,
      new FixedPublicOperation("galette", { name: "Galette des rois", skus: new Set(onSale) }),
    ),
  });
}

const particular = () => placedOrder({ companyId: null, billedCompanyId: null, principal: null });
const quoting = { requireChange: false, decidedAt: NOW } as const;

describe("OrderRevising — l'opération montrée seule aux particuliers", () => {
  it("refuse au particulier l'article qu'il ajoute hors de l'opération", async () => {
    await expect(
      revising([]).quote(await particular(), content({ lines: [KEPT, ADDED] }), CUSTOMER, quoting),
    ).rejects.toBeInstanceOf(OutsidePublicOperationError);
  });

  it("le refuse aussi dans une demande chiffrée aux règles de l'équipe", async () => {
    await expect(
      revising([]).quote(await particular(), content({ lines: [KEPT, ADDED] }), CUSTOMER, {
        ...quoting,
        rulesOf: "staff",
      }),
    ).rejects.toBeInstanceOf(OutsidePublicOperationError);
  });

  it("ne rejuge pas les articles déjà commandés, même en plus grand nombre", async () => {
    const { revision } = await revising([]).quote(
      await particular(),
      content({ lines: [KEPT] }),
      CUSTOMER,
      quoting,
    );

    expect(revision.state.lines.map(({ sku, quantity }) => [sku, quantity])).toEqual([
      ["VIE-001", 12],
    ]);
  });

  it("laisse l'équipe, et un pro, ajouter ce qu'ils veulent", async () => {
    const wanted = content({ lines: [KEPT, ADDED] });
    const byStaff = await revising([]).quote(await particular(), wanted, STAFF, quoting);
    const byPro = await revising([]).quote(await placedOrder(), wanted, CUSTOMER, quoting);

    expect(byStaff.revision.state.lines).toHaveLength(2);
    expect(byPro.revision.state.lines).toHaveLength(2);
  });
});
