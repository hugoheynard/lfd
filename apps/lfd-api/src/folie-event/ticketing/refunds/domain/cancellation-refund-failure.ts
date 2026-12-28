import { InvalidCancellationRefundFailureError } from "./event-cancellation-errors.js";

/** Au cinquième échec, la commande sort du balayage : vingt-cinq minutes de cron, pas une nuit. */
export const SET_ASIDE_AFTER_FAILURES = 5;

/** Le refus gardé pour l'équipe : assez pour lire la cause, pas une pile d'appels. */
const MAX_ERROR_LENGTH = 1000;

/** Une commande d'une annulation payante. */
export interface FailureKey {
  readonly eventCancellationId: string;
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
}

export interface CancellationRefundFailureSnapshot extends FailureKey {
  readonly failures: number;
  readonly lastFailedAt: Date;
  readonly lastError: string;
  /** Non nul : la commande est sortie du balayage, jusqu'à une relance. */
  readonly setAsideAt: Date | null;
  readonly retriedAt: Date | null;
  readonly retriedBy: string | null;
}

/**
 * **Les échecs de l'exécuteur sur une commande** d'une soirée annulée
 * (`plan-e5.md`, § 6.4 et § 12.6). Une commande que `payment` refuse toujours
 * (au-delà du reste, par exemple) serait sinon retentée à chaque passage, sans
 * fin. Chaque échec compte ; au {@link SET_ASIDE_AFTER_FAILURES}ᵉ, elle sort
 * du balayage et la cloche sonne. Une personne la relance — après avoir
 * corrigé la cause chez `payment` — et le compte repart de zéro.
 */
export class CancellationRefundFailure {
  private constructor(private state: CancellationRefundFailureSnapshot) {}

  /** Le premier échec d'une commande. */
  static first(key: FailureKey, at: Date, error: string): CancellationRefundFailure {
    const failure = new CancellationRefundFailure({
      ...key,
      failures: 0,
      lastFailedAt: at,
      lastError: "",
      setAsideAt: null,
      retriedAt: null,
      retriedBy: null,
    });
    failure.record(at, error);
    return failure;
  }

  /** Relu de la base ; ses invariants sont aussi tenus par ses contraintes. */
  static restore(snapshot: CancellationRefundFailureSnapshot): CancellationRefundFailure {
    if (!Number.isSafeInteger(snapshot.failures) || snapshot.failures < 0) {
      throw new InvalidCancellationRefundFailureError();
    }
    return new CancellationRefundFailure(snapshot);
  }

  get isSetAside(): boolean {
    return this.state.setAsideAt !== null;
  }

  /**
   * Un échec de plus.
   *
   * @returns `true` : cet échec sort la commande du balayage — la cloche sonne une fois.
   */
  record(at: Date, error: string): boolean {
    const failures = this.state.failures + 1;
    const setAside = this.state.setAsideAt === null && failures >= SET_ASIDE_AFTER_FAILURES;
    this.state = {
      ...this.state,
      failures,
      lastFailedAt: at,
      lastError: error.slice(0, MAX_ERROR_LENGTH),
      setAsideAt: setAside ? at : this.state.setAsideAt,
    };
    return setAside;
  }

  /**
   * L'équipe relance la commande : elle revient au balayage, son compte à zéro.
   *
   * @returns `false` : elle n'était pas mise de côté — déjà relancée, rien ne change.
   */
  retry(by: string, at: Date): boolean {
    if (this.state.setAsideAt === null) {
      return false;
    }
    this.state = { ...this.state, failures: 0, setAsideAt: null, retriedAt: at, retriedBy: by };
    return true;
  }

  snapshot(): CancellationRefundFailureSnapshot {
    return this.state;
  }
}
