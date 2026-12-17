import { Module } from "@nestjs/common";

/**
 * **Folie Event** — la billetterie événementielle
 * (`documentation/folie-event/concept.md`).
 *
 * La racine du bloc : chaque sous-contexte s'y montera, sous le préfixe
 * `/folie-event`, pour que le bloc puisse partir dans sa propre application
 * comme la Folie Shop. Elle est vide et `AppModule` ne la monte pas : rien
 * n'est servi tant que le premier lot n'est pas bâti.
 *
 * À ne pas confondre avec `events/`, qui range les journées d'event du fournil
 * et ne vend rien.
 */
@Module({})
export class FolieEventModule {}
