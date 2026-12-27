import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import type { CartAdjustment } from '@lfd/contracts';
import { httpErrorMessage } from '@lfd/endpoints';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldEmptyStateComponent,
  FoldListboxComponent,
  FoldLoadingStateComponent,
  FoldPanelBodyComponent,
  FoldPanelFooterComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  type FoldPanelDefaults,
  type FoldSelectOption,
} from 'fold-ng';

import {
  formatAdjustmentValue,
  fromCartAdjustment,
  PriceAlterationField,
  toCartAdjustment,
  type PriceAlteration,
} from '@lfd/b2b-ui/pricing';

import { PermissionsStore } from '../../auth/permissions.store';
import { NotifyService } from '../../notify.service';
import { OrderLateFeeService } from './order-late-fee.service';
// Le référentiel n'est lu que pour PROPOSER des choix : ce qui s'enregistre est
// un pourcentage nu, jamais l'identifiant d'un taux. Le serveur B2B ne dépend
// donc de rien du PIM — la seule jonction entre les deux est cet écran, et elle
// se coupe en fermant l'onglet.
import { VatRateHttpApi } from '../../pim/catalogue/vat-rates/vat-http-api';
import type { VatRate } from '../../pim/data/models';

type LoadState = 'loading' | 'ready' | 'error';

