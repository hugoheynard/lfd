import type { CounterFicheAudience } from "../../../domain/counter-fiche-audience.js";
import { CounterFichePromotionAudience } from "../../../domain/ports/counter-fiche-promotion-audience.js";
import { GetCounterFicheAudienceHandler } from "../get-counter-fiche-audience.handler.js";

class FixedSetting extends CounterFichePromotionAudience {
  constructor(private readonly audience: CounterFicheAudience) {
    super();
  }

  current(): Promise<CounterFicheAudience> {
    return Promise.resolve(this.audience);
  }
}

describe("lire le réglage des fiches du comptoir", () => {
  it.each<CounterFicheAudience>(["registered", "guest", "none"])(
    "rend « %s » tel que le port le dit",
    async (audience) => {
      await expect(
        new GetCounterFicheAudienceHandler(new FixedSetting(audience)).execute(),
      ).resolves.toEqual({
        audience,
      });
    },
  );
});
