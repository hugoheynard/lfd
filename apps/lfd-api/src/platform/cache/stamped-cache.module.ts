import { Global, Module } from "@nestjs/common";

import { CACHE_SUBJECTS } from "./cache-subjects.js";
import { LruStampedStores } from "./lru-stamped-store.js";
import { PrismaStampSource } from "./prisma-stamp-source.js";
import { PrismaWriteSignal } from "./prisma-write-signal.js";
import { CACHE_SUBJECT_REGISTRY, StampedCaches } from "./stamped-caches.js";
import { StampedStores } from "./stamped-store.js";
import { StampSource } from "./stamp-source.js";
import { WriteSignal } from "./write-signal.js";

/**
 * **Les caches sous estampille**, technique pure. `@Global` comme les mesures :
 * le propriétaire d'un sujet crée son cache dans son adaptateur, quel que soit
 * son bloc, sans réimporter.
 *
 * 🔴 Le signal d'écriture pointe l'instance que le client Prisma alimente
 * (`useExisting`, fournie par `DatabaseModule`) : une seconde instance ne
 * verrait jamais une écriture.
 */
@Global()
@Module({
  providers: [
    { provide: CACHE_SUBJECT_REGISTRY, useValue: CACHE_SUBJECTS },
    { provide: StampSource, useClass: PrismaStampSource },
    { provide: WriteSignal, useExisting: PrismaWriteSignal },
    { provide: StampedStores, useClass: LruStampedStores },
    StampedCaches,
  ],
  exports: [StampedCaches],
})
export class StampedCacheModule {}
