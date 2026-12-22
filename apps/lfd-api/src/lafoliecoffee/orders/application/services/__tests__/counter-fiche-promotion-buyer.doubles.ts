import { ParticularLoginReader } from "../../../../account/domain/ports/particular-login.reader.js";
import type { CounterFicheAudience } from "../../../../promotions/domain/counter-fiche-audience.js";
import { CounterFichePromotionAudience } from "../../../../promotions/domain/ports/counter-fiche-promotion-audience.js";
import { CounterFichePromotionBuyer } from "../counter-fiche-promotion-buyer.js";

/** Les fiches qui ont un compte connectable ; toute autre n'en a pas. Compte ses lectures. */
export class FixedLogins extends ParticularLoginReader {
  reads = 0;

  constructor(private readonly withLogin: readonly string[] = []) {
    super();
  }

  hasLogin(userId: string): Promise<boolean> {
    this.reads += 1;
    return Promise.resolve(this.withLogin.includes(userId));
  }
}

/** Le réglage des fiches du comptoir, posé à la main. Compte ses lectures. */
export class FixedCounterFicheAudience extends CounterFichePromotionAudience {
  reads = 0;

  constructor(private readonly audience: CounterFicheAudience = "registered") {
    super();
  }

  current(): Promise<CounterFicheAudience> {
    this.reads += 1;
    return Promise.resolve(this.audience);
  }
}

/**
 * Le vrai service sur des ports doublés. Par défaut : aucune fiche n'a de
 * compte et le réglage vaut `registered` — le comportement d'avant le réglage.
 */
export function counterFichePromotionBuyer(
  over: {
    readonly withLogin?: readonly string[];
    readonly audience?: CounterFicheAudience;
  } = {},
): CounterFichePromotionBuyer {
  return new CounterFichePromotionBuyer(
    new FixedLogins(over.withLogin),
    new FixedCounterFicheAudience(over.audience),
  );
}
