import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
} from "@angular/core";
import type { SeatingBlockKind } from "@lfd/backoffice-contracts";
import { FoldButtonIconComponent } from "fold-ng";

import { doorPath } from "../model/doors";
import { PointerDrag, type PointerSpot } from "../pointer-drag/pointer-drag";

/** Ce qu'on peut poser dans un espace, en plus des tables. */
export type FloorElement = "door" | "partition" | "ell" | "ushape" | "curve" | SeatingBlockKind;

export interface ElementSpot {
  readonly element: FloorElement;
  readonly spot: PointerSpot;
}

/**
 * **La bibliothèque d'éléments** : on glisse jusque sur le plan, ou on ajoute d'un clic, au
 * clavier compris. Elle dit où est le pointeur ; l'hôte sait où cela tombe.
 */
@Component({
  selector: "lfd-element-library",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonIconComponent, PointerDrag],
  templateUrl: "./element-library.html",
  styleUrl: "./element-library.scss",
})
export class ElementLibrary {
  readonly disabled = input(false, { transform: booleanAttribute });

  /** L'aperçu se dessine déjà sur le plan : l'étiquette ne le cache pas. */
  readonly landing = input(false, { transform: booleanAttribute });

  readonly carried = output<ElementSpot>();
  readonly dropped = output<ElementSpot>();
  readonly cancelled = output();
  readonly added = output<FloorElement>();

  protected readonly elements = [
    { element: "door" as const, label: "Porte", icon: `${doorPath(90)}M-55 0H-45M45 0H55` },
    { element: "partition" as const, label: "Cloison", icon: "M-45 40H45" },
    { element: "bar" as const, label: "Bar", icon: "M-45 22H45V58H-45ZM-45 34H45" },
    {
      element: "ell" as const,
      label: "Bar en L",
      icon: "M-45 12H45V72H15V42H-45Z",
    },
    {
      element: "ushape" as const,
      label: "Bar en U",
      icon: "M-45 12H45V72H18V38H-18V72H-45Z",
    },
    {
      element: "curve" as const,
      label: "Bar courbe",
      icon: "M-45 70V46Q0 -14 45 46V70Q0 14 -45 70Z",
    },
    { element: "furniture" as const, label: "Meuble", icon: "M-32 14H32V66H-32ZM0 14V66" },
    {
      element: "zone" as const,
      label: "Zone libre",
      icon: "M-42 8H42V72H-42ZM-42 40L-10 8M-42 72L22 8M-10 72L42 20M22 72L42 52",
    },
    {
      element: "closed" as const,
      label: "Zone non concernée",
      icon: "M-40 4H40V76H-40ZM-40 28H40M-40 52H40M-14 4V76M12 4V76",
    },
  ];
  protected readonly held = signal<(PointerSpot & { readonly label: string }) | null>(null);

  protected carry(element: FloorElement, label: string, spot: PointerSpot): void {
    this.held.set({ ...spot, label });
    this.carried.emit({ element, spot });
  }

  protected drop(element: FloorElement, spot: PointerSpot): void {
    this.held.set(null);
    this.dropped.emit({ element, spot });
  }

  protected cancel(): void {
    this.held.set(null);
    this.cancelled.emit();
  }
}
