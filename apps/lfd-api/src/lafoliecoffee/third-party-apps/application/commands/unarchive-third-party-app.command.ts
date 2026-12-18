/** Désarchiver une application tierce : elle est de nouveau proposée à la saisie. */
export class UnarchiveThirdPartyAppCommand {
  constructor(
    readonly appId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
