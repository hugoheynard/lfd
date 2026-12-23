import type { OnlineWindow } from "../../channels/guests/index.js";
import { OnlineChangesClosedError } from "./errors/guest-errors.js";

const HOUR_MS = 60 * 60 * 1_000;

/** Le client change seul ses réponses jusqu'à `deadlineHours` heures avant le début. */
export function onlineWindow(startsAt: Date, deadlineHours: number, now: Date): OnlineWindow {
  const closesAt = new Date(startsAt.getTime() - deadlineHours * HOUR_MS);
  return { open: now.getTime() < closesAt.getTime(), closesAt };
}

/** @throws {OnlineChangesClosedError} */
export function assertStillOpen({ open }: OnlineWindow): void {
  if (!open) {
    throw new OnlineChangesClosedError();
  }
}
