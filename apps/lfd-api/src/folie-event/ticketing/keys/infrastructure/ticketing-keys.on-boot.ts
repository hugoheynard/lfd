import { Injectable, Logger, type OnApplicationBootstrap } from "@nestjs/common";

import { TicketingKeysUpkeep } from "../domain/ports/ticketing-keys-upkeep.js";

/** Le temps laissé aux clés avant que l'API serve quoi qu'il arrive. */
const KEYS_BOOT_WAIT_MS = 5_000;

/**
 * **Les clés de la billetterie, au démarrage** (`plan-cles-des-billets.md`,
 * § 4) : chargées, et créées au tout premier. L'attente est bornée, et une panne
 * n'arrête rien : la boutique ne dépend pas de la billetterie. L'intercepteur et
 * le balayage des sélections réessaient ensuite.
 */
@Injectable()
export class TicketingKeysOnBoot implements OnApplicationBootstrap {
  private readonly logger = new Logger(TicketingKeysOnBoot.name);

  constructor(private readonly keys: TicketingKeysUpkeep) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!(await settlesWithin(this.keys.retryIfMissing(), KEYS_BOOT_WAIT_MS))) {
      this.logger.error(
        "Les clés de la billetterie tardent à se charger : l'API démarre sans les attendre.",
      );
    }
  }
}

/** Attend `work` au plus `waitMs` ; `false` s'il n'a pas fini, et il continue alors seul. */
export async function settlesWithin(work: Promise<void>, waitMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, waitMs);
  });
  try {
    return await Promise.race([work.then(() => true), late]);
  } finally {
    clearTimeout(timer);
  }
}
