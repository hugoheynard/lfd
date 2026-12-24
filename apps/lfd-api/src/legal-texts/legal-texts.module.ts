import { Global, Module } from "@nestjs/common";

import { LegalTexts } from "./channels/gestures/legal-texts.js";
import { LegalDrafts } from "./channels/readings/legal-drafts.js";
import { PublishedLegalTexts } from "./channels/readings/published-legal-texts.js";
import { LegalTextGestures } from "./text/application/legal-text-gestures.js";
import { LegalTextRepository } from "./text/domain/legal-text.repository.js";
import {
  PrismaLegalDrafts,
  PrismaPublishedLegalTexts,
} from "./text/infrastructure/prisma-legal-text.readings.js";
import { PrismaLegalTextRepository } from "./text/infrastructure/prisma-legal-text.repository.js";

/**
 * **Les textes légaux**, partagés par les applications (`documentation/legal/les-textes-legaux.md`) :
 * un brouillon, des versions publiées qui ne changent plus, et de quoi relire celle qui a été
 * acceptée. Il ne sait ni qui vend, ni qui peut écrire : l'application le vérifie.
 *
 * Aucune route. **Global**, comme `legal-entities` : une application n'importe que
 * `legal-texts/channels/`, jamais ce module.
 */
@Global()
@Module({
  providers: [
    { provide: LegalTextRepository, useClass: PrismaLegalTextRepository },
    { provide: LegalTexts, useClass: LegalTextGestures },
    { provide: PublishedLegalTexts, useClass: PrismaPublishedLegalTexts },
    { provide: LegalDrafts, useClass: PrismaLegalDrafts },
  ],
  exports: [LegalTexts, PublishedLegalTexts, LegalDrafts],
})
export class LegalTextsModule {}
