import type { DurableFact } from "../../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../../platform/outbox/durable-publisher.js";
import {
  SellingSourcesReader,
  type OnlinePlace,
  type SellingSource,
  type ShopSource,
} from "../../domain/ports/selling-sources.reader.js";

/** Les sources ouvertes, réglées par le test, dans l'ordre d'essai. */
export class SettableSources extends SellingSourcesReader {
  readonly rows: SellingSource[] = [];
  hosted: OnlinePlace | null = { id: "o", name: "En ligne" };

  online(id = "o", name = "En ligne"): void {
    this.rows.push({
      ...{ id, name, kind: "online" },
      ...{ pickup: false, shipping: true, safetyStock: 0 },
    });
  }

  shop(id: string, safetyStock = 2, open: Partial<SellingSource> = {}): void {
    this.rows.push({
      ...{ id, name: `Boutique ${id}`, kind: "shop", safetyStock },
      ...{ pickup: true, shipping: true, ...open },
    });
  }

  open(): Promise<readonly SellingSource[]> {
    return Promise.resolve(this.rows);
  }

  shops(): Promise<readonly ShopSource[]> {
    return Promise.resolve([]);
  }

  onlineHostedBy(): Promise<OnlinePlace | null> {
    return Promise.resolve(this.hosted);
  }
}

export class RecordingOutbox extends DurablePublisher {
  readonly facts: DurableFact[] = [];

  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}
