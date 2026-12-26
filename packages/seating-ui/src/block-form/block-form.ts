import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from "@angular/core";
import type {
  SeatingBlock,
  SeatingBlockArm,
  SeatingBlockKind,
  SeatingBlockTexture,
} from "@lfd/backoffice-contracts";
import { FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent } from "fold-ng";

import { ARM_ANGLE, armAt, type ArmSide, fittedArms } from "../model/block-outline";
import { BLOCK_OPTIONS, freed, NEW_ARM, rounded, sized, TEXTURE_OPTIONS } from "../model/blocks";
import { centimetresOf, metresOf } from "../model/room-draft";
import { splitSide } from "../model/free-outline";
import { type RoundShape, roundShapeOf } from "../model/round-shapes";

type BlockShape = "none" | "left" | "right" | "both" | RoundShape | "free";

/** **Un bar, un meuble ou une zone, au clavier.** Tout remonte à la saisie. */
@Component({
  selector: "lfd-block-form",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldInputComponent, FoldListboxComponent, FoldNumberInputComponent],
  templateUrl: "./block-form.html",
  styleUrl: "./block-form.scss",
})
export class BlockForm {
  readonly block = input.required<SeatingBlock>();
  readonly editable = input(false, { transform: booleanAttribute });

  readonly changed = output<SeatingBlock>();

  protected readonly kinds = BLOCK_OPTIONS;
  protected readonly textures = TEXTURE_OPTIONS;
  protected readonly angles = ARM_ANGLE;
  protected readonly shapes: readonly { readonly value: BlockShape; readonly label: string }[] = [
    { value: "none", label: "Droit" },
    { value: "right", label: "En L, au bout droit" },
    { value: "left", label: "En L, au bout gauche" },
    { value: "both", label: "En U" },
    { value: "round", label: "Rond ou ovale" },
    { value: "half", label: "Demi-rond" },
    { value: "free", label: "Contour libre, courbes" },
  ];
  protected readonly shape = computed<BlockShape>(() => {
    const { leftArm, rightArm, outline } = this.block();
    if (outline.length > 0) {
      return roundShapeOf(outline, this.block()) ?? "free";
    }
    if (leftArm !== null && rightArm !== null) {
      return "both";
    }
    return leftArm !== null ? "left" : rightArm !== null ? "right" : "none";
  });
  protected readonly arms = computed(() =>
    (["left", "right"] as const).flatMap((side) => {
      const arm = armAt(this.block(), side);
      const title = this.shape() === "both" ? (side === "left" ? " gauche" : " droite") : "";
      return arm === null ? [] : [{ side, arm, title }];
    }),
  );
  protected readonly metresOf = metresOf;

  /** Des branches trop courtes pour l'angle s'allongent : le L reste un L. */
  protected set(change: Partial<SeatingBlock>): void {
    this.changed.emit(fittedArms({ ...this.block(), ...change }));
  }

  protected changeKind(kind: SeatingBlockKind | null): void {
    if (kind !== null) {
      this.set({ kind });
    }
  }

  protected paint(texture: SeatingBlockTexture | null): void {
    if (texture !== null) {
      this.set({ texture });
    }
  }

  /** Un champ vidé attend sa valeur : l'objet garde la sienne. */
  protected resize(side: "widthCm" | "lengthCm", metres: number | null): void {
    const cm = centimetresOf(metres);
    if (cm !== null) {
      const block = this.block();
      const { widthCm, lengthCm } = block;
      this.changed.emit(
        side === "widthCm" ? sized(block, cm, lengthCm) : sized(block, widthCm, cm),
      );
    }
  }

  protected turn(rotationDeg: number | null): void {
    if (rotationDeg !== null) {
      this.set({ rotationDeg });
    }
  }

  /** Les branches qu'on garde gardent leurs réglages. */
  protected reshape(shape: BlockShape | null): void {
    if (shape === "free") {
      this.changed.emit(this.unlocked());
    } else if (shape === "round" || shape === "half") {
      this.changed.emit(rounded(this.block(), shape));
    } else if (shape !== null) {
      const { leftArm, rightArm } = this.block();
      const spare = leftArm ?? rightArm ?? NEW_ARM;
      this.set({
        outline: [],
        leftArm: shape === "left" || shape === "both" ? (leftArm ?? spare) : null,
        rightArm: shape === "right" || shape === "both" ? (rightArm ?? spare) : null,
      });
    }
  }

  /** Un point de plus sur un rond, sans changer le dessin : il se reprend alors à la main. */
  private unlocked(): SeatingBlock {
    const block = freed(this.block());
    return roundShapeOf(block.outline, block) === null
      ? block
      : { ...block, outline: splitSide(block.outline, 0) };
  }

  protected setArm(side: ArmSide, change: Partial<SeatingBlockArm>): void {
    const arm = armAt(this.block(), side);
    if (arm !== null) {
      this.set(
        side === "left" ? { leftArm: { ...arm, ...change } } : { rightArm: { ...arm, ...change } },
      );
    }
  }

  protected setAngle(side: ArmSide, angleDeg: number | null): void {
    if (angleDeg !== null) {
      this.setArm(side, { angleDeg });
    }
  }

  protected setLength(side: ArmSide, metres: number | null): void {
    const lengthCm = centimetresOf(metres);
    if (lengthCm !== null) {
      this.setArm(side, { lengthCm });
    }
  }

  /** Zéro est une réponse : un coin vif. */
  protected setRadius(side: ArmSide, metres: number | null): void {
    if (metres !== null) {
      this.setArm(side, { radiusCm: Math.round(metres * 100) });
    }
  }
}
