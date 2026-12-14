import type {
  FolieShopCollectionSchedule,
  FolieShopCollectionSummaryView,
  FolieShopCollectionView,
} from "@lfd/backoffice-contracts";

import type { CollectionSummaryView, CollectionView } from "../domain/ports/collection.reader.js";

function scheduleView(schedule: CollectionView["schedule"]): FolieShopCollectionSchedule {
  // ISO, et pas un `Date` : ce qui sort d'ici est du JSON.
  return {
    startsAt: schedule.startsAt?.toISOString() ?? null,
    endsAt: schedule.endsAt?.toISOString() ?? null,
  };
}

/** Une ligne de la liste des collections, telle qu'elle part en JSON. */
export function collectionSummaryView(view: CollectionSummaryView): FolieShopCollectionSummaryView {
  return { ...view, schedule: scheduleView(view.schedule) };
}

/** Une collection et ses produits, telle qu'elle part en JSON. */
export function collectionView(view: CollectionView): FolieShopCollectionView {
  return { ...view, schedule: scheduleView(view.schedule) };
}
