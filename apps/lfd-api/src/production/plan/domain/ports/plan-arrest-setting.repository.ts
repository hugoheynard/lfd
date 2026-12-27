import type { PlanArrestSetting } from "../entities/plan-arrest-setting.js";

/** L'auteur du réglage : l'id de fiche, et son nom figé (`null` : la fiche n'en porte pas). */
export interface PlanArrestSettingAuthor {
  readonly staffUserId: string;
  readonly name: string | null;
}

/** Port d'**écriture** de qui arrête le plan : une ligne, remplacée, auteur figé. */
export abstract class PlanArrestSettingRepository {
  abstract save(
    setting: PlanArrestSetting,
    at: Date,
    author: PlanArrestSettingAuthor,
  ): Promise<void>;
}
