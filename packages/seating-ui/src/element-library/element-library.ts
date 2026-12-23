import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from "@angular/core";
import { FoldButtonIconComponent } from "fold-ng";

import { PointerDrag, type PointerSpot } from "../pointer-drag/pointer-drag";

/** Ce qu'on peut poser ; `icon` se dessine dans un carré de 110, centré en haut. */
export interface LibraryItem {
  readonly key: string;
  readonly label: string;
  readonly detail?: string;
  readonly icon: string;
}

export interface ItemSpot {
  readonly key: string;
  readonly spot: PointerSpot;
}

/**
 * **Une étagère de la bibliothèque** : on glisse jusque sur le plan, ou on ajoute d'un clic,
 * au clavier compris. Elle dit où est le pointeur ; l'hôte sait où cela tombe.
 */
@Component({
  selector: "lfd-element-library",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonIconComponent, PointerDrag],
  templateUrl: "./element-library.html",
  styleUrl: "./element-library.scss",
})
export class ElementLibrary {
  readonly items = input.required<readonly LibraryItem[]>();
  readonly label = input.required<string>();
  readonly disabled = input(false, { transform: booleanAttribute });
  /** L'aperçu se dessine déjà sur le plan : l'étiquette ne le cache pas. */
  readonly landing = input(false, { transform: booleanAttribute });

  readonly carried = output<ItemSpot>();
  readonly dropped = output<ItemSpot>();
  readonly cancelled = output();
  readonly added = output<string>();

  protected readonly held = signal<(PointerSpot & { readonly label: string }) | null>(null);

  protected carry({ key, label }: LibraryItem, spot: PointerSpot): void {
    this.held.set({ ...spot, label });
    this.carried.emit({ key, spot });
  }

  protected drop({ key }: LibraryItem, spot: PointerSpot): void {
    this.held.set(null);
    this.dropped.emit({ key, spot });
  }

  protected cancel(): void {
    this.held.set(null);
    this.cancelled.emit();
  }
}
