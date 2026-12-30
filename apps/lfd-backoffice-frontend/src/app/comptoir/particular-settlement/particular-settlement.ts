import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type { ThirdPartyAppView } from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldChoiceCardComponent,
  FoldChoiceGroupComponent,
  FoldInputComponent,
  FoldListboxComponent,
} from 'fold-ng';

import { ThirdPartyAppsService } from '../../reglages/commandes/third-party-apps.service';
import {
  OTHER_APP_CHOICE,
  type ParticularSettlementDraft,
  type ParticularSettlementMode,
} from '../particular-settlement-draft';

/** La valeur de la carte « lien de paiement » : grisée, jamais choisie (§ 6). */
export const PAY_LINK_CHOICE = 'pay_link';

const MODES: readonly ParticularSettlementMode[] = [
  'shop_till',
  'shop_till_prepaid',
  'third_party_app',
];

/**
 * **Le mode de règlement d'une commande particulier** — quatre cartes
 * (`commande-particulier-reglee-en-boutique.md`, § 8.1, § 8.2, § 8.6) : à la caisse au
 * retrait, déjà à la caisse, déjà par une application tierce, et le lien de
 * paiement, grisé « bientôt ».
 *
 * Pour une application tierce : la liste réglable, ou « Autre » et son nom ;
 * la référence de commande est facultative, mais demandée en évidence — la
 * fiche commande signale son absence. La liste se lit au premier choix de ce
 * mode — ou dès l'ouverture quand le mode est gardé du client précédent ;
 * illisible, « Autre » reste ouvert.
 */
@Component({
  selector: 'app-particular-settlement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldChoiceCardComponent,
    FoldChoiceGroupComponent,
    FoldInputComponent,
    FoldListboxComponent,
  ],
  templateUrl: './particular-settlement.html',
  styleUrl: './particular-settlement.scss',
})
export class ParticularSettlement {
  private readonly api = inject(ThirdPartyAppsService);

  readonly draft = input.required<ParticularSettlementDraft>();

  protected readonly payLink = PAY_LINK_CHOICE;
  protected readonly nameMax = 60;
  protected readonly referenceMax = 80;
  protected readonly apps = signal<readonly ThirdPartyAppView[]>([]);
  protected readonly appsFailed = signal(false);
  private appsRequested = false;
  private appsLoaded = false;

  protected readonly thirdParty = computed(() => this.draft().mode() === 'third_party_app');
  protected readonly other = computed(() => this.draft().appChoice() === OTHER_APP_CHOICE);
  protected readonly appOptions = computed(() => [
    ...this.apps().map((app) => ({ value: app.id, label: app.name })),
    { value: OTHER_APP_CHOICE, label: 'Autre…' },
  ]);

  /**
   * Un choix posé d'ailleurs — gardé du client précédent, ou repris d'un
   * brouillon : la liste se lit une fois, et l'application s'y confronte.
   */
  constructor() {
    effect(() => {
      const draft = this.draft();
      const apps = this.apps();
      if (draft.mode() !== 'third_party_app') {
        return;
      }
      draft.appChoice();
      untracked(() => {
        if (!this.appsRequested) {
          void this.loadApps();
        } else if (this.appsLoaded) {
          draft.reconcileApps(apps);
        }
      });
    });
  }

  /** Une carte choisie ; la carte grisée ne l'est jamais. */
  protected onMode(value: string | null): void {
    const mode = MODES.find((candidate) => candidate === value);
    if (mode === undefined) {
      return;
    }
    this.draft().mode.set(mode);
    if (mode === 'third_party_app' && !this.appsRequested) {
      void this.loadApps();
    }
  }

  protected onApp(value: string): void {
    const draft = this.draft();
    draft.appChoice.set(value);
    draft.listedAppName.set(this.apps().find((app) => app.id === value)?.name ?? null);
  }

  /** Les applications proposées : les non archivées seules. */
  async loadApps(): Promise<void> {
    this.appsRequested = true;
    this.appsFailed.set(false);
    try {
      const apps = await this.api.list();
      this.apps.set(apps);
      this.appsLoaded = true;
      this.draft().reconcileApps(apps);
    } catch {
      this.appsFailed.set(true);
      this.draft().reconcileApps(null);
    }
  }
}
