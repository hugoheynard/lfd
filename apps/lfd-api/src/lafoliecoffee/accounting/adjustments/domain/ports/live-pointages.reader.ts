/** Un pointage vivant, tel que l'écran du payeur le montre. */
export interface LivePointage {
  readonly orderId: string;
  readonly pointedAt: Date;
  readonly pointedByStaffId: string;
  readonly note: string;
}

/** **Les pointages en cours**, en lecture — l'écran d'un payeur dans sa clôture (ISP). */
export abstract class LivePointagesReader {
  abstract liveOf(orderIds: readonly string[]): Promise<readonly LivePointage[]>;
}