/** « 5,5 % » — jamais « 5.5 % » : le séparateur anglais ne se voit pas soi-même. */
function percentLabel(percent: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(percent)} %`;
}

/**
 * **La surtaxe de retard** — ce qu'une dérogation coûte, réglée depuis l'onglet
 * « Rattrapage » de l'heure limite (décidé par Hugo le 2026-12-26), sous son
 * propre droit `b2b_late_fee` : le montant d'une pénalité facturée ne se règle
 * pas avec les droits des autres réglages.
 *
 * ## Le taux n'a pas de défaut, et l'écran le dit
 *
 * `computeVatCents` **lève** quand une surtaxe arrive sans taux, au lieu de
 * retomber sur 20 % ou 5,5 % : une erreur bruyante coûte une commande, un
 * défaut plausible coûte toutes celles qu'on n'a pas regardées. Conséquence
 * ici : tant qu'un montant est posé sans taux, l'écran refuse d'enregistrer et
 * dit ce qui se passerait — il ne laisse pas découvrir la règle en production.
 */
@Component({
  selector: 'app-late-fee-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldEmptyStateComponent,
    FoldListboxComponent,
    FoldLoadingStateComponent,
    FoldPanelBodyComponent,
    FoldPanelFooterComponent,
    FoldPanelHeaderComponent,
    PriceAlterationField,
  ],
  templateUrl: './late-fee-dialog.html',
  styleUrl: './late-fee-dialog.scss',
})
export class LateFeeDialog {
  static readonly foldPanel: FoldPanelDefaults = { side: 'center', width: 'md', surface: 'solid' };

  private readonly ref = inject<FoldPanelRef<boolean>>(FoldPanelRef);
  private readonly api = inject(OrderLateFeeService);
  private readonly vatRates = inject(VatRateHttpApi);
  private readonly notify = inject(NotifyService);
  private readonly permissions = inject(PermissionsStore);

  /** Enregistrer demande `b2b_late_fee:write` ; sans lui, tout se lit seulement. */
  protected readonly canWrite = computed(() => this.permissions.can('b2b_late_fee:write'));

  protected readonly state = signal<LoadState>('loading');
  protected readonly saving = signal(false);
  protected readonly refusal = signal<string | null>(null);
  protected readonly fee = signal<CartAdjustment | null>(null);
  protected readonly vatRatePercent = signal<number | null>(null);
  protected readonly rates = signal<readonly VatRate[]>([]);
  /** Les taux n'ont pas répondu : on garde l'écran, on retire la promesse. */
  protected readonly ratesUnavailable = signal(false);

  /**
   * Le montant vu comme une altération de prix. Le sens est **structurel** — une
   * surtaxe majore, toujours — donc il ne se stocke pas.
   */
  protected readonly feeAlteration = computed(() => fromCartAdjustment(this.fee(), 'increase'));

  /**
   * Les taux proposables, **dédupliqués par pourcentage** : c'est le
   * pourcentage qu'on enregistre, et deux taux qui valent 20 % sont le même
   * choix. Le taux réglé s'ajoute quand il ne correspond plus à rien —
   * l'omettre effacerait silencieusement un réglage en ouvrant l'écran.
   */
  protected readonly rateChoices = computed<FoldSelectOption<string>[]>(() => {
    const seen = new Set<number>();
    const choices: FoldSelectOption<string>[] = [];
    for (const rate of this.rates()) {
      if (seen.has(rate.percent)) {
        continue;
      }
      seen.add(rate.percent);
      choices.push({
        value: String(rate.percent),
        label: `${rate.name} — ${percentLabel(rate.percent)}`,
      });
    }
    const current = this.vatRatePercent();
    if (current !== null && !seen.has(current)) {
      choices.push({
        value: String(current),
        label: `${percentLabel(current)} — hors référentiel`,
      });
    }
    return choices;
  });

  protected readonly rateValue = computed(() => {
    const percent = this.vatRatePercent();
    return percent === null ? null : String(percent);
  });

  /** Le taux enregistré ne correspond plus à aucun taux du référentiel. */
  protected readonly orphanRate = computed(() => {
    const current = this.vatRatePercent();
    return (
      current !== null &&
      !this.ratesUnavailable() &&
      this.rates().length > 0 &&
      !this.rates().some((rate) => rate.percent === current)
    );
  });

  /** Un montant sans taux : le serveur lèverait au calcul, donc on n'envoie pas. */
  protected readonly missingRate = computed(
    () => this.fee() !== null && this.vatRatePercent() === null,
  );

  /** Ce qui s'appliquera, en une phrase — le récapitulatif qu'on relit avant de valider. */
  protected readonly recap = computed(() => {
    const fee = this.fee();
    if (fee === null) {
      return 'Une commande rattrapée après sa limite ne coûtera rien de plus.';
    }
    const amount =
      fee.mode === 'amount'
        ? `${formatAdjustmentValue(fee)} HT`
        : `${formatAdjustmentValue(fee)} du sous-total`;
    const percent = this.vatRatePercent();
    return percent === null
      ? `Une dérogation ajoutera ${amount} au panier — reste à choisir le taux.`
      : `Une dérogation ajoutera ${amount} au panier, taxés à ${percentLabel(percent)}.`;
  });

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    this.ratesUnavailable.set(false);
    try {
      const [setting, rates] = await Promise.all([
        this.api.read(),
        // Les taux ne sont qu'une liste de CHOIX : leur absence n'empêche pas
        // de lire ni de relire le réglage, donc elle ne fait pas tomber l'écran.
        this.vatRates.list().catch((): VatRate[] => {
          this.ratesUnavailable.set(true);
          return [];
        }),
      ]);
      // Un taux archivé ne se propose plus.
      this.rates.set(rates.filter((rate) => !rate.archived));
      this.fee.set(setting?.fee ?? null);
      this.vatRatePercent.set(setting?.vatRatePercent ?? null);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected setFee(alteration: PriceAlteration | null): void {
    this.fee.set(toCartAdjustment(alteration));
  }

  protected onRate(value: string): void {
    this.vatRatePercent.set(Number(value));
  }

  protected async submit(): Promise<void> {
    const fee = this.fee();
    const percent = this.vatRatePercent();
    if (!this.canWrite() || this.saving() || this.missingRate()) {
      return;
    }
    this.saving.set(true);
    this.refusal.set(null);
    try {
      if (fee === null) {
        await this.api.clear();
        this.notify.success('Surtaxe retirée — le rattrapage est gratuit.');
      } else if (percent !== null) {
        await this.api.save({ fee, vatRatePercent: percent });
        this.notify.success('Surtaxe enregistrée.');
      }
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error, "La surtaxe n'a pas pu être enregistrée."));
    } finally {
      this.saving.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }
}
