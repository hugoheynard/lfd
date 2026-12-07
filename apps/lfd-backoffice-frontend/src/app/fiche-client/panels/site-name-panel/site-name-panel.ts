import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldInputComponent,
  type FoldPanelDefaults,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';
import { httpErrorMessage } from '@lfd/endpoints';

import { NotifyService } from '../../../notify.service';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { isStaleSheet } from '../../../comptes-clients/sheet-revision';
import type { AdminIdentitePanelData } from '../identite-panel/identite-panel';

/**
 * **Renommer un site.** Le nom d'un site EST son enseigne : c'est le seul champ
 * que l'équipe saisit à sa création, son identité légale étant celle de son
 * principal. Le panneau passe par la correction d'identité du staff, qui
 * journalise le geste et refuse une fiche périmée ; les autres champs repartent
 * tels que lus, et un champ vide n'y réécrit rien.
 */
@Component({
  selector: 'app-site-name-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldInputComponent,
    FoldCalloutComponent,
    FoldButtonComponent,
  ],
  templateUrl: './site-name-panel.html',
})
export class SiteNamePanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto', width: 'md' };

  private readonly service = inject(AdminCompaniesService);
  private readonly ref = inject(FoldPanelRef);
  private readonly notify = inject(NotifyService);

  readonly data = input.required<AdminIdentitePanelData>();

  /** `null` tant que rien n'est saisi : le champ montre alors le nom lu. */
  private readonly typed = signal<string | null>(null);
  protected readonly name = computed(() => this.typed() ?? this.data().enseigne);
  protected readonly submitting = signal(false);
  /** La fiche a changé depuis son ouverture : le seul geste utile est de la relire. */
  protected readonly stale = signal(false);
  protected readonly refusal = signal<string | null>(null);

  protected readonly canSave = computed(() => {
    const name = this.name().trim();
    return name !== '' && name !== this.data().enseigne.trim();
  });

  protected setName(value: string): void {
    this.typed.set(value);
  }

  protected async submit(): Promise<void> {
    if (this.submitting() || !this.canSave()) {
      return;
    }
    this.submitting.set(true);
    this.refusal.set(null);
    const data = this.data();
    try {
      await this.service.updateIdentity(
        data.companyId,
        {
          enseigne: this.name().trim(),
          vatNumber: data.vatNumber,
          raisonSociale: data.raisonSociale,
          formeJuridique: data.formeJuridique,
          siret: data.siret,
          siren: data.siren,
        },
        data.revision,
      );
      this.notify.success('Nom du site mis à jour.');
      this.ref.close(true);
    } catch (error) {
      if (isStaleSheet(error)) {
        this.stale.set(true);
      } else {
        this.refusal.set(httpErrorMessage(error));
      }
    } finally {
      this.submitting.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  /** Ferme le panneau : la fiche se relit à la fermeture, et on le rouvre sur elle. */
  protected reread(): void {
    this.ref.close();
  }
}
