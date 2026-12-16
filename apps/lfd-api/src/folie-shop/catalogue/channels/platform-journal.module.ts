import { Module } from "@nestjs/common";

import { Journal } from "../../../platform/journal/journal.js";

/**
 * Le journal de la plateforme sous un nom à part, pour que le catalogue et les achats
 * puissent l'envelopper. Leur module lie le jeton `Journal` à son
 * journal annonceur : à l'intérieur de ce module, `Journal` le désigne
 * lui-même, et la plateforme n'y serait plus joignable. Ce module-ci ne lie
 * pas `Journal` : il y voit le journal global, et le rend sous
 * {@link PLATFORM_JOURNAL}.
 */
export const PLATFORM_JOURNAL = Symbol("folie-shop.platform-journal");

@Module({
  providers: [{ provide: PLATFORM_JOURNAL, useExisting: Journal }],
  exports: [PLATFORM_JOURNAL],
})
export class FolieShopPlatformJournalModule {}
