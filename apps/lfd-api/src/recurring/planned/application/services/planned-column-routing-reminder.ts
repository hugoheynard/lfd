import type { StaffPermission } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { BasketBuyerStanding } from "../../../channels/commerce/basket-buyer-standing.js";
import type { PlannedColumn } from "../../domain/entities/planned-column.js";

/** Ceux qui gèrent les commandes automatiques des pros, comme pour un refus ou un manqué. */
const AUDIENCE: StaffPermission = "b2b_subscriptions:read";
const KIND = "recurring.planned_column_unrouted";

const DAY_LABEL = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

const TIME_LABEL = new Intl.DateTimeFormat("fr-FR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/**
 * **Le rappel d'une commande planifiée sans mode ni heure** : remplie, elle
 * sera manquée à son gel si rien n'est choisi. La cloche sonne pour ceux qui
 * gèrent les paniers des pros, qui appellent le client — le client ne reçoit
 * pas d'e-mail (décidé par Hugo le 2026-12-06).
 *
 * Une notice par colonne et par instant de gel : le balayage la redemande à
 * chaque passage, l'anti-doublon de la cloche la garde unique ; un gel qui
 * bouge la fait sonner de nouveau, à sa nouvelle heure.
 */
@Injectable()
export class PlannedColumnRoutingReminder {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly buyers: BasketBuyerStanding,
  ) {}

  async remind(column: PlannedColumn, freezesAt: Date, at: Date): Promise<void> {
    const { companyId } = column.snapshot();
    const company = (await this.buyers.companyName(companyId)) ?? companyId;
    const day = DAY_LABEL.format(new Date(`${column.serviceDay.value}T00:00:00.000Z`));
    const time = TIME_LABEL.format(freezesAt);
    await this.notifier.notify([
      {
        kind: KIND,
        subject: `Commande planifiée sans mode ni heure — ${company}, ${day}`,
        body:
          `Le client a rempli sa commande du ${day} sans choisir de mode ni d'heure. ` +
          `Elle sera manquée à ${time} si rien n'est choisi : appelez le client.`,
        // Avant le gel, la colonne n'est pas encore dans la liste à reprendre :
        // la fiche de la société, d'où l'on appelle le client.
        link: `/comptes-clients/${companyId}`,
        idempotencyKey: `notification:${KIND}:${column.id}:${freezesAt.toISOString()}`,
        occurredAt: at,
        audience: AUDIENCE,
      },
    ]);
  }
}
