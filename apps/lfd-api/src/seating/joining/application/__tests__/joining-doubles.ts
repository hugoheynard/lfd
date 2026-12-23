import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCode } from "../../domain/entities/booking-code.js";
import { PartyRequest, type PartyRequestSnapshot } from "../../domain/entities/party-request.js";
import { BookingCodeRepository } from "../../domain/ports/booking-code.repository.js";
import { PartyCodes } from "../../domain/ports/party-codes.js";
import { PartyRequestRepository } from "../../domain/ports/party-request.repository.js";

export class InMemoryCodes extends BookingCodeRepository {
  readonly rows: BookingCode[] = [];

  async load(subject: SeatingRef, bookingRef: string): Promise<BookingCode | null> {
    const own = await this.allOf(subject);
    return own.find((row) => row.bookingRef === bookingRef) ?? null;
  }

  async byCode(subject: SeatingRef, code: string): Promise<BookingCode | null> {
    return (await this.allOf(subject)).find((row) => row.code === code) ?? null;
  }

  allOf({ id }: SeatingRef): Promise<readonly BookingCode[]> {
    return Promise.resolve(this.rows.filter(({ subject }) => subject.id === id));
  }

  add(codes: readonly BookingCode[]): Promise<void> {
    this.rows.push(...codes);
    return Promise.resolve();
  }
}

export class InMemoryRequests extends PartyRequestRepository {
  readonly rows = new Map<string, PartyRequestSnapshot>();

  load(_subject: SeatingRef, id: string): Promise<PartyRequest | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : PartyRequest.rehydrate(row));
  }

  pendingOf(_subject: SeatingRef, bookingRef: string): Promise<PartyRequest | null> {
    const row = [...this.rows.values()].find(
      (one) => one.bookingRef === bookingRef && one.outcome === "pending",
    );
    return Promise.resolve(row === undefined ? null : PartyRequest.rehydrate(row));
  }

  save(request: PartyRequest): Promise<void> {
    const row = request.toPersistence();
    this.rows.set(row.id, row);
    return Promise.resolve();
  }
}

/** Des codes connus d'avance, dans l'ordre. */
export class ListedCodes extends PartyCodes {
  private readonly left = ["AAAA2222", "BBBB3333", "CCCC4444"];

  next(): string {
    const code = this.left.shift();
    if (code === undefined) {
      throw new RangeError("la scène n'a plus de code");
    }
    return code;
  }
}
