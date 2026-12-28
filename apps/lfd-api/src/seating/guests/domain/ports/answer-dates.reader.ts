import type { SeatingRef } from "../../../channels/subjects/index.js";

export interface AnswerDate {
  readonly guestRef: string;
  readonly personRev: number;
  readonly answeredAt: Date;
}

/** 🔴 Qui a répondu et quand. Ce que dit la réponse n'est même pas demandé à la base. */
export abstract class AnswerDatesReader {
  abstract of(subject: SeatingRef, guestRefs: readonly string[]): Promise<readonly AnswerDate[]>;
}
