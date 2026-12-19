import { PromoCodeReader } from "../../../promo/domain/ports/promo-code.reader.js";
import { PromoCode, type PromoCodeSnapshot } from "../../../promo/domain/promo-code.js";
import { PromoCodeUsedUpError } from "../../../promo/domain/promo-errors.js";
import type { PromoUse } from "../../domain/promo-use.js";

/**
 * Les compteurs des codes, comme en base (`prisma-promo-uses.ts`) : une
 * utilisation neuve monte `used` s'il reste de la place, sinon elle est
 * refusée ; rendue, elle le fait redescendre une fois ; reprise après avoir été
 * rendue, elle monte `used` s'il reste de la place, sinon `overused`.
 */
export class PromoCounters {
  readonly counts = new Map<string, { used: number; max: number | null; overused: number }>();

  declare(promoCodeId: string, max: number | null): void {
    this.counts.set(promoCodeId, { used: 0, max, overused: 0 });
  }

  of(promoCodeId: string) {
    const count = this.counts.get(promoCodeId);
    if (count === undefined) {
      throw new Error(`aucun compteur pour ${promoCodeId}`);
    }
    return count;
  }

  follow(before: PromoUse | null, after: PromoUse | null): void {
    if (after === null || before?.state === after.state) {
      return;
    }
    const count = this.of(after.promoCodeId);
    const room = count.max === null || count.used < count.max;
    if (before === null) {
      if (!room) throw new PromoCodeUsedUpError();
      count.used += 1;
    } else if (after.state === "released") {
      count.used -= 1;
    } else if (before.state === "released") {
      if (room) count.used += 1;
      else count.overused += 1;
    }
  }
}

/** Un code de l'événement `e1`, de la société `arcs`, à régler par le test. */
export function promoCode(over: Partial<PromoCodeSnapshot> = {}): PromoCodeSnapshot {
  return PromoCode.restore({
    id: "pc1",
    legalEntityId: "arcs",
    eventId: "e1",
    code: "NOEL",
    discount: { kind: "percent", percent: 20 },
    ticketTypeIds: ["t1"],
    maxUses: null,
    used: 0,
    overused: 0,
    validFrom: null,
    validUntil: null,
    createdAt: new Date(0),
    createdBy: "staff",
    archivedAt: null,
    archivedBy: null,
    ...over,
  }).snapshot();
}

/** Les codes en service, cherchés par leurs lettres rangées. */
export class PromoCodes extends PromoCodeReader {
  readonly rows: PromoCodeSnapshot[] = [];
  inServiceByCode(eventId: string, code: string): Promise<PromoCodeSnapshot | null> {
    const found = this.rows.find(
      (row) => row.eventId === eventId && row.code === code && row.archivedAt === null,
    );
    return Promise.resolve(found ?? null);
  }
  ofEvent(eventId: string): Promise<readonly PromoCodeSnapshot[]> {
    return Promise.resolve(this.rows.filter((row) => row.eventId === eventId));
  }
}
