import { Inject, Injectable } from "@nestjs/common";

import { PrismaService } from "./prisma.service.js";
import type { CountedPrismaClient } from "./counted-prisma.js";
import { CommitQueue, currentTransaction, runInTransaction } from "./transaction.store.js";

/**
 * Une **unité de travail** : tout ce qui s'écrit à l'intérieur part ensemble,
 * ou rien ne part.
 *
 * C'est ce qui rend une trace **bloquante**. Le journal n'est plus un témoin
 * qu'on écrit à côté et qui peut manquer en silence : il est dans la même
 * transaction que la décision qu'il décrit. Un échec d'écriture du journal
 * annule l'enregistrement — c'est la contrepartie voulue, et elle doit se
 * lire, parce qu'elle fait du journal un point de panne du métier.
 *
 * **Garder la transaction COURTE.** Une transaction interactive a un délai
 * maximal, et derrière le pooler mutualisé une
 * transaction tient en plus, tout le temps qu'elle dure, l'une des quinze
 * connexions du pool de l'instance (`prisma.service.ts`, `max: 15` depuis le
 * 2026-10-30 — cinq avant ; vérifié le 2026-11-06). Le délai, lui, est celui
 * de Prisma par défaut (5 s) : `$transaction` est ouvert sans option. On n'enveloppe donc que l'écriture et sa trace — jamais un appel
 * réseau tiers (le mailer, un canal de publication), qui tiendrait la
 * transaction ouverte le temps d'un aller-retour hors de notre contrôle.
 *
 * Abstraite : les handlers en dépendent, l'adaptateur Prisma l'implémente. Un
 * handler qui injecterait le client concret ne pourrait plus se tester sans
 * base — et c'est exactement ce que ces tests-là ne doivent pas demander.
 */
export abstract class UnitOfWork {
  abstract run<T>(work: () => Promise<T>, options?: UnitOfWorkOptions): Promise<T>;
}

/** Ce qu'une unité de travail peut demander de plus que le défaut. */
export interface UnitOfWorkOptions {
  /**
   * Le délai de la transaction, en millisecondes, à la place des 5 s de
   * Prisma. Réservé à une unité dont le volume grandit avec la journée ; sans
   * effet quand l'unité en rejoint une autre, déjà ouverte avec son délai.
   */
  readonly timeoutMs?: number;
  /**
   * L'erreur nommée à lever quand la transaction expire, à la place de
   * l'erreur technique du client (P2028) : un refus que l'écran sait dire,
   * plutôt qu'un 500. Rien n'est écrit, comme pour toute unité annulée.
   */
  readonly onTimeout?: () => Error;
}

/** Le code du client Prisma pour une transaction interactive expirée ou refermée. */
const TRANSACTION_EXPIRED = "P2028";

/** Vrai pour l'erreur que lève le client quand la transaction a dépassé son délai. */
export function isTransactionExpired(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === TRANSACTION_EXPIRED
  );
}

@Injectable()
export class PrismaUnitOfWork extends UnitOfWork {
  constructor(@Inject(PrismaService) private readonly prisma: CountedPrismaClient) {
    super();
  }

  /**
   * Exécute `work` dans une transaction. Déjà dans une transaction, on **rejoint
   * celle en cours** plutôt que d'en ouvrir une seconde : Prisma ne sait pas
   * imbriquer, et deux unités de travail concurrentes sur le même flux
   * signifieraient qu'une moitié peut être annulée sans l'autre.
   *
   * Les rappels d'après validation (`AfterCommit`) s'accrochent donc à l'unité
   * la plus externe : seule elle valide. Sa file n'est vidée qu'une fois
   * `$transaction` résolu — une unité qui échoue ne les exécute jamais.
   */
  async run<T>(work: () => Promise<T>, options: UnitOfWorkOptions = {}): Promise<T> {
    if (currentTransaction() !== undefined) {
      return work();
    }
    const commits = new CommitQueue();
    let result: T;
    try {
      result = await this.prisma.$transaction(
        (tx) => runInTransaction(tx, work, commits),
        options.timeoutMs === undefined ? undefined : { timeout: options.timeoutMs },
      );
    } catch (error: unknown) {
      if (options.onTimeout !== undefined && isTransactionExpired(error)) {
        throw options.onTimeout();
      }
      throw error;
    }
    commits.flush();
    return result;
  }
}
