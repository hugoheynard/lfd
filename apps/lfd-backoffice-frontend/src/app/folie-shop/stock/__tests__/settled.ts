import type { ComponentFixture } from '@angular/core/testing';

/** Deux lectures enchaînées (la liste, puis son contenu), avec une de marge. */
const ROUNDS = 3;

/**
 * Attend un écran qui enchaîne ses lectures : `whenStable()` seul rend la main
 * entre deux promesses, sur le chargement de la seconde.
 */
export async function settled(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let round = 0; round < ROUNDS; round += 1) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
}
