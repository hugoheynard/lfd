import type { PlannedColumnView } from "@lfd/shop-contracts";

import {
  PlannedBasketCheck,
  type PlannedBasketCheckRequest,
  type PlannedLineCheck,
} from "../../../channels/commerce/planned-basket-check.js";
import {
  CompanyDirectOrders,
  type CompanyDirectOrder,
  type CompanyDirectOrdersPeriod,
} from "../../../channels/commerce/company-direct-orders.js";
import { PlannedDayClosures } from "../../../channels/commerce/planned-day-closures.js";
import { PlannerAccess, type PlannerCaller } from "../../../channels/commerce/planner-access.js";
import { PlannerFavoriteSkus } from "../../../channels/commerce/planner-favorite-skus.js";
import { PlannedColumn } from "../../domain/entities/planned-column.js";
import {
  PlannedColumnVersionConflictError,
  PlannedWindowTakenError,
} from "../../domain/errors/planned-column-errors.js";
import {
  PlannedColumnRepository,
  type PlannedColumnSlot,
  type PlannedColumnSweep,
} from "../../domain/ports/planned-column.repository.js";
import {
  PlannedColumnsReader,
  type PlannedColumnsWindow,
} from "../../domain/ports/planned-columns.reader.js";

/** Les colonnes en mémoire, avec le mur, la version et l'unicité du créneau de l'adaptateur. */
export class InMemoryPlannedColumns extends PlannedColumnRepository {
  readonly rows = new Map<string, PlannedColumn>();
  readonly versions = new Map<string, number>();
  saves = 0;

  load(companyId: string, columnId: string): Promise<PlannedColumn | null> {
    const day = this.rows.get(columnId);
    return Promise.resolve(day?.snapshot().companyId === companyId ? day : null);
  }

  loadSlot(slot: PlannedColumnSlot): Promise<PlannedColumn | null> {
    return Promise.resolve(this.live().find((day) => sameSlot(day, slot)) ?? null);
  }

  draftsToSweep(sweep: PlannedColumnSweep, limit: number): Promise<PlannedColumn[]> {
    const due = (day: PlannedColumn): boolean =>
      !day.serviceDay.isAfter(sweep.lastDay) ||
      (day.convertsAt !== null && day.convertsAt.getTime() <= sweep.now.getTime());
    return Promise.resolve(
      [...this.rows.values()]
        .filter((day) => day.isDraft && due(day))
        .sort((a, b) => a.serviceDay.value.localeCompare(b.serviceDay.value))
        .slice(0, limit),
    );
  }

  save(day: PlannedColumn, _at: Date): Promise<number> {
    const stored = this.versions.get(day.id) ?? 0;
    if (stored !== day.version) {
      return Promise.reject(new PlannedColumnVersionConflictError(day.serviceDay.value));
    }
    if (
      !day.isWithdrawn &&
      this.live().some((other) => other.id !== day.id && sameSlot(other, slotOf(day)))
    ) {
      return Promise.reject(new PlannedWindowTakenError(day.serviceDay.value));
    }
    this.saves += 1;
    // Une copie à la version écrite : comme une relecture en base au geste suivant.
    this.rows.set(day.id, PlannedColumn.reconstitute({ ...day.snapshot(), version: stored + 1 }));
    this.versions.set(day.id, stored + 1);
    return Promise.resolve(stored + 1);
  }

  private live(): PlannedColumn[] {
    return [...this.rows.values()].filter((day) => !day.isWithdrawn);
  }
}

/** Le créneau d'une colonne ; `null` sans acheminement — comme l'index partiel, rien n'y entre en collision. */
function slotOf(day: PlannedColumn): PlannedColumnSlot | null {
  const { companyId, serviceDay, routing } = day.snapshot();
  if (routing === null) {
    return null;
  }
  return {
    companyId,
    serviceDay,
    windowStart: routing.window.start,
    windowEnd: routing.window.end,
  };
}

function sameSlot(day: PlannedColumn, slot: PlannedColumnSlot | null): boolean {
  const mine = slotOf(day);
  if (mine === null || slot === null) {
    return false;
  }
  return (
    mine.companyId === slot.companyId &&
    mine.serviceDay.equals(slot.serviceDay) &&
    mine.windowStart === slot.windowStart &&
    mine.windowEnd === slot.windowEnd
  );
}

