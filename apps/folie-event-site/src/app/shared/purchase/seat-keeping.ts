import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type {
  FolieEventHoldSeatsPayload,
  FolieEventSelectionLineView,
} from '@lfd/folie-event-contracts';

import { KeptSelections } from './kept-selections';
import { PurchaseApi, type SelectionKey } from './purchase-api';

const SECRET_SPENT = 'folie_event.selection.secret_spent';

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

  async keep(slug: string, buyer: Buyer, seats: FolieEventHoldSeatsPayload): Promise<SeatsKept> {
    const key = await this.open(slug, buyer);
    const before = await this.api.read(key);
    if (before.state !== 'open' || sameSeats(before.lines, seats)) {
      return 'kept';
    }
    for (const line of before.lines) {
      await this.api.release(key, line.id);
    }
    await this.api.hold(key, seats);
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
  lines: readonly FolieEventSelectionLineView[],
  { sessionId, lines: wanted }: FolieEventHoldSeatsPayload,
): boolean {
  const held = new Map<string, number>();
  for (const line of lines) {
    if (line.sessionId !== sessionId) {
      return false;
    }
    held.set(line.ticketTypeId, (held.get(line.ticketTypeId) ?? 0) + line.count);
  }
  return (
    held.size === wanted.length &&
    wanted.every(({ ticketTypeId, count }) => held.get(ticketTypeId) === count)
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
