import { Injectable } from "@nestjs/common";

import {
  PublishedLegalTexts,
  type LegalTextRef,
} from "../../../../legal-texts/channels/readings/index.js";
import { TermsInForce } from "../../channels/terms-in-force.js";
import { salesTermsOf, siteText } from "../domain/legal-holders.js";

@Injectable()
export class PublishedTermsInForce extends TermsInForce {
  constructor(private readonly texts: PublishedLegalTexts) {
    super();
  }

  salesTermsOf(legalEntityId: string): Promise<string | null> {
    return this.versionOf(salesTermsOf(legalEntityId));
  }

  termsOfUse(): Promise<string | null> {
    return this.versionOf(siteText("terms_of_use"));
  }

  private async versionOf(ref: LegalTextRef): Promise<string | null> {
    return (await this.texts.inForce(ref))?.versionId ?? null;
  }
}
