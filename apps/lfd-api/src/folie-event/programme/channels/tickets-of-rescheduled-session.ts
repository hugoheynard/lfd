/** Une séance reportée, telle que le programme la tient verrouillée. */
export interface RescheduledSession {
  readonly eventId: string;
  readonly legalEntityId: string;
  /** L'ancienne séance, archivée par le report. */
  readonly fromSessionId: string;
  /** La nouvelle séance, déjà écrite dans la transaction. */
  readonly to: {
    readonly sessionId: string;
    readonly startsAt: Date;
    readonly capacity: number;
  };
  /** Le nom du lieu de la nouvelle séance, à imprimer ; `null` : aucun. */
  readonly venueName: string | null;
  readonly at: Date;
}

/**
 * **Réémettre les billets d'une séance reportée** (`plan-e5.md`, § 6.3) :
 * déclaré par le programme, qui sait ce qu'est une séance, et tenu par la
 * billetterie, qui sait ce qu'est un billet. Le programme ne lit ni n'écrit
 * aucune table de la billetterie.
 *
 * 🔴 À appeler **dans la transaction du report**, l'événement verrouillé en
 * exclusif, APRÈS que la nouvelle séance est écrite : les billets neufs la
 * désignent. Un refus défait tout le report.
 */
export abstract class TicketsOfRescheduledSession {
  /**
   * Chaque billet valide de l'ancienne séance passe annulé (motif
   * `rescheduled`) et un neuf naît sur la nouvelle, même porteur, même tarif,
   * même prix ; les places passent d'une séance à l'autre ; chaque détenteur
   * est prévenu.
   *
   * @returns le nombre de billets réémis.
   *
   * @throws {PaymentsInFlightError} une garde `held` ou `paying` existe sur l'ancienne séance.
   * @throws {TicketsAlreadyEnteredError} un billet de l'ancienne séance est entré.
   * @throws {NewCapacityBelowTicketsError} la nouvelle jauge ne tient pas les places prises.
   */
  abstract reissue(session: RescheduledSession): Promise<number>;
}
