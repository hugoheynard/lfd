import {
  asCounterFicheAudience,
  COUNTER_FICHE_AUDIENCES,
  promotionBuyerKindOfCounterFiche,
  type CounterFicheAudience,
} from "../counter-fiche-audience.js";
import { CounterFichePromotionPolicy } from "../counter-fiche-promotion-policy.js";
import { CounterFicheAudienceUnchangedError } from "../errors/counter-fiche-policy-errors.js";
import { COUNTER_FICHE_AUDIENCE_CHANGED } from "../events/counter-fiche-audience-changed.fact.js";
import { audienceAdmits, type PromotionAudienceFacts } from "../promotion-targeting.js";

/** L'instant d'un changement : l'agrégat ne le compare à aucune horloge. */
const AT = new Date(Date.UTC(2030, 0, 1, 9));

const relu = (audience: CounterFicheAudience, revision = 3): CounterFichePromotionPolicy =>
  CounterFichePromotionPolicy.rehydrate({
    audience,
    revision,
    changedAt: AT,
    changedByStaffId: "stf_avant",
  });

describe("le réglage des fiches du comptoir", () => {
  it("vaut « inscrits » quand la ligne manque — ce qui se passait avant lui", () => {
    expect(CounterFichePromotionPolicy.rehydrate(null).audience).toBe("registered");
  });

  it("change de valeur et porte le fait : avant, après, qui, quand", () => {
    const changed = relu("registered").change("guest", "stf_1", AT);

    expect(changed.audience).toBe("guest");
    expect(changed.changed?.durableFact()).toEqual({
      type: COUNTER_FICHE_AUDIENCE_CHANGED,
      key: `${COUNTER_FICHE_AUDIENCE_CHANGED}:4`,
      payload: { from: "registered", to: "guest", byStaffId: "stf_1", at: AT.toISOString() },
    });
  });

  it("numérote chaque changement : deux changements n'ont jamais la même clé", () => {
    const first = CounterFichePromotionPolicy.rehydrate(null).change("none", "stf_1", AT);
    const second = first.change("guest", "stf_2", AT);

    expect(first.changed?.durableFact().key).toBe(`${COUNTER_FICHE_AUDIENCE_CHANGED}:1`);
    expect(second.changed?.durableFact().key).toBe(`${COUNTER_FICHE_AUDIENCE_CHANGED}:2`);
    expect(second.changed?.from).toBe("none");
  });

  it.each(COUNTER_FICHE_AUDIENCES)(
    "refuse de reposer « %s » quand il est déjà en vigueur, en le nommant",
    (audience) => {
      expect(() => relu(audience).change(audience, "stf_1", AT)).toThrow(
        CounterFicheAudienceUnchangedError,
      );
    },
  );

  it("un réglage relu ne porte aucun fait", () => {
    expect(relu("guest").changed).toBeNull();
  });
});

describe("le public des promotions d'une fiche sans compte", () => {
  /** Une fiche de particulier : aucune société, au retrait d'un point non nommé. */
  const factsOf = (audience: CounterFicheAudience): PromotionAudienceFacts => ({
    companyId: null,
    companyStatus: null,
    principal: "unknown",
    buyerKind: promotionBuyerKindOfCounterFiche(audience),
    fulfillment: null,
  });
  const admitted = (audience: CounterFicheAudience): readonly string[] =>
    (["individuals", "individuals_guest", "individuals_registered", "everyone"] as const).filter(
      (kind) => audienceAdmits({ kind }, factsOf(audience)),
    );

  it("« inscrits » ouvre les promotions des inscrits, pas celles des invités", () => {
    expect(admitted("registered")).toEqual(["individuals", "individuals_registered", "everyone"]);
  });

  it("« invités » ouvre les promotions des invités, pas celles des inscrits", () => {
    expect(admitted("guest")).toEqual(["individuals", "individuals_guest", "everyone"]);
  });

  it("« ni l'un ni l'autre » ne garde que « tous les particuliers » et « tout le monde »", () => {
    expect(promotionBuyerKindOfCounterFiche("none")).toBe("unknown");
    expect(admitted("none")).toEqual(["individuals", "everyone"]);
  });

  it("lit les valeurs connues, et rien d'autre", () => {
    expect(asCounterFicheAudience("none")).toBe("none");
    expect(asCounterFicheAudience("individuals")).toBeNull();
  });
});
