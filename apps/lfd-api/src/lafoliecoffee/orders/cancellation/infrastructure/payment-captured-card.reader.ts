import { Injectable } from "@nestjs/common";

import { CardSettlementReader } from "../../../../payment/channels/requests/index.js";
import { orderCardSubject } from "../../application/services/order-card-subject.js";
import { CapturedCardReader } from "../domain/ports/captured-card.reader.js";

/**
 * L'encaissé par carte d'une commande, lu à la position du bloc `payment`
 * (`chargedCents`) — la lecture même dont `OrderCardRefundReadings` tire le
 * reste à rendre. Dans la transaction de l'appelant quand il en a une : sous
 * le verrou de la ligne `orders`, la position ne bouge plus.
 */
@Injectable()
export class PaymentCapturedCardReader extends CapturedCardReader {
  constructor(private readonly cards: CardSettlementReader) {
    super();
  }

  async capturedCentsOf(orderId: string): Promise<number> {
    const [position] = await this.cards.positionOf([orderCardSubject(orderId)]);
    return position?.chargedCents ?? 0;
  }
}
