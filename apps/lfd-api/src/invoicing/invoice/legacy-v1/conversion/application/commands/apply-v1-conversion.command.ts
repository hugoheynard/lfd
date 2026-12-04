/**
 * **Convertir** les pièces v1 — reprouve tout, puis convertit tout, ou rien
 * (`plan-conversion-au-back-office.md`, § 4). Une fois par intention.
 */
export class ApplyV1ConversionCommand {
  constructor(
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
