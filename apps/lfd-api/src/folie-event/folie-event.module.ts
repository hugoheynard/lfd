import { Module } from "@nestjs/common";
import { RouterModule } from "@nestjs/core";

import { FolieEventProgrammeModule } from "./programme/programme.module.js";
import { FolieEventTicketingModule } from "./ticketing/ticketing.module.js";

/**
 * **Folie Event** — la billetterie événementielle
 * (`documentation/folie-event/concept.md`).
 *
 * La racine du bloc : chaque sous-contexte s'y monte, sous le préfixe
 * `/folie-event`, pour que le bloc puisse partir dans sa propre application
 * comme la Folie Shop, sans qu'une route ne change d'adresse.
 *
 * À ne pas confondre avec `events/`, qui range les journées d'event du fournil
 * et ne vend rien.
 */
@Module({
  imports: [
    FolieEventProgrammeModule,
    FolieEventTicketingModule,
    RouterModule.register([
      {
        path: "folie-event",
        children: [FolieEventProgrammeModule, FolieEventTicketingModule],
      },
    ]),
  ],
})
export class FolieEventModule {}
