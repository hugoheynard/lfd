import { booleanAttribute, Directive, ElementRef, inject, input, output } from "@angular/core";

/** Où est le pointeur, en pixels de la fenêtre. */
export interface PointerSpot {
  readonly clientX: number;
  readonly clientY: number;
}

/** En deçà, c'est un clic qui tremble, pas un glisser. */
export const DRAG_THRESHOLD_PX = 5;

/**
 * **Glisser un élément de la liste vers la salle**, souris, stylet ou doigt.
 *
 * Le CDK d'Angular dépose dans des listes HTML ; ici on dépose sur un dessin SVG,
 * à une position que seule la salle sait lire. Cette directive ne fait donc que
 * dire où est le pointeur.
 *
 * Au doigt, seule la poignée (`data-drag-handle`) attrape : ailleurs, le geste
 * reste un défilement de la liste. Échap abandonne.
 */
@Directive({
  selector: "[lfdPointerDrag]",
  host: {
    "(pointerdown)": "start($event)",
    "(pointermove)": "move($event)",
    "(pointerup)": "drop($event)",
    "(pointercancel)": "cancel()",
    "(document:keydown.escape)": "cancel()",
  },
})
export class PointerDrag {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly dragDisabled = input(false, { transform: booleanAttribute });

  readonly dragMoved = output<PointerSpot>();
  readonly dragDropped = output<PointerSpot>();
  readonly dragCancelled = output();

  private held: { readonly pointerId: number; readonly from: PointerSpot } | null = null;
  private dragging = false;

  protected start(event: PointerEvent): void {
    const { target } = event;
    if (this.dragDisabled() || event.button !== 0 || !(target instanceof Element)) {
      return;
    }
    const onHandle = target.closest("[data-drag-handle]") !== null;
    const onControl = target.closest("button, a, input, [role=menu]") !== null;
    if (onControl || (event.pointerType !== "mouse" && !onHandle)) {
      return;
    }
    // Un convive se glisse sans entraîner la réservation qui le contient.
    event.stopPropagation();
    this.held = { pointerId: event.pointerId, from: spotOf(event) };
    this.dragging = false;
    // Dès l'appui : un geste vif quitte l'élément avant d'avoir franchi le seuil.
    this.host.nativeElement.setPointerCapture?.(event.pointerId);
  }

  protected move(event: PointerEvent): void {
    if (this.held?.pointerId !== event.pointerId) {
      return;
    }
    if (!this.dragging) {
      if (!hasMoved(this.held.from, event)) {
        return;
      }
      this.dragging = true;
    }
    this.dragMoved.emit(spotOf(event));
  }

  protected drop(event: PointerEvent): void {
    if (this.held?.pointerId !== event.pointerId) {
      return;
    }
    const dropped = this.dragging;
    this.held = null;
    this.dragging = false;
    if (dropped) {
      this.dragDropped.emit(spotOf(event));
    }
  }

  protected cancel(): void {
    const interrupted = this.dragging;
    this.held = null;
    this.dragging = false;
    if (interrupted) {
      this.dragCancelled.emit();
    }
  }
}

export function spotOf({ clientX, clientY }: PointerSpot): PointerSpot {
  return { clientX, clientY };
}

export function hasMoved(from: PointerSpot, to: PointerSpot): boolean {
  return Math.hypot(to.clientX - from.clientX, to.clientY - from.clientY) >= DRAG_THRESHOLD_PX;
}
