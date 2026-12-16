import type {
  DevScenarioNextReport,
  DevScenarioResetReport,
  DevScenarioView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { DevScenarioService } from "../dev-scenario.service.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Le scénario du jour, étape par étape**, depuis la page « Jeu de données »
 * (2026-10-05, `documentation/commandes/architecture-jeu-de-donnees-par-etapes.md` §2).
 *
 * Trois routes et pas de « sauter à » : chaque étape reste un geste court, et
 * l'écran qui enchaîne les `next` sait toujours ce qui est en train de se
 * charger.
 *
 * Même mur que le rechargement (`DevSeedController`) : `b2b_settings`, et la
 * serrure de la base locale dans le service — celle qui rend le geste
 * inexprimable en production.
 */
@Controller("admin/dev/scenario")
@AdminSurface("b2b_settings")
export class DevScenarioController {
  constructor(private readonly scenario: DevScenarioService) {}

  @Get()
  @AgentRead("L'avancement du jeu de données de démonstration, en développement seulement")
  state(): Promise<DevScenarioView> {
    return this.scenario.state();
  }

  @Post("next")
  @Idempotent(
    "outil de la base locale seulement (refusé ailleurs) : rejoué, il avance d'une étape de plus, ce que l'écran montre, et « Recommencer » ramène au départ ; non durci, voulu",
  )
  @HttpCode(HttpStatus.OK)
  next(@StaffUserId() staffUserId: string): Promise<DevScenarioNextReport> {
    return this.scenario.next(staffUserId);
  }

  @Post("reset")
  @Idempotent(
    "outil de la base locale seulement : remet le scénario au départ ; rejoué, il y est déjà",
  )
  @HttpCode(HttpStatus.OK)
  reset(@StaffUserId() staffUserId: string): Promise<DevScenarioResetReport> {
    return this.scenario.reset(staffUserId);
  }
}
