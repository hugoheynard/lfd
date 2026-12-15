import type { StaffPermission } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { LateShipments, type LateShipment } from "../domain/ports/late-shipments.js";

/** Ceux qui suivent les achats et relancent le transporteur. */
const AUDIENCE: StaffPermission = "folie_shop_purchasing:write";
const KIND = "folie_shop.shipment_late";
/** L'écran d'un conteneur, au back-office. */
const screenOf = (shipmentId: string): string => `/folie-shop/achats/conteneurs/${shipmentId}`;

/** Au plus autant de retards par passage : la nuit suivante reprend le reste. */
export const LATENESS_SWEEP_BATCH = 200;

/** Les retards signalés par ce passage, pas ceux qu'un autre avait déjà dits. */
export interface LatenessSweepReport {
  readonly noticed: number;
}

export class SweepLateShipmentsCommand {}

/**
 * **Le balayage des retards** (`plan-stock.md`, § 4.4), appelé par la passe
 * nocturne du Worker : un avis dans la cloche par conteneur devenu en retard,
 * un seul par conteneur et par date prévue. Une date repoussée puis dépassée
 * sonne donc de nouveau.
 *
 * L'avis d'abord, la marque ensuite : une panne entre les deux rejoue l'avis,
 * que sa clé d'idempotence empêche de sonner deux fois. L'inverse perdrait le
 * retard.
 *
 * @sans-journal geste machine : aucun fait métier ne change, seule la cloche sonne.
 */
@CommandHandler(SweepLateShipmentsCommand)
export class SweepLateShipmentsHandler implements ICommandHandler<
  SweepLateShipmentsCommand,
  LatenessSweepReport
> {
  constructor(
    private readonly late: LateShipments,
    private readonly notifier: StaffNotifier,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<LatenessSweepReport> {
    const at = this.clock.now();
    const today = instantToLocal(at).day;
    let noticed = 0;
    for (const shipment of await this.late.unnoticed(today, LATENESS_SWEEP_BATCH)) {
      await this.ring(shipment, at);
      if (await this.late.markNoticed(shipment, at)) {
        noticed += 1;
      }
    }
    return { noticed };
  }

  private ring(shipment: LateShipment, at: Date): Promise<void> {
    const { id, reference, carrier, expectedArrivalOn } = shipment;
    const [year, month, day] = expectedArrivalOn.split("-");
    const by = carrier === null ? "" : ` (${carrier})`;
    return this.notifier.notify([
      {
        kind: KIND,
        subject: `Conteneur ${reference} en retard`,
        body: `Le conteneur ${reference}${by} était prévu le ${day}/${month}/${year} et n'est pas arrivé. Changez son arrivée prévue, ou constatez son arrivée.`,
        link: screenOf(id),
        idempotencyKey: `notification:${KIND}:${id}:${expectedArrivalOn}`,
        occurredAt: at,
        audience: AUDIENCE,
      },
    ]);
  }
}
