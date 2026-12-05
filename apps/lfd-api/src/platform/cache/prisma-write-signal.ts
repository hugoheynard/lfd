import { AsyncLocalStorage } from "node:async_hooks";

import { Injectable } from "@nestjs/common";

import type { RequestContext } from "../context/request-context.js";
import { currentRequestContext } from "../context/request-context.store.js";
import { WriteSignal } from "./write-signal.js";

/**
 * Les opérations Prisma qui ne font que lire. Toute autre compte pour une
 * écriture — SQL brut compris (`$queryRaw` peut porter un `UPDATE … RETURNING`) :
 * plus large que nécessaire, jamais trop étroit. C'est **l'opération** qui
 * décide, pas le modèle : le SQL brut n'en a pas.
 */
const READ_OPERATIONS: ReadonlySet<string> = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);

/** Marque la lecture des estampilles elle-même, seule requête brute qui ne compte pas. */
const stampReads = new AsyncLocalStorage<true>();

/**
 * Exécute `read` en le marquant comme la lecture des estampilles.
 *
 * 🔴 La requête est **attendue à l'intérieur** du marquage : une requête
 * Prisma (`$queryRaw`) est une promesse paresseuse, qui ne part qu'au premier
 * `then`. Rendue sans être attendue, elle partait hors du marquage, comptait
 * comme une écriture, et chaque lecture d'estampille faisait relire la
 * suivante.
 */
export function readingStamps<T>(read: () => PromiseLike<T>): Promise<T> {
  return stampReads.run(true, async () => await read());
}

/**
 * {@link WriteSignal} tenu par l'extension `$allOperations` du client
 * (`platform/database/counted-prisma.ts`), qui voit chaque opération, dans
 * une transaction comme hors d'elle.
 *
 * Une écriture est comptée **deux fois** : quand elle part, et quand elle
 * rend la main. Une lecture d'estampille faite pendant l'écriture (par un
 * appel concurrent de la même requête) serait sinon gardée comme si elle la
 * suivait.
 *
 * Les comptes sont accrochés au contexte de la requête par une `WeakMap` :
 * rien ne survit à la requête, rien n'est compté hors d'elle.
 */
@Injectable()
export class PrismaWriteSignal extends WriteSignal {
  private readonly writes = new WeakMap<RequestContext, number>();

  writesInRequest(): number | null {
    const context = currentRequestContext();
    return context === null ? null : (this.writes.get(context) ?? 0);
  }

  /** Vrai si l'opération peut écrire, donc doit faire relire les estampilles. */
  static writes(operation: string): boolean {
    return !READ_OPERATIONS.has(operation) && stampReads.getStore() !== true;
  }

  /** Note une écriture possible dans la requête courante ; rien hors requête. */
  note(): void {
    const context = currentRequestContext();
    if (context !== null) {
      this.writes.set(context, (this.writes.get(context) ?? 0) + 1);
    }
  }
}
