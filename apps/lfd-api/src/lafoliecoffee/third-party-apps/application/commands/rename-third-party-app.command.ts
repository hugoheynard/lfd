/** Renommer une application tierce proposée. */
export class RenameThirdPartyAppCommand {
  constructor(
    readonly appId: string,
    readonly name: string,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
