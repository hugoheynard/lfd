import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import type { ActivationMode } from "../value-objects/activation-mode.js";
import { ACCOUNT_FACTS } from "./account-facts.js";
import type { NamedRef } from "./journal-names.js";

/**
 * Fait de domaine : **une société est passée cliente** (`pending → active`) par
 * l'activation commerciale. C'est **le jalon de conversion** du module croissance.
 *
 * Il s'inscrit lui-même au journal (`publishTraced`), là où un abonné de
 * `growth` s'en chargeait après coup. Le geste est celui d'un agent sur le
 * compte d'un tiers : sa trace doit tomber avec lui si elle échoue, pas plus
 * tard et pas en silence.
 *
 * `mode` dit sa forme : le clic « Activer », ou un site porté par son
 * principal (`carriedBy`), activé au geste de l'équipe qui l'a rendu possible.
 * Un fait écrit sans `mode` est une activation manuelle.
 */
export class CompanyActivatedEvent implements JournaledEvent {
  constructor(
    /** La société, nommée comme au moment de l'activation. */
    readonly company: NamedRef,
    /** Instant d'activation (temps métier, issu du `Clock`). */
    readonly activatedAt: Date,
    readonly mode: ActivationMode = "manual",
    /** Le principal qui porte le site — `null` hors activation portée. */
    readonly carriedBy: NamedRef | null = null,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNT_FACTS.companyActivated,
      subjectType: "company",
      subjectId: this.company.id,
      occurredAt: this.activatedAt,
      payload: {
        subjectLabel: this.company.name,
        activatedAt: this.activatedAt.toISOString(),
        mode: this.mode,
        ...(this.carriedBy === null
          ? {}
          : // Un principal porteur est actif, donc nommé : son identité légale l'exige.
            { carriedBy: { id: this.carriedBy.id, name: this.carriedBy.name } }),
      },
    };
  }
}
