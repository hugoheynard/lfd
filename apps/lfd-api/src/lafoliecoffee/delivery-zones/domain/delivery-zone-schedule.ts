import type { DeliveryWindowSource } from "@lfd/contracts";

import { sameStructure } from "../../../platform/shared/equality/same-structure.js";
import {
  DeliveryZoneWindowRuleNotFoundError,
  DeliveryZoneWindowRulesOverlapError,
} from "./delivery-zone-errors.js";
import {
  DeliveryZoneWindowRule,
  type DeliveryZoneWindowRuleState,
} from "./delivery-zone-window-rule.js";

/** L'état complet de la grille d'une zone, en primitives. */
export interface DeliveryZoneScheduleState {
  readonly zoneId: string;
  readonly source: DeliveryWindowSource;
  readonly rules: readonly DeliveryZoneWindowRuleState[];
}

/**
 * **La grille de fenêtres de livraison d'une zone** — sa source et ses règles
 * (plan `documentation/livraisons/plan-fenetres-par-zone.md`, § 3.3).
 *
 * L'invariant de l'agrégat est le **chevauchement** : deux règles qui visent le
 * même jour à la même heure offriraient la même fenêtre deux fois. Les refus
 * qui ne regardent qu'une règle vivent dans {@link DeliveryZoneWindowRule}.
 *
 * Changer de source n'efface rien (D3) : `keepCommercial()` garde les règles,
 * prêtes pour un retour en `generated`.
 *
 * La course entre deux administrateurs est assumée, comme pour l'horaire
 * public du retrait (`PickupSchedule`) : un geste d'administration, rare, à un
 * opérateur.
 */
export class DeliveryZoneSchedule {
  private constructor(
    private readonly zoneId: string,
    private source: DeliveryWindowSource,
    private rules: readonly DeliveryZoneWindowRule[],
  ) {}

  /**
   * Rehydrate depuis la base ; les règles repassent par leur value object et le
   * chevauchement est revérifié.
   *
   * @throws {DeliveryZoneWindowRulesOverlapError} deux règles stockées se chevauchent.
   */
  static reconstitute(state: DeliveryZoneScheduleState): DeliveryZoneSchedule {
    const rules = state.rules.map((rule) => DeliveryZoneWindowRule.of(rule));
    assertNoOverlap(rules);
    return new DeliveryZoneSchedule(state.zoneId, state.source, rules);
  }

  get id(): string {
    return this.zoneId;
  }

  get windowSource(): DeliveryWindowSource {
    return this.source;
  }

  get windowRules(): readonly DeliveryZoneWindowRule[] {
    return this.rules;
  }

  /** La zone tire ses fenêtres de sa grille (D2). */
  generate(): void {
    this.source = "generated";
  }

  /** La zone rend la main aux fenêtres des adresses ; ses règles restent (D3). */
  keepCommercial(): void {
    this.source = "commercial";
  }

  /** @throws {DeliveryZoneWindowRulesOverlapError} la règle chevauche une règle de la grille. */
  addRule(rule: DeliveryZoneWindowRule): void {
    const next = [...this.rules, rule];
    assertNoOverlap(next);
    this.rules = next;
  }

  /** @throws {DeliveryZoneWindowRuleNotFoundError} la règle n'est pas dans la grille. */
  removeRule(rule: DeliveryZoneWindowRule): void {
    const index = this.rules.findIndex((candidate) => candidate.equals(rule));
    if (index === -1) {
      throw new DeliveryZoneWindowRuleNotFoundError(rule.label());
    }
    this.rules = this.rules.filter((_, i) => i !== index);
  }

  /**
   * Remplace **en bloc** la source et les règles — le geste de l'écran, qui
   * enregistre une grille entière. En bloc, parce que le chevauchement se juge
   * sur l'ensemble.
   *
   * @throws {DeliveryZoneWindowRulesOverlapError} deux des règles données se chevauchent.
   * @returns `false` quand la grille est déjà celle-là : rien n'a changé.
   */
  replace(source: DeliveryWindowSource, rules: readonly DeliveryZoneWindowRule[]): boolean {
    assertNoOverlap(rules);
    const before = this.toPersistence();
    if (source === "generated") {
      this.generate();
    } else {
      this.keepCommercial();
    }
    this.rules = [...rules];
    return !sameStructure(before, this.toPersistence());
  }

  toPersistence(): DeliveryZoneScheduleState {
    return {
      zoneId: this.zoneId,
      source: this.source,
      rules: this.rules.map((rule) => rule.toPersistence()),
    };
  }
}

/** Aucune paire de règles ne vise le même jour à la même heure. */
function assertNoOverlap(rules: readonly DeliveryZoneWindowRule[]): void {
  for (let i = 0; i < rules.length; i += 1) {
    for (let j = i + 1; j < rules.length; j += 1) {
      const first = rules[i];
      const second = rules[j];
      if (first === undefined || second === undefined) {
        continue;
      }
      if (first.sharesDaysWith(second) && first.overlapsHours(second)) {
        throw new DeliveryZoneWindowRulesOverlapError(first.label(), second.label());
      }
    }
  }
}
