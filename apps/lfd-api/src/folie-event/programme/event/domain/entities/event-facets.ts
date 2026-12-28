import { instantToLocal } from "@lfd/contracts";

import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { EventStatus, SetAsideReason } from "./event-lifecycle.js";
import type { DateOrigin, ThemeCopy } from "./event-origin.js";
import type { PaymentSettings } from "./event-payment.js";
import { toSnapshot, type EventIdentity, type EventSnapshot } from "./event-snapshot.js";
import type { EventState } from "./event-state.js";

/**
 * Ce qu'un événement laisse lire de lui-même, et la mécanique d'un geste
 * (`follow`). Les gestes et leurs refus sont dans `Event` ; ce socle les
 * sépare de la lecture pour que l'agrégat reste lisible d'un coup d'œil.
 */
export abstract class EventFacets {
  protected constructor(
    protected readonly identity: EventIdentity,
    protected state: EventState,
  ) {}

  get id(): string {
    return this.identity.id;
  }

  get number(): string {
    return this.identity.number;
  }

  get legalEntityId(): string {
    return this.identity.legalEntityId;
  }

  get title(): string {
    return this.state.content.details.title.fr;
  }

  /** Le numéro et le premier jour : les dates d'un rendez-vous ont toutes le même titre. */
  get label(): string {
    const [first] = this.state.content.sessions;
    return first === undefined
      ? this.number
      : `${this.number} (${instantToLocal(first.startsAt).day})`;
  }

  get slug(): string {
    return this.state.content.details.slug;
  }

  get status(): EventStatus {
    return this.state.standing.status;
  }

  get archiveReason(): SetAsideReason | null {
    return this.state.standing.archiveReason;
  }

  get version(): number {
    return this.state.version;
  }

  /** Le créneau et le jour qui l'ont créée ; `null` : un événement isolé. */
  get occurrence(): Pick<DateOrigin, "slotId" | "day"> | null {
    const { origin } = this.state;
    return origin === null ? null : { slotId: origin.slotId, day: origin.day };
  }

  /** Le jour du calendrier qui l'a créée ; `null` : un événement isolé. */
  get originDay(): string | null {
    return this.state.origin?.day ?? null;
  }

  get handEdited(): boolean {
    return this.state.origin?.handEdited ?? false;
  }

  get theme(): ThemeCopy<LocalizedText> {
    const { themeId, posterUrl, text } = this.state.content.details;
    return { themeId, posterUrl, text };
  }

  get venueId(): string | null {
    return this.state.content.details.venueId;
  }

  get payment(): PaymentSettings {
    return this.state.content.payment;
  }

  toPersistence(): EventSnapshot {
    return toSnapshot(this.identity, this.state);
  }

  /** Retient l'état d'après un geste ; `false` : le geste ne changeait rien. */
  protected follow(next: EventState | null): boolean {
    this.state = next ?? this.state;
    return next !== null;
  }
}
