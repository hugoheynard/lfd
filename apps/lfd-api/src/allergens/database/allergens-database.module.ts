import { Module } from "@nestjs/common";

import { PrismaService } from "../../platform/database/prisma.service.js";
import { AllergensPrismaService } from "./allergens-prisma.service.js";

/** Un **alias** de l'unique client, réservé au bloc : jamais `@Global`. */
@Module({
  providers: [{ provide: AllergensPrismaService, useExisting: PrismaService }],
  exports: [AllergensPrismaService],
})
export class AllergensDatabaseModule {}
