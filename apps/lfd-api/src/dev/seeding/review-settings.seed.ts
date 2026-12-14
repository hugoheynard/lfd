import type { CommandBus } from "@nestjs/cqrs";

import { SetAdjustmentFourEyesCommand } from "../../lafoliecoffee/accounting/adjustments/application/commands/set-adjustment-four-eyes.command.js";
import { ReviewSafeguardsBothOffError } from "../../lafoliecoffee/accounting/adjustments/domain/errors/review-safeguard-errors.js";
import type { PrismaClient } from "../../platform/database/client/client.js";
import { SEED_STAFF_SUB } from "./order-placing.seed.js";

/** Ce que le semis des réglages de relecture lit et appelle. */
export interface ReviewSettingsContext {
  readonly prisma: PrismaClient;
  readonly commands: CommandBus;
}

/**
 * **La validation à quatre yeux, éteinte sur un poste de développement**
 * (`le-pointage-et-les-rattrapages.md`) : la migration la pose allumée,
 * l'état de la production ; une base vierge part éteinte, le pointage —
 * allumé par sa propre migration — relisant le bon avant la facture.
 *
 * Par la COMMANDE : elle tient la règle « les deux ne s'éteignent pas
 * ensemble ». Seule la ligne posée par la migration (sans auteur) est
 * éteinte : un réglage changé à la main sur le poste survit au semis. Un
 * pointage éteint sur ce poste laisse le réglage allumé, et le semis le dit.
 */
export async function seedReviewSettings({
  prisma,
  commands,
}: ReviewSettingsContext): Promise<void> {
  const current = await prisma.adjustmentFourEyes.findUnique({
    where: { id: "four_eyes" },
    select: { changedByStaffId: true },
  });
  if (current !== null && current.changedByStaffId !== null) {
    console.log("· Validation à quatre yeux déjà réglée à la main — inchangée.");
    return;
  }
  try {
    await commands.execute(new SetAdjustmentFourEyesCommand(false, SEED_STAFF_SUB));
    console.log("✓ Validation à quatre yeux éteinte — le pointage relit les corrections.");
  } catch (error) {
    if (!(error instanceof ReviewSafeguardsBothOffError)) {
      throw error;
    }
    console.warn(
      "⚠ Validation à quatre yeux laissée allumée : le pointage ne retient pas la facture " +
        "sur ce poste. Allumez-le (Comptabilité › Pointage), puis relancez le semis.",
    );
  }
}
