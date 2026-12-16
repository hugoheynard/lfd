import type { JudgedPieces } from "../entities/customer-return.js";

/** Un retour client, son entrepôt nommé. */
export interface CustomerReturnDetail {
  readonly id: string;
  readonly reference: string;
  readonly orderLineRef: string;
  readonly warehouse: { readonly id: string; readonly name: string };
  readonly receivedBy: string;
  readonly receivedAt: Date;
  /** Par SKU ; `locationId` à `null` : la pièce est perdue. */
  readonly lines: readonly (JudgedPieces & { readonly locationId: string | null })[];
}

/** Le port de lecture des retours clients. Aucune valeur. */
export abstract class CustomerReturnReader {
  /** Les derniers, les plus récents d'abord ; `orderLineRef` absent : tous. */
  abstract list(filter: {
    readonly limit: number;
    readonly orderLineRef?: string | undefined;
  }): Promise<readonly CustomerReturnDetail[]>;

  abstract one(id: string): Promise<CustomerReturnDetail | null>;
}
