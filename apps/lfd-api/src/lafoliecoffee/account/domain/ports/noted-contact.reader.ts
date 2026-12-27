import type { CompanyContactMode } from "@lfd/backoffice-contracts";

/** Un contact noté, relu du journal. */
export interface StoredNotedContact {
  readonly id: string;
  readonly mode: CompanyContactMode;
  /** Le jour de l'échange, `AAAA-MM-JJ`. */
  readonly date: string;
  /** Déjà annulé. */
  readonly withdrawn: boolean;
}

/** Relit UN contact noté, pour l'annuler. */
export abstract class NotedContactReader {
  /** `null` : aucun contact de ce nom sur CETTE société. */
  abstract find(companyId: string, contactId: string): Promise<StoredNotedContact | null>;
}
