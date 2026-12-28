import { staffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import type { LockedEvent } from "../../../programme/channels/index.js";
import type { PurchaseSnapshot } from "../domain/purchase.js";

/** Pourquoi une commande payée n'a pas donné de billets. Des valeurs écrites. */
export type UnfulfilledReason = "no_seat" | "event_cancelled" | "session_removed" | "resale_gone";

const UNFULFILLED = "folie_event_purchase.unfulfilled";
const OVERBOOKED = "folie_event_purchase.overbooked";
const CENTS_PER_EURO = 100;

/** L'écran de l'événement, où vit la liste « À rembourser ». */
function screenOf(eventId: string): string {
  return `/folie-event/evenements/${eventId}`;
}

function euros(cents: number): string {
  const rest = String(cents % CENTS_PER_EURO).padStart(2, "0");
  return `${String(Math.trunc(cents / CENTS_PER_EURO))},${rest} €`;
}

const BECAUSE: Readonly<Record<UnfulfilledReason, string>> = {
  no_seat: "le paiement est arrivé après la fin du délai, et il ne restait plus de place",
  event_cancelled: "la soirée est annulée",
  session_removed: "la séance n'est plus au programme",
  resale_gone: "un billet en revente qu'elle contenait n'était plus à vendre",
};

/**
 * **La cloche de Folie Event** (`plan-e4.md`, § 5.3 et § 13, point 5), adressée
 * à qui tient la liste des inscrits : une commande payée sans billets, à
 * rembourser à la main ; des places reprises au-delà de la jauge. Le fait de
 * la commande payée sans billets s'inscrit au journal dans la même
 * transaction. La clé dédoublonne : un encaissement rejoué ne sonne pas deux fois.
 */
@Injectable()
export class PurchaseBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly journal: Journal,
    private readonly names: EntityNames,
    private readonly clock: Clock,
  ) {}

  async unfulfilled(
    purchase: PurchaseSnapshot,
    event: LockedEvent,
    reason: UnfulfilledReason,
  ): Promise<void> {
    await this.notifier.notify([
      {
        kind: UNFULFILLED,
        subject: `Commande payée sans billets — ${event.number}`,
        body:
          `Une commande de ${euros(purchase.totalCents)} est payée, mais ${BECAUSE[reason]} : ` +
          "à rembourser à la main dans le tableau de bord du prestataire, puis « Remboursé à la main ».",
        link: screenOf(purchase.eventId),
        idempotencyKey: `notification:${UNFULFILLED}:${purchase.id}`,
        occurredAt: this.clock.now(),
        audience: staffPermission("folie_event_guests", "read"),
      },
    ]);
    await this.journal.append({
      type: UNFULFILLED,
      subjectType: "folie_event_purchase",
      subjectId: purchase.id,
      payload: {
        subjectLabel: event.number,
        legalEntityId: purchase.legalEntityId,
        legalEntity:
          (await this.names.namesOf([purchase.legalEntityId])).get(purchase.legalEntityId) ?? null,
        eventId: purchase.eventId,
        totalCents: purchase.totalCents,
        reason,
      },
      idempotencyKey: `${UNFULFILLED}:${purchase.id}`,
    });
  }

  async overbooked(purchase: PurchaseSnapshot, event: LockedEvent): Promise<void> {
    await this.notifier.notify([
      {
        kind: OVERBOOKED,
        subject: `Jauge dépassée — ${event.number}`,
        body:
          "Un paiement arrivé après la fin du délai a repris des places au-delà de la jauge, " +
          "comme le réglage de la soirée le demande : vérifiez l'accueil.",
        link: screenOf(purchase.eventId),
        idempotencyKey: `notification:${OVERBOOKED}:${purchase.id}`,
        occurredAt: this.clock.now(),
        audience: staffPermission("folie_event_guests", "read"),
      },
    ]);
  }
}
