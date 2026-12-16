import type { AgentReadView } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";
import { MODULE_PATH } from "@nestjs/common/constants.js";
import { ModulesContainer } from "@nestjs/core";

import { describeAgentReads, type MountedController } from "./describe-agent-reads.js";

/**
 * Les contrôleurs montés dans cette instance, décrits à la première demande
 * puis gardés : ils ne changent plus après le démarrage.
 */
@Injectable()
export class AgentReadInventory {
  private reads: readonly AgentReadView[] | null = null;

  constructor(private readonly modules: ModulesContainer) {}

  all(): readonly AgentReadView[] {
    this.reads ??= describeAgentReads(this.mounted());
    return this.reads;
  }

  private mounted(): readonly MountedController[] {
    return [...this.modules.values()].flatMap((module) => {
      const path: unknown = Reflect.getMetadata(
        `${MODULE_PATH}${this.modules.applicationId}`,
        module.metatype,
      );
      const prefix = typeof path === "string" ? path : "";
      return [...module.controllers.values()].flatMap(({ metatype }) =>
        isController(metatype) ? [{ controller: metatype, prefix }] : [],
      );
    });
  }
}

/** Une classe, pas une fabrique : seule une classe porte les métadonnées de route. */
function isController(metatype: unknown): metatype is MountedController["controller"] {
  return typeof metatype === "function";
}
