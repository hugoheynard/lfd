import type { AcceptedTermsOfUse } from "../../terms/domain/accepted-terms.js";
import type { Registrant, RegistrationLanguage } from "./registrant.js";
import { InvalidRegistrationError } from "./registration-errors.js";

const MAX_REQUEST_ID = 100;

export interface RegistrationSnapshot extends AcceptedTermsOfUse {
  readonly id: string;
  /** L'identifiant que l'écran donne à sa demande : rejouée, elle se retrouve. */
  readonly requestId: string;
  /** L'empreinte de ce que la demande disait : le même identifiant, autre chose, est refusé. */
  readonly requestFingerprint: string;
  readonly email: string;
  readonly name: string;
  readonly language: RegistrationLanguage;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly registeredAt: Date;
  /** Le rappel de la veille déjà demandé (E2.3) ; `null` : pas encore. */
  readonly remindedAt: Date | null;
}

export interface RegisterInput {
  readonly id: string;
  readonly requestId: string;
  readonly requestFingerprint: string;
  readonly registrant: Registrant;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly sessionId: string;
  readonly at: Date;
  readonly terms: AcceptedTermsOfUse;
}

/**
 * **Une inscription** (`plan-e2.md`, § 5.2) : une personne, un événement, une
 * séance. Ses billets sont des agrégats à part (`Ticket`), émis dans la même
 * transaction. Les refus qui dépendent de la séance — fermée, complète, plafond
 * par adresse — se jugent avant de la faire naître, dans l'ordre que le plan
 * impose (`register.ts`).
 */
export class Registration {
  private constructor(private state: RegistrationSnapshot) {}

  /** @throws {InvalidRegistrationError} un identifiant de demande vide ou trop long. */
  static register(input: RegisterInput): Registration {
    const requestId = input.requestId.trim();
    if (requestId === "" || requestId.length > MAX_REQUEST_ID) {
      throw new InvalidRegistrationError(
        "La demande n'a pas d'identifiant lisible : rechargez la page, puis recommencez.",
      );
    }
    const { email, name, language } = input.registrant;
    return new Registration({
      id: input.id,
      requestId,
      requestFingerprint: input.requestFingerprint,
      email,
      name,
      language,
      legalEntityId: input.legalEntityId,
      eventId: input.eventId,
      sessionId: input.sessionId,
      registeredAt: input.at,
      remindedAt: null,
      ...input.terms,
    });
  }

  static restore(snapshot: RegistrationSnapshot): Registration {
    return new Registration(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  /**
   * Cette inscription est-elle celle que la demande rejouée décrit ?
   *
   * @returns `true` : la même demande, rien à refaire ; `false` : le même
   *   identifiant pour un autre contenu, à refuser.
   */
  isSameRequest(fingerprint: string): boolean {
    return this.state.requestFingerprint === fingerprint;
  }

  /**
   * Le rappel de la veille (`plan-e2.md`, § 6) : une fois par inscription.
   *
   * @returns `false` : déjà rappelée, rien ne change et aucun e-mail ne part.
   */
  remind(at: Date): boolean {
    if (this.state.remindedAt !== null) {
      return false;
    }
    this.state = { ...this.state, remindedAt: at };
    return true;
  }

  snapshot(): RegistrationSnapshot {
    return this.state;
  }
}
