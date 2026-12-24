import { Injectable, signal } from "@angular/core";

/**
 * **L'échelle du dessin à l'écran** : combien de centimètres du plan tiennent dans un pixel.
 * La salle la tient à jour ; repères et cotes la lisent pour garder leur finesse au zoom.
 */
@Injectable()
export class FloorScale {
  /** `null` : pas encore mesurée. */
  readonly cmPerPx = signal<number | null>(null);
}
