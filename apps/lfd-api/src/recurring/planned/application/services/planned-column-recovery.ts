import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { IsoDate } from "../../../basket/domain/value-objects/iso-date.js";
import {
  PlannedColumnRecovery,
  type PlannedColumnRecoveryRequest,
} from "../../../channels/commerce/planned-column-recovery.js";
import { PlannedColumnVersionConflictError } from "../../domain/errors/planned-column-errors.js";
import {
  PlannedColumnNotFoundForRecoveryError,
  PlannedColumnNotRecoverableError,
} from "../../domain/errors/planned-column-recovery-errors.js";
import { PlannedColumnRepository } from "../../domain/ports/planned-column.repository.js";

/**
 * **La reprise d'une colonne par une commande de l'équipe** — l'implémentation,
 * par le planificateur, du port qu'il publie au commerce. Charge la colonne
 * murée par la société de la commande, la fait passer par `recover`, et
 * l'écrit conditionnée à sa version — dans la transaction ambiante de la
 * commande : le dépôt la rejoint.
 *
 * Une colonne absente ou d'une autre société se dit introuvable (le mur) ;
 * une version changée se dit comme une colonne déjà reprise. Dans tous les
 * cas, le geste de sortie est le même : la détacher.
 */
@Injectable()
export class RepositoryPlannedColumnRecovery extends PlannedColumnRecovery {
  constructor(
    private readonly columns: PlannedColumnRepository,
    private readonly clock: Clock,
  ) {
    super();
  }

  async recover(request: PlannedColumnRecoveryRequest): Promise<void> {
    const column = await this.columns.load(request.companyId, request.columnId);
    if (column === null) {
      throw new PlannedColumnNotFoundForRecoveryError(request.columnId);
    }
    column.recover(request.orderId, IsoDate.fromString(request.serviceDay));
    try {
      await this.columns.save(column, this.clock.now());
    } catch (error) {
      if (error instanceof PlannedColumnVersionConflictError) {
        throw new PlannedColumnNotRecoverableError(request.columnId);
      }
      throw error;
    }
  }
}
