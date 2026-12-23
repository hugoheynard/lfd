import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { TICKET_TYPE } from "../../../registration/application/__tests__/registration-doubles.js";
import { InvalidRegistrationError } from "../../../registration/domain/registration-errors.js";
import {
  PromoAlreadyAppliedError,
  PromoCodeNotValidError,
  PromoCodeUsedUpError,
} from "../../../promo/domain/promo-errors.js";
import { SelectionNotFoundError } from "../../domain/selection-errors.js";
import { ApplyPromoCodeCommand, ApplyPromoCodeHandler } from "../apply-promo-code.js";
import { HoldSeatsCommand } from "../hold-seats.js";
import { OpenSelectionCommand } from "../open-selection.js";
import { promoCode, PromoCodes } from "./promo-doubles.js";
import { newSecret } from "./selection-doubles.js";
import { MINUTE, selectionScene } from "./selection-scene.js";

/** Un tarif payant visible (`t1`) et un tarif caché (`vip`) qu'un code ouvre. */
const HIDDEN = { ...TICKET_TYPE, id: "vip", priceCents: 4000, hidden: true };

function promoScene() {
  const scene = selectionScene({ ticketTypes: [{ ...TICKET_TYPE, priceCents: 1500 }, HIDDEN] });
  const codes = new PromoCodes();
  const applier = new ApplyPromoCodeHandler(
    scene.reader,
    scene.secrets,
    codes,
    scene.locks,
    scene.selections,
    new FixedIdGenerator("use"),
    scene.unitOfWork,
    scene.clock,
  );
  const declare = (over: Parameters<typeof promoCode>[0] = {}) => {
    const code = promoCode(over);
    codes.rows.push(code);
    scene.selections.promoCounters.declare(code.id, code.maxUses);
    return code;
  };
  const open = (email = "ana@example.fr") =>
    scene.opener.execute(
      new OpenSelectionCommand(
        "annees-80",
        { email, name: "Ana", language: "fr" },
        email,
        newSecret(),
      ),
    );
  return { ...scene, codes, applier, declare, open };
}

describe("ApplyPromoCodeHandler (plan-e4 § 5.6)", () => {
  it("verrouille l'événement, puis la sélection, puis prend l'utilisation — la casse ne compte pas", async () => {
    const scene = promoScene();
    scene.declare();
    const { id, secret } = await scene.open();
    scene.log.length = 0;

    await scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "  noel "));

    expect(scene.log).toEqual([
      "événement verrouillé",
      "sélection verrouillée",
      "sélection écrite",
    ]);
    expect(scene.selections.rows.get(id)?.promo).toMatchObject({ code: "NOEL", state: "held" });
    expect(scene.selections.promoCounters.of("pc1").used).toBe(1);
  });

  it("répond la même chose à un code inconnu, archivé, pas encore ouvert ou d'une autre société", async () => {
    const scene = promoScene();
    const now = scene.clock.now().getTime();
    scene.declare({ id: "a", code: "ARCHIVE", archivedAt: new Date(now) });
    scene.declare({ id: "b", code: "PLUSTARD", validFrom: new Date(now + 60 * MINUTE) });
    scene.declare({ id: "c", code: "AUTRE", legalEntityId: "autre" });
    const { id, secret } = await scene.open();
    for (const code of ["INCONNU", "ARCHIVE", "PLUSTARD", "AUTRE", "é"]) {
      await expect(
        scene.applier.execute(new ApplyPromoCodeCommand(id, secret, code)),
      ).rejects.toThrow(PromoCodeNotValidError);
    }
    expect(scene.selections.rows.get(id)?.promo).toBeNull();
  });

  it("répond 404 sans le bon secret", async () => {
    const scene = promoScene();
    scene.declare();
    const { id } = await scene.open();
    await expect(
      scene.applier.execute(new ApplyPromoCodeCommand(id, "faux", "NOEL")),
    ).rejects.toThrow(SelectionNotFoundError);
  });

  it("la dernière utilisation : la seconde sélection est refusée, et rien n'est écrit pour elle", async () => {
    const scene = promoScene();
    scene.declare({ maxUses: 1 });
    const first = await scene.open("ana@example.fr");
    const second = await scene.open("bob@example.fr");
    await scene.applier.execute(new ApplyPromoCodeCommand(first.id, first.secret, "NOEL"));
    await expect(
      scene.applier.execute(new ApplyPromoCodeCommand(second.id, second.secret, "NOEL")),
    ).rejects.toThrow(PromoCodeUsedUpError);
    expect(scene.selections.rows.get(second.id)?.promo).toBeNull();
  });

  it("reposé, le même code ne prend rien de plus ; un autre code est refusé", async () => {
    const scene = promoScene();
    scene.declare();
    scene.declare({ id: "pc2", code: "ETE" });
    const { id, secret } = await scene.open();
    await scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "NOEL"));
    await scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "noel"));
    expect(scene.selections.promoCounters.of("pc1").used).toBe(1);
    await expect(
      scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "ETE")),
    ).rejects.toThrow(PromoAlreadyAppliedError);
  });

  it("un tarif caché est inconnu sans code, et se garde avec le code qui le vise", async () => {
    const scene = promoScene();
    scene.declare({ ticketTypeIds: ["vip"] });
    const { id, secret } = await scene.open();
    const vip = new HoldSeatsCommand(id, secret, "s1", [{ ticketTypeId: "vip", count: 1 }]);
    await expect(scene.holder.execute(vip)).rejects.toThrow(InvalidRegistrationError);

    await scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "NOEL"));
    await scene.holder.execute(vip);

    // 20 % de 4000 : la place paie 3200.
    expect(scene.selections.rows.get(id)?.holds).toMatchObject([
      { ticketTypeId: "vip", unitPriceCents: 4000 },
    ]);
    expect(scene.stock.taken).toBe(1);
  });

  it("l'échéance rend l'utilisation : le compteur redescend, une seule fois", async () => {
    const scene = promoScene();
    scene.declare({ maxUses: 1 });
    const { id, secret } = await scene.open();
    await scene.applier.execute(new ApplyPromoCodeCommand(id, secret, "NOEL"));
    scene.advance(11);
    expect(await scene.sweeper.execute()).toMatchObject({ expired: 1 });
    expect(await scene.sweeper.execute()).toMatchObject({ expired: 0 });
    expect(scene.selections.promoCounters.of("pc1").used).toBe(0);
    expect(scene.selections.rows.get(id)?.promo?.state).toBe("released");
  });
});
