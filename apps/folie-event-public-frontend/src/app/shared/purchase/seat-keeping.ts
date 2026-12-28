import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieEventHoldSeatsPayload,
  FolieEventSelectionLineView,
} from '@lfd/folie-event-contracts';

import { KeptSelections } from './kept-selections';
import { PurchaseApi, type SelectionKey } from './purchase-api';

const SECRET_SPENT = 'folie_event.selection.secret_spent';

/** Nos places, et des billets que d'autres clients revendent, à une même séance. */
export interface WantedSeats extends FolieEventHoldSeatsPayload {
  readonly resales?: FolieEventHoldSeatsPayload['lines'];
}

export interface Buyer {
  readonly name: string;
  readonly email: string;
}

/** Gardé, ou refusé sans que l'API dise pourquoi : le plafond d'une adresse se tait. */
export type SeatsKept = 'kept' | 'refused';

/**
 * **Garder des places, sans jamais les garder deux fois.** Garder n'est pas
 * rejouable côté API ; cet enchaînement l'est, parce qu'il relit toujours la
 * sélection avant d'agir :
 *
 * 1. ouvrir, avec le secret rangé dans ce navigateur : renvoyé, il rend la même
 *    sélection ; terminé ou d'une autre adresse, on en tire un neuf ;
 * 2. relire : les places voulues y sont déjà, ou le paiement est engagé, c'est
 *    fini ;
 * 3. sinon rendre les anciennes, garder les nouvelles, et relire ce que l'API a
 *    vraiment gardé.
 */
@Injectable({ providedIn: 'root' })
export class SeatKeeping {
  private readonly api = inject(PurchaseApi);
  private readonly kept = inject(KeptSelections);

  async keep(slug: string, buyer: Buyer, seats: WantedSeats): Promise<SeatsKept> {
    const key = await this.open(slug, buyer);
    const before = await this.api.read(key);
    if (before.state !== 'open' || sameSeats(before.lines, seats)) {
      return 'kept';
    }
    for (const line of before.lines) {
      await this.api.release(key, line.id);
    }
    const { sessionId, lines, resales = [] } = seats;
    if (lines.length > 0) {
      await this.api.hold(key, { sessionId, lines });
    }
    for (const { ticketTypeId, count } of resales) {
      await this.api.holdResale(key, { sessionId, ticketTypeId, count });
    }
    return sameSeats((await this.api.read(key)).lines, seats) ? 'kept' : 'refused';
  }

  private async open(slug: string, buyer: Buyer): Promise<SelectionKey> {
    const known = this.kept.get(slug);
    if (known !== null) {
      try {
        return await this.openWith(slug, buyer, known);
      } catch (error) {
        if (codeOf(error) !== SECRET_SPENT) {
          throw error;
        }
      }
    }
    return this.openWith(slug, buyer, this.kept.start(slug));
  }

  private async openWith(
    slug: string,
    buyer: Buyer,
    kept: ReturnType<KeptSelections['start']>,
  ): Promise<SelectionKey> {
    const { id } = await this.api.open({
      ...buyer,
      eventSlug: slug,
      language: 'fr',
      secret: kept.secret,
    });
    this.kept.opened(slug, kept, id);
    return { id, secret: kept.secret };
  }
}

/** Les mêmes places, quel que soit leur découpage : une marche de prix coupe une ligne en deux. */
function sameSeats(
  held: readonly FolieEventSelectionLineView[],
  { sessionId, lines, resales = [] }: WantedSeats,
): boolean {
  return (
    held.every((line) => line.sessionId === sessionId) &&
    sameCounts(
      held.filter(({ resale }) => !resale),
      lines,
    ) &&
    sameCounts(
      held.filter(({ resale }) => resale),
      resales,
    )
  );
}

function sameCounts(
  held: readonly FolieEventSelectionLineView[],
  wanted: FolieEventHoldSeatsPayload['lines'],
): boolean {
  const counts = new Map<string, number>();
  for (const { ticketTypeId, count } of held) {
    counts.set(ticketTypeId, (counts.get(ticketTypeId) ?? 0) + count);
  }
  return (
    counts.size === wanted.length &&
    wanted.every(({ ticketTypeId, count }) => counts.get(ticketTypeId) === count)
  );
}

export function codeOf(error: unknown): string | null {
  const body: unknown = error instanceof HttpErrorResponse ? error.error : null;
  return typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    typeof body.code === 'string'
    ? body.code
    : null;
}
