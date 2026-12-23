import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type { SeatingBlock, SeatingOutlineNode } from "@lfd/backoffice-contracts";
import { FoldButtonComponent } from "fold-ng";

import { outlined } from "../model/blocks";
import {
  isSmooth,
  MAX_NODES,
  MIN_NODES,
  softened,
  splitSide,
  withoutNode,
} from "../model/free-outline";

/** **Les gestes d'un contour libre, en boutons** : ce qui se fait aussi à la souris. */
@Component({
  selector: "lfd-outline-tools",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent],
  templateUrl: "./outline-tools.html",
  styleUrl: "./outline-tools.scss",
})
export class OutlineTools {
  readonly block = input.required<SeatingBlock>();
  readonly open = input(false, { transform: booleanAttribute });
  readonly selectedNode = input<number | null>(null);

  readonly opened = output<boolean>();
  readonly nodeSelected = output<number | null>();
  readonly changed = output<SeatingBlock>();

  protected readonly node = computed(() => {
    const index = this.selectedNode();
    const node = index === null ? undefined : this.block().outline[index];
    return index === null || node === undefined ? null : { index, smooth: isSmooth(node) };
  });
  protected readonly canAdd = computed(() => this.block().outline.length < MAX_NODES);
  protected readonly canRemove = computed(() => this.block().outline.length > MIN_NODES);

  private apply(outline: readonly SeatingOutlineNode[]): void {
    this.changed.emit(outlined(this.block(), outline));
  }

  protected add(index: number): void {
    this.apply(splitSide(this.block().outline, index));
    this.nodeSelected.emit(index + 1);
  }

  protected remove(index: number): void {
    this.apply(withoutNode(this.block().outline, index));
    this.nodeSelected.emit(null);
  }

  protected soften(index: number, smooth: boolean): void {
    this.apply(softened(this.block().outline, index, smooth));
  }
}
