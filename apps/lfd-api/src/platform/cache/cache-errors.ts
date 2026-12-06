import { TechnicalError } from "../shared/errors/app-error.js";

/**
 * Un `StampedCache` mal déclaré : sujet absent du registre, audience vide,
 * capacité qui n'est pas un entier positif. Levée au démarrage, à la
 * construction : un cache qui ne sait pas ce qui le rend faux ni à qui il
 * sert ne doit jamais servir.
 */
export class StampedCacheMisdeclaredError extends TechnicalError {
  constructor(problem: string) {
    super(
      "STAMPED_CACHE_MISDECLARED",
      `Cache sous estampille mal déclaré : ${problem}. Corrigez sa déclaration ` +
        "(sujet inscrit dans platform/cache/cache-subjects.ts, audience, capacité).",
    );
  }
}

/** Ce qu'une déclaration doit tenir avant qu'un magasin soit ouvert pour elle. */
export function assertDeclared(declaration: {
  readonly subject: string;
  readonly audience: string;
  readonly capacity: number;
}): void {
  if (declaration.subject.trim() === "") {
    throw new StampedCacheMisdeclaredError("le sujet est vide");
  }
  if (declaration.audience.trim() === "") {
    throw new StampedCacheMisdeclaredError(
      `l'audience du sujet « ${declaration.subject} » est vide`,
    );
  }
  if (!Number.isInteger(declaration.capacity) || declaration.capacity <= 0) {
    throw new StampedCacheMisdeclaredError(
      `la capacité du sujet « ${declaration.subject} » doit être un entier positif`,
    );
  }
}

/**
 * Un chargement groupé qui n'a pas rendu toutes les clés demandées. Son
 * contrat est de répondre pour chacune (une absence se dit par sa propre
 * valeur, `null` par exemple) : une clé oubliée serait rangée vide, puis
 * servie comme une réponse.
 */
export class StampedBatchIncompleteError extends TechnicalError {
  constructor(key: string) {
    super(
      "STAMPED_BATCH_INCOMPLETE",
      `Le chargement groupé d'un cache sous estampille n'a rien rendu pour « ${key} ». ` +
        "Il doit répondre pour chaque clé demandée.",
    );
  }
}
