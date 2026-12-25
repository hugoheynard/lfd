import { Module } from "@nestjs/common";

import { OrderOpeningReader } from "./domain/ports/order-opening.reader.js";
import { PrismaOrderOpeningReader } from "./infrastructure/prisma-order-opening.reader.js";

/**
 * **Le réglage d'ouverture en vigueur, sans rien d'autre.**
 *
 * La vitrine le lit (`CatalogModule` : une opération montrée seule aux
 * particuliers), et `OrderOpeningModule` importe `CatalogModule` pour juger
 * l'opération choisie : l'importer en retour fermerait un cycle. Ce module-ci
 * n'importe rien ; `OrderOpeningModule` le réexporte.
 */
@Module({
  providers: [{ provide: OrderOpeningReader, useClass: PrismaOrderOpeningReader }],
  exports: [OrderOpeningReader],
})
export class OrderOpeningInForceModule {}
