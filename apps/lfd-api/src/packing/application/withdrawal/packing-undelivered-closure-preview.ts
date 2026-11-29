import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { BusinessError } from "../../../platform/shared/errors/app-error.js";
import { Clock } from "../../../platform/time/clock.js";
import { undeliveredGoodsOf } from "../../domain/services/undelivered-goods.js";
import {
  UndeliveredClosurePreviewReader,
  type UndeliveredClosurePreview,
  type UndeliveredSheetPreview,
} from "../../channels/commerce/index.js";
import { BinDesk } from "../../channels/delivery/index.js";
import {
  UndeliveredSheetReader,
  type UndeliveredSheetFacts,
} from "../../domain/ports/undelivered-sheet.reader.js";

/**
 * L'implémentation de l'aperçu de l'annulation constatée — cf.
 * {@link UndeliveredClosurePreviewReader}. Les mêmes questions que le geste
 * (`PackingSheetWithdrawalDesk.closeUndelivered`), dans le même ordre, sans
 * verrou de feuille et sans écriture : une feuille retirée, l'ancien poste,
 * puis les bacs vivants (`BinDesk.liveBins`) encore à portée de main
 * (`BinDesk.assertAtHand`, la règle de l'annulation d'un bac). L'instant de
 * fermeture du bac et le sort de la marchandise (`undeliveredGoodsOf`, au
 * jour de Paris de l'horloge) l'accompagnent, quelle que soit la réponse.
 */
@Injectable()
export class PackingUndeliveredClosurePreview extends UndeliveredClosurePreviewReader {
  constructor(
    private readonly sheets: UndeliveredSheetReader,
    private readonly bins: BinDesk,
    private readonly clock: Clock,
  ) {
    super();
  }

  async previewOf(serviceDay: string, orderId: string): Promise<UndeliveredSheetPreview> {
    const goods = undeliveredGoodsOf(serviceDay, instantToLocal(this.clock.now()).day);
    const facts = await this.sheets.factsOf(serviceDay, orderId);
    if (facts === null || facts.withdrawn) {
      return { verdict: "closable", packedAt: null, goods };
    }
    return { verdict: await this.verdictOf(orderId, facts), packedAt: facts.packedAt, goods };
  }

  private async verdictOf(
    orderId: string,
    facts: UndeliveredSheetFacts,
  ): Promise<UndeliveredClosurePreview> {
    if (!facts.listed) {
      return "counted_sheet";
    }
    const live = [...(await this.bins.liveBins(facts.liveBinIds))];
    if (live.length === 0) {
      return "closable";
    }
    try {
      await this.bins.assertAtHand(orderId, live);
      return "closable";
    } catch (refusal) {
      if (refusal instanceof BusinessError) {
        return "delivery_bin_loaded";
      }
      throw refusal;
    }
  }
}
