import type { StaffPermission } from "@lfd/backoffice-contracts";
import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { LateTransfersSweep } from "../../channels/late-transfers.sweep.js";
import { LateTransfers, type LateTransfer } from "../domain/ports/late-transfers.js";

/** Ceux qui préparent et réceptionnent les transferts. */
const AUDIENCE: StaffPermission = "folie_shop_stock:write";
const KIND = "folie_shop.transfer_late";
/** L'écran d'un transfert, au back-office. */
const screenOf = (transferId: string): string => `/folie-shop/stock/transferts/${transferId}`;

/** Au plus autant de retards par passage : la nuit suivante reprend le reste. */
export const LATE_TRANSFERS_BATCH = 200;

/**
 * Un avis dans la cloche par transfert devenu en retard, un seul par transfert
 * et par date prévue (`plan-stock.md`, § 10.2), comme pour un conteneur. Une
 * date repoussée puis dépassée sonne de nouveau.
 *
 * L'avis d'abord, la marque ensuite : une panne entre les deux rejoue l'avis,
 * que sa clé d'idempotence empêche de sonner deux fois. L'inverse perdrait le
 * retard.
 */
@Injectable()
export class LateTransferNotices extends LateTransfersSweep {
  constructor(
    private readonly late: LateTransfers,
    private readonly notifier: StaffNotifier,
    private readonly clock: Clock,
  ) {
    super();
  }

  async sweep(): Promise<number> {
    const at = this.clock.now();
    let noticed = 0;
    for (const transfer of await this.late.unnoticed(
      instantToLocal(at).day,
      LATE_TRANSFERS_BATCH,
    )) {
      await this.ring(transfer, at);
      if (await this.late.markNoticed(transfer, at)) {
        noticed += 1;
      }
    }
    return noticed;
  }

  private ring(transfer: LateTransfer, at: Date): Promise<void> {
    const { id, reference, originName, destinationName, expectedArrivalOn } = transfer;
    const [year, month, day] = expectedArrivalOn.split("-");
    return this.notifier.notify([
      {
        kind: KIND,
        subject: `Transfert ${reference} en retard`,
        body: `Le transfert ${reference}, de ${originName} vers ${destinationName}, était prévu le ${day}/${month}/${year} et n'est pas réceptionné. Changez son arrivée prévue, ou réceptionnez-le.`,
        link: screenOf(id),
        idempotencyKey: `notification:${KIND}:${id}:${expectedArrivalOn}`,
        occurredAt: at,
        audience: AUDIENCE,
      },
    ]);
  }
}
