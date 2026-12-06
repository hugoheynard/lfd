import { localToInstant } from "@lfd/contracts";
import { Injectable, Logger } from "@nestjs/common";

import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import {
  PlannedBasketCheck,
  type PlannedBasketCheckItem,
  type PlannedLineCheck,
} from "../../../channels/commerce/planned-basket-check.js";
import { PlannedDayClosures } from "../../../channels/commerce/planned-day-closures.js";
import type { IsoDate } from "../../../basket/domain/value-objects/iso-date.js";
import type { PlannedColumn } from "../../domain/entities/planned-column.js";
import { conversionInstant } from "../../domain/services/conversion-instant.js";

/** L'heure du gel quand aucune ligne n'a de fermeture à venir : la veille, 23 h 45 (Q9). */
const FALLBACK_TIME = "23:45";

/**
 * **Quand ces colonnes se commandent-elles ?** — l'instant de conversion de
 * chaque colonne (plan du planificateur, § 4), demandé au commerce en UNE
 * question par acheteur d'une société : les heures de fermeture de leurs
 * lignes, que `PlannedBasketCheck` rend avec les juges mêmes de la
 * passation, sans dérogation.
 *
 * Une colonne sans ligne n'a pas d'instant (`null`) : vide, elle ne se
 * commande pas, et rien ne la gèle. Une colonne sans acheminement se gèle à
 * la fermeture générale de son jour (décidé par Hugo le 2026-12-06), demandée
 * au commerce (`PlannedDayClosures`) — à défaut de règle, la veille à
 * 23 h 45 —, et sera manquée si rien n'est choisi d'ici là. Une panne de
 * cette lecture est journalisée et garde l'instant déjà rangé : rien de faux
 * n'est écrit.
 */
@Injectable()
export class ConversionSchedule {
  private readonly logger = new Logger(ConversionSchedule.name);

  constructor(
    private readonly check: PlannedBasketCheck,
    private readonly closures: PlannedDayClosures,
  ) {}

  /** Par id de colonne, son instant de conversion ; `null` pour une colonne vide. */
  async instantsOf(
    columns: readonly PlannedColumn[],
    now: Date,
  ): Promise<ReadonlyMap<string, Date | null>> {
    const instants = new Map<string, Date | null>();
    const dayClosures = await this.dayClosuresOf(columns);
    for (const group of byBuyer(columns)) {
      const answers = await this.closuresOf(group);
      for (const column of group) {
        instants.set(
          column.id,
          column.hasRouting || !column.hasLines
            ? instantOf(column, answers, now)
            : unroutedInstantOf(column, dayClosures, now),
        );
      }
    }
    return instants;
  }

  /**
   * La fermeture générale des jours des colonnes sans acheminement ; `null`
   * quand le commerce n'a pas répondu (journalisé).
   */
  private async dayClosuresOf(
    columns: readonly PlannedColumn[],
  ): Promise<ReadonlyMap<string, Date | null> | null> {
    const days = [
      ...new Set(
        columns
          .filter((column) => column.hasLines && !column.hasRouting)
          .map((column) => column.serviceDay.value),
      ),
    ];
    if (days.length === 0) {
      return new Map();
    }
    try {
      return await this.closures.closuresOf(days);
    } catch (error) {
      this.logger.error(
        `Fermetures générales illisibles pour ${days.join(", ")} : les colonnes sans mode ni ` +
          `heure gardent leur instant rangé, reprises au prochain passage : ${String(error)}`,
      );
      return null;
    }
  }

  private closuresOf(group: readonly PlannedColumn[]): Promise<readonly PlannedLineCheck[]> {
    const first = group[0];
    const items: PlannedBasketCheckItem[] = group.filter(asksClosures).flatMap((column) =>
      column.snapshot().lines.map((line) => ({
        sku: line.sku,
        day: column.serviceDay.value,
        columnId: column.id,
        quantity: line.quantity,
      })),
    );
    if (first === undefined || items.length === 0) {
      return Promise.resolve([]);
    }
    const { companyId, buyerUserId } = first.snapshot();
    return this.check.check({ companyId, buyerUserId, items });
  }
}

/** Une colonne vide n'a pas d'instant ; une colonne acheminée suit ses lignes (§ 4). */
function instantOf(
  column: PlannedColumn,
  answers: readonly PlannedLineCheck[],
  now: Date,
): Date | null {
  if (!column.hasLines) {
    return null;
  }
  const closures = asksClosures(column)
    ? answers.filter((answer) => answer.columnId === column.id).map((answer) => answer.closesAt)
    : [];
  return conversionInstant({ closures, fallback: eveOf(column.serviceDay), now });
}

/**
 * Une colonne sans acheminement se gèle à la fermeture générale de son jour,
 * à défaut la veille à 23 h 45, jamais avant `now`. Sans réponse du commerce,
 * elle garde son instant rangé.
 */
function unroutedInstantOf(
  column: PlannedColumn,
  dayClosures: ReadonlyMap<string, Date | null> | null,
  now: Date,
): Date | null {
  if (dayClosures === null) {
    return column.convertsAt;
  }
  const closure = dayClosures.get(column.serviceDay.value) ?? eveOf(column.serviceDay);
  return new Date(Math.max(closure.getTime(), now.getTime()));
}

/** Les fermetures de ses lignes décident de son instant : elle a des lignes et un acheminement. */
function asksClosures(column: PlannedColumn): boolean {
  return column.hasLines && column.hasRouting;
}

/** Les colonnes groupées par (société, acheteur) : une question au commerce par groupe. */
function byBuyer(columns: readonly PlannedColumn[]): PlannedColumn[][] {
  const groups = new Map<string, PlannedColumn[]>();
  for (const column of columns) {
    const { companyId, buyerUserId } = column.snapshot();
    const key = `${companyId}/${buyerUserId}`;
    groups.set(key, [...(groups.get(key) ?? []), column]);
  }
  return [...groups.values()];
}

/** La veille du jour servi à 23 h 45, à Paris. */
function eveOf(serviceDay: IsoDate): Date {
  const eve = serviceDay.plusDays(-1).value;
  const instant = localToInstant(eve, FALLBACK_TIME);
  if (instant === null) {
    throw new PlannerEveUnreadableError(eve);
  }
  return instant;
}

/** 23 h 45 n'existe pas ce jour-là à Paris : impossible hors d'un fuseau corrompu. */
export class PlannerEveUnreadableError extends TechnicalError {
  constructor(day: string) {
    super(
      "planner.eve_unreadable",
      `L'heure ${FALLBACK_TIME} du ${day} ne se lit pas à Paris : l'instant de conversion d'une ` +
        "colonne planifiée n'a pas pu être posé. La colonne reste en brouillon ; vérifier la " +
        "base de fuseaux du serveur, puis réécrire la colonne.",
    );
  }
}
