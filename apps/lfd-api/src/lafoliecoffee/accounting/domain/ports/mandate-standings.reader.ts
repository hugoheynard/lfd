/** Où en est le mandat SEPA d'une société — jamais son IBAN ni sa RUM. */
export interface MandateStanding {
  /** `drafted` : édité, pas encore revenu signé ; `signed` : actif. */
  readonly state: "drafted" | "signed";
  /** Le jour de signature du papier, `AAAA-MM-JJ` ; `null` tant qu'il n'est pas signé. */
  readonly signedOn: string | null;
  /** Le papier signé est rangé, scanné. */
  readonly scanned: boolean;
}

/** Ce qu'une société a donné pour être prélevée. */
export interface CompanyDebitPapers {
  readonly hasBankAccount: boolean;
  /** `null` : aucun mandat vivant (jamais édité, ou révoqué). */
  readonly mandate: MandateStanding | null;
}

/**
 * Le RIB et le mandat de **toutes les sociétés**, en une lecture. Déclaré par
 * la comptabilité, implémenté par `payments`, qui possède les deux tables.
 */
export abstract class MandateStandingsReader {
  /** Par société ; une société absente n'a ni RIB ni mandat. */
  abstract all(): Promise<ReadonlyMap<string, CompanyDebitPapers>>;
}
