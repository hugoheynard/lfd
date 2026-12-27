import type { ProductionDisplayView, ProductionSettingsView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { ProductionDisplaySettings } from "../../../shared/print/index.js";
import { ProductionTrancheSettings } from "../../../day/index.js";
import { ProductionDisplaySettingsReader } from "../../../shared/print/index.js";
import { ProductionTrancheSettingsReader } from "../../../day/index.js";
import { ProductionSettingsReader } from "../../domain/ports/production-settings.reader.js";
import { latestOrderCutoff } from "../../../day/index.js";
import { todayOf } from "../../../day/index.js";
import { PlanStopRules } from "../services/plan-stop-rules.js";
import { GetProductionSettingsQuery } from "./get-production-settings.query.js";

import { PlanArrestSetting } from "../../domain/entities/plan-arrest-setting.js";
import { PlanArrestSettingReader } from "../../domain/ports/plan-arrest-setting.reader.js";
import { DossierCopySettings } from "../../domain/entities/dossier-copy-settings.js";
import { DossierCopySettingsReader } from "../../domain/ports/dossier-copy-settings.reader.js";

/**
 * **La page Production › Réglages**, en une lecture.
 *
 * L'heure d'arrêt (`automaticClose`) n'est pas un réglage du fournil : elle est
 * servie EN LECTURE, dans les deux modes, telle que l'heure limite générale le fixe, rattrapage compris — la
 * page dit où il se règle. Depuis le lot R3a du réassort (2026-10-21), c'est
 * la plus tardive de cette heure et de l'heure du réassort. Les jours fermés se lisent d'aujourd'hui, à
 * l'heure de la maison : un jour passé n'a plus rien à régler. Les tranches
 * de production (plan des tranches, T1) s'y lisent aussi, défauts compris,
 * et le rangement du fournil (sous-catégories, 2026-10-30).
 */
@QueryHandler(GetProductionSettingsQuery)
export class GetProductionSettingsHandler implements IQueryHandler<
  GetProductionSettingsQuery,
  ProductionSettingsView
> {
  constructor(
    private readonly settings: ProductionSettingsReader,
    private readonly stopRules: PlanStopRules,
    private readonly clock: Clock,
    private readonly tranches: ProductionTrancheSettingsReader,
    private readonly display: ProductionDisplaySettingsReader,
    private readonly copies: DossierCopySettingsReader,
    private readonly arrest: PlanArrestSettingReader,
  ) {}

  async execute(): Promise<ProductionSettingsView> {
    const [rules, closedDays, tranches, display, copies, arrest] = await Promise.all([
      this.stopRules.rules(),
      this.settings.closedDaysFrom(todayOf(this.clock.now())),
      this.tranches.current(),
      this.display.current(),
      this.copies.current(),
      this.arrest.current(),
    ]);
    const posed = tranches ?? ProductionTrancheSettings.defaults();
    const close = latestOrderCutoff(rules);
    return {
      automaticClose:
        close === null ? null : { daysBefore: close.daysBefore, time: close.time.value },
      closedDays,
      tranches: {
        mode: posed.mode,
        fixedTranches: [...posed.fixedTranches],
        waves: posed.waves.map((wave) => ({ ...wave })),
      },
      display: displayView(display ?? ProductionDisplaySettings.defaults()),
      dossierCopies: { ...(copies ?? DossierCopySettings.defaults()).copies },
      planArrest: (arrest ?? PlanArrestSetting.defaults()).choice,
    };
  }
}

/** Le rangement tel que l'écran des réglages le lit. */
function displayView(display: ProductionDisplaySettings): ProductionDisplayView {
  const {
    showSubcategories,
    grouping,
    dossierLineOrder,
    dossierCalendar,
    dossierSheetOrder,
    dossierHiddenParts,
    dossierPublicPickupLayout,
    dossierDeliveryProcedure,
  } = display;
  return {
    showSubcategories,
    grouping,
    dossierLineOrder,
    dossierCalendar,
    dossierSheetOrder,
    dossierHiddenParts: [...dossierHiddenParts],
    dossierPublicPickupLayout,
    dossierDeliveryProcedure,
  };
}
