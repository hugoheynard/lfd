import {
  AllergenCatalogueReader,
  type AllergenCategoryView,
} from "../../../../allergens/channels/choices/allergen-catalogue.reader.js";
import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { BookingCelebration } from "../../domain/entities/booking-celebration.js";
import type { GuestAllergies } from "../../domain/entities/guest-allergies.js";
import { BookingCelebrationRepository } from "../../domain/ports/booking-celebration.repository.js";
import { GuestAllergiesRepository } from "../../domain/ports/guest-allergies.repository.js";

export class InMemoryAnswers extends GuestAllergiesRepository {
  readonly rows = new Map<string, GuestAllergies>();

  load(_subject: SeatingRef, guestRef: string): Promise<GuestAllergies | null> {
    return Promise.resolve(this.rows.get(guestRef) ?? null);
  }

  save(answer: GuestAllergies): Promise<void> {
    this.rows.set(answer.guestRef, answer);
    return Promise.resolve();
  }

  erase(answer: GuestAllergies): Promise<void> {
    this.rows.delete(answer.guestRef);
    return Promise.resolve();
  }
}

export class InMemoryCelebrations extends BookingCelebrationRepository {
  readonly rows = new Map<string, BookingCelebration>();

  load(_subject: SeatingRef, bookingRef: string): Promise<BookingCelebration | null> {
    return Promise.resolve(this.rows.get(bookingRef) ?? null);
  }

  save(celebration: BookingCelebration): Promise<void> {
    this.rows.set(celebration.bookingRef, celebration);
    return Promise.resolve();
  }

  erase(celebration: BookingCelebration): Promise<void> {
    this.rows.delete(celebration.bookingRef);
    return Promise.resolve();
  }
}

/** Les fruits à coque : les noisettes en service, les noix archivées. */
export class NutsCatalogue extends AllergenCatalogueReader {
  catalogue(): Promise<readonly AllergenCategoryView[]> {
    const entry = (code: string, fr: string, archivedAt: Date | null) => ({
      id: code,
      code,
      name: { fr },
      official: true,
      archivedAt,
    });
    const category = (key: string, fr: string, archivedAt: Date | null) => ({
      id: key,
      key,
      name: { fr },
      incoCategory: null,
      official: true,
      position: 1,
      archivedAt,
      entries: [entry("hazelnut", "Noisettes", null), entry("walnut", "Noix", new Date())],
    });
    return Promise.resolve([
      category("tree_nuts", "Fruits à coque", null),
      { ...category("old", "Ancienne", new Date()), entries: [entry("old1", "Vieux", null)] },
    ]);
  }

  knownCodes(): Promise<ReadonlySet<string>> {
    return Promise.resolve(new Set(["hazelnut", "walnut", "old1"]));
  }
}
