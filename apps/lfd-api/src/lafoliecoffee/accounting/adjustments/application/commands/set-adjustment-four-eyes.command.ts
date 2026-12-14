/**
 * **« Validation à quatre yeux »**, allumée ou éteinte par la comptabilité
 * (`le-pointage-et-les-rattrapages.md`).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class SetAdjustmentFourEyesCommand {
  constructor(
    readonly enabled: boolean,
    readonly staffUserId: string,
  ) {}
}
