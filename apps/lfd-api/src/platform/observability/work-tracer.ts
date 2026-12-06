import * as Sentry from "@sentry/nestjs";

/**
 * Port **WorkTracer** — « ce morceau de travail porte un nom dans la trace ».
 *
 * Une trace ne montre d'elle-même que les requêtes et les appels réseau : un
 * calcul pur de plusieurs centaines de millisecondes y apparaît comme un trou
 * sans nom. Ce port le nomme, pour qu'on sache où le temps passe avant de
 * chercher à le réduire. Une sonde : le travail tourne et rend son résultat
 * de la même façon, que la trace soit suivie ou non.
 */
export abstract class WorkTracer {
  /** Exécute `work` sous un span `op` nommé `name`, et rend son résultat. */
  abstract trace<T>(op: string, name: string, work: () => T): T;
}

/**
 * Le span part chez Sentry, enfant de la transaction en cours. Hors d'une
 * transaction suivie (`onlyIfParent`), et sans Sentry initialisé, rien ne
 * part : le travail s'exécute seul. Une promesse rendue par `work` ferme le
 * span quand elle se règle (`Sentry.startSpan` l'attend).
 */
export class SentryWorkTracer extends WorkTracer {
  trace<T>(op: string, name: string, work: () => T): T {
    return Sentry.startSpan({ op, name, onlyIfParent: true }, work);
  }
}
