import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { FoldButtonComponent, FoldButtonIconComponent } from "fold-ng";

/** **Annuler, rétablir, enregistrer** : la fin de la barre d'un dessin. Le bouton valide son formulaire. */
@Component({
  selector: "lfd-draft-actions",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldButtonComponent, FoldButtonIconComponent],
  templateUrl: "./draft-actions.html",
  styleUrl: "./draft-actions.scss",
})
export class DraftActions {
  readonly saveLabel = input.required<string>();
  readonly canUndo = input.required<boolean>();
  readonly canRedo = input.required<boolean>();
  readonly canSave = input.required<boolean>();
  readonly busy = input(false, { transform: booleanAttribute });

  readonly undone = output();
  readonly redone = output();
}
