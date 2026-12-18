/** Archiver une application tierce : elle n'est plus proposée à la saisie. */
export class ArchiveThirdPartyAppCommand {
  constructor(
    readonly appId: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