/** Une vue de colonne et la société qui la possède. */
export type OwnedColumn = PlannedColumnView & { readonly companyId: string };

/** Des vues de colonnes posées à la main ; la fenêtre et le mur filtrent. */
export class FixedPlannedColumnsReader extends PlannedColumnsReader {
  readonly asked: PlannedColumnsWindow[] = [];

  constructor(private readonly columns: readonly OwnedColumn[]) {
    super();
  }

  window(window: PlannedColumnsWindow): Promise<readonly PlannedColumnView[]> {
    this.asked.push(window);
    return Promise.resolve(
      this.columns.filter(
        (column) =>
          column.companyId === window.companyId &&
          column.day >= window.from.value &&
          column.day <= window.to.value,
      ),
    );
  }
}

/** Les favoris de chaque société, posés à la main ; garde les sociétés demandées. */
export class FixedFavoriteSkus extends PlannerFavoriteSkus {
  readonly asked: string[] = [];

  constructor(private readonly byCompany: Readonly<Record<string, readonly string[]>> = {}) {
    super();
  }

  skusOf(companyId: string): Promise<readonly string[]> {
    this.asked.push(companyId);
    return Promise.resolve(this.byCompany[companyId] ?? []);
  }
}

/** Ce que la vérification répond pour un article, quel que soit le jour. */
export interface ScriptedLineAnswer {
  readonly closesAt?: Date | null;
  readonly blocking?: PlannedLineCheck["blocking"];
}

/**
 * Rend, pour chaque article, la réponse écrite pour son SKU (« rien ne
 * bloque, rien ne ferme » par défaut), et garde les questions.
 */
export class RecordingBasketCheck extends PlannedBasketCheck {
  readonly asked: PlannedBasketCheckRequest[] = [];

  constructor(private readonly answers: Readonly<Record<string, ScriptedLineAnswer>> = {}) {
    super();
  }

  check(request: PlannedBasketCheckRequest): Promise<readonly PlannedLineCheck[]> {
    this.asked.push(request);
    return Promise.resolve(
      request.items.map((item) => ({
        sku: item.sku,
        day: item.day,
        columnId: item.columnId,
        closesAt: this.answers[item.sku]?.closesAt ?? null,
        blocking: this.answers[item.sku]?.blocking ?? null,
        quantityIndependent: true,
      })),
    );
  }
}

/** La clé `orderPlanner` doublée : ouverte ou fermée pour tous ; garde quelle société a été jugée. */
export class FixedPlannerAccess extends PlannerAccess {
  readonly asked: PlannerCaller[] = [];

  constructor(private readonly open = true) {
    super();
  }

  isOpenFor(caller: PlannerCaller): Promise<boolean> {
    this.asked.push(caller);
    return Promise.resolve(this.open);
  }
}

/**
 * La fermeture générale de chaque jour, écrite à la main (aucune par
 * défaut : la veille à 23 h 45 s'applique). `failing` simule une panne du
 * commerce ; les questions sont gardées.
 */
export class FixedDayClosures extends PlannedDayClosures {
  readonly asked: (readonly string[])[] = [];

  constructor(
    private readonly closures: Readonly<Record<string, Date>> = {},
    private readonly failing = false,
  ) {
    super();
  }

  closuresOf(days: readonly string[]): Promise<ReadonlyMap<string, Date | null>> {
    this.asked.push(days);
    if (this.failing) {
      return Promise.reject(new TypeError("commerce injoignable"));
    }
    return Promise.resolve(new Map(days.map((day) => [day, this.closures[day] ?? null])));
  }
}

/**
 * Les commandes directes posées à la main, par société ; la période filtre
 * comme la requête du commerce. `failing` simule une panne.
 */
export class FixedDirectOrders extends CompanyDirectOrders {
  readonly asked: CompanyDirectOrdersPeriod[] = [];

  constructor(
    private readonly orders: Readonly<Record<string, readonly CompanyDirectOrder[]>> = {},
    private readonly failing = false,
  ) {
    super();
  }

  ofPeriod(period: CompanyDirectOrdersPeriod): Promise<readonly CompanyDirectOrder[]> {
    this.asked.push(period);
    if (this.failing) {
      return Promise.reject(new TypeError("commerce injoignable"));
    }
    return Promise.resolve(
      (this.orders[period.companyId] ?? []).filter(
        (order) => order.serviceDay >= period.from && order.serviceDay <= period.to,
      ),
    );
  }
}
