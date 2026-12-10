import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { LEGAL_ENTITY_LOGO_ACCEPTED_TYPES, LEGAL_ENTITY_LOGO_MAX_BYTES } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFileDropzoneComponent,
  FoldPageSectionComponent,
} from 'fold-ng';

import { LegalEntitiesService } from '../../../legal-entities.service';
import { GestureIntents } from '../../../../shared/gesture-intents';

/**
 * **Le logo de la société**, celui que les mandats impriment dans leur cellule
 * d'en-tête.
 *
 * Il est à l'entité, pas au prélèvement d'une application : il se règle sur la
 * fiche Finance. Les routes (`admin/accounting/legal-entities/:id/logo`) sont
 * servies par `legal-entities` sous `b2b_accounting` seul — la page ne monte
 * la carte que pour qui a ce droit.
 *
 * La carte décrit ses gestes et les remonte (`saved`) : c'est la page qui
 * exécute, annonce et relit la fiche, dont `hasLogo` relance la vignette.
 */
@Component({
  selector: 'app-legal-entity-logo-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPageSectionComponent,
    FoldCalloutComponent,
    FoldButtonComponent,
    FoldFileDropzoneComponent,
  ],
  templateUrl: './legal-entity-logo-card.html',
  styleUrl: './legal-entity-logo-card.scss',
})
export class LegalEntityLogoCard {
  private readonly api = inject(LegalEntitiesService);
  /** Un dépôt de logo par intention : un double envoi ne redépose rien. */
  private readonly logoIntents = new GestureIntents();

  readonly entityId = input.required<string>();
  readonly hasLogo = input.required<boolean>();
  readonly busy = input(false);
  /** Sans `b2b_accounting:write`, la carte montre le logo et n'offre aucun geste. */
  readonly canWrite = input(false);

  /** Ce que le geste a fait, pour que la page relise et annonce. */
  readonly saved = output<{ readonly action: () => Promise<unknown>; readonly said: string }>();

  protected readonly accepted = LEGAL_ENTITY_LOGO_ACCEPTED_TYPES.join(',');
  protected readonly hint = `PNG ou JPEG, ${String(LEGAL_ENTITY_LOGO_MAX_BYTES / 1024 / 1024)} Mo au maximum.`;

  protected readonly preview = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.entityId();
      const hasLogo = this.hasLogo();
      // `untracked` : `loadLogo` lit et écrit `preview` ; lu dans l'effet, il
      // en deviendrait une dépendance et chaque vignette relancerait le GET.
      untracked(() => void this.loadLogo(id, hasLogo));
    });
  }

  protected upload(files: readonly File[]): void {
    const file = files[0];
    if (file === undefined) {
      return;
    }
    const id = this.entityId();
    // Un fichier choisi est une intention : un autre fichier en est une autre.
    const subject = `${id}|${file.name}|${String(file.size)}|${String(file.lastModified)}`;
    const key = this.logoIntents.keyFor(subject);
    this.saved.emit({
      action: async () => {
        await this.api.setLogo(id, file, key);
        this.logoIntents.done(subject);
        // Un remplacement laisse `hasLogo` vrai : l'effet ne repartirait pas.
        await this.loadLogo(id, true);
      },
      said: 'Logo attaché — les mandats de cette entité le porteront.',
    });
  }

  protected remove(): void {
    const id = this.entityId();
    this.saved.emit({
      action: () => this.api.removeLogo(id),
      said: 'Logo retiré. Les mandats restent valides, leur cellule sera vide.',
    });
  }

  /**
   * Charge la vignette en **blob** : un `<img src="/admin/…">` partirait sans
   * le jeton staff (l'intercepteur ne voit que `HttpClient`) et s'afficherait
   * cassé, qu'on lirait comme un logo absent.
   */
  private async loadLogo(id: string, hasLogo: boolean): Promise<void> {
    this.revoke();
    if (!hasLogo) {
      return;
    }
    try {
      this.preview.set(URL.createObjectURL(await this.api.logo(id)));
    } catch {
      // Muet : la vignette est décorative, et `hasLogo` a déjà dit la vérité.
      this.preview.set(null);
    }
  }

  private revoke(): void {
    const current = this.preview();
    if (current !== null) {
      URL.revokeObjectURL(current);
      this.preview.set(null);
    }
  }
}
