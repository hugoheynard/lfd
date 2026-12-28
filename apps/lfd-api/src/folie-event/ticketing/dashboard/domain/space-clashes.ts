/** Une séance, vue de l'endroit et de l'heure où elle se tient. */
export interface PlacedSession {
  readonly sessionId: string;
  readonly eventId: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** Annulée, elle libère l'espace. */
  readonly cancelled: boolean;
  readonly spaceIds: readonly string[];
}

/**
 * Les séances qui partagent un espace avec un AUTRE événement au même moment. L'une
 * finit quand l'autre commence : ce n'est pas un conflit.
 */
export function clashingSessions(sessions: readonly PlacedSession[]): ReadonlySet<string> {
  const held = sessions.filter(({ cancelled }) => !cancelled);
  return new Set(
    held
      .filter((one) =>
        held.some(
          (other) =>
            other.eventId !== one.eventId &&
            other.startsAt < one.endsAt &&
            other.endsAt > one.startsAt &&
            other.spaceIds.some((id) => one.spaceIds.includes(id)),
        ),
      )
      .map(({ sessionId }) => sessionId),
  );
}
