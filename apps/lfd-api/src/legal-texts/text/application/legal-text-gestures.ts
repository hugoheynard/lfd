import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { Clock } from "../../../platform/time/clock.js";
import { LegalTexts } from "../../channels/gestures/legal-texts.js";
import type { LegalTextRef } from "../../channels/legal-text-ref.js";
import { checkedContent, type LegalContentInput } from "../domain/legal-content.js";
import { LegalTextRepository } from "../domain/legal-text.repository.js";

@Injectable()
export class LegalTextGestures extends LegalTexts {
  constructor(
    private readonly texts: LegalTextRepository,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
  ) {
    super();
  }

  async write(ref: LegalTextRef, content: LegalContentInput, version: number): Promise<boolean> {
    const text = await this.texts.load(ref);
    const changed = text.write(checkedContent(content), version);
    if (changed) {
      await this.texts.save(text);
    }
    return changed;
  }

  async publish(ref: LegalTextRef, version: number, staffUserId: string): Promise<number> {
    const text = await this.texts.load(ref);
    const by = { id: this.ids.next(), at: this.clock.now(), staffUserId };
    const { number } = text.publish(version, by);
    await this.texts.save(text);
    return number;
  }
}
