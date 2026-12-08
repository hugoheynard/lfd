import { HolderAccountEmailReader } from "../../../domain/ports/holder-account-email.reader.js";

/**
 * Le compte détenteur, tel qu'on le fixe pour un test : `null` = aucun
 * rattachement `owner` (l'adresse reste alors éditable).
 */
export class FixedHolderAccountEmail extends HolderAccountEmailReader {
  readonly asked: string[] = [];

  constructor(private readonly email: string | null) {
    super();
  }

  holderAccountEmailOf(companyId: string): Promise<string | null> {
    this.asked.push(companyId);
    return Promise.resolve(this.email);
  }
}
