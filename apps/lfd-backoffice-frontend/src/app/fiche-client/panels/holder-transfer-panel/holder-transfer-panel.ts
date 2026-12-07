import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import {
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldFieldComponent,
  FoldFieldListComponent,
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';
import {
  ContactFields,
  EMPTY_COMPANY_CONTACT_DRAFT,
  isCompanyContactValid,
  type CompanyContactDraft,
} from '@lfd/b2b-ui/company';
import { httpErrorMessage } from '@lfd/endpoints';

import type { HolderTransferred } from '../../../comptes-clients/admin-company';
import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';

/** Le sujet de l'intention : un seul transfert par panneau ouvert. */
const TRANSFER_INTENT = 'holder-transfer';

/** Charge d'ouverture : la société, la révision lue, et le détenteur actuel. */
export interface HolderTransferPanelData {
  readonly companyId: string;
  /** La révision de la fiche lue : le transfert réécrit la fiche, et s'y compare. */
  readonly revision: number;
  readonly current: CompanyContactDraft;
}

/** Les deux temps du geste : saisir, puis confirmer en connaissance de cause. */
type TransferStep = 'form' | 'confirm';

/**
 * Panneau **Changer l'adresse du détenteur**.
 *
 * Changer l'adresse du détenteur, c'est donner la détention au compte de la
 * nouvelle adresse — jamais renommer le compte de quelqu'un à sa place. Le geste
 * envoie un lien d'accès et déplace des envois (mandat, avis, factures) : il se
 * confirme donc sur un écran qui nomme l'ancienne et la nouvelle adresse.
 *
 * Un refus du serveur (adresse non prouvée, fiche périmée, course perdue) reste
 * DANS le panneau, qui ne se ferme pas : le staff corrige ou relit sur place.
 */
@Component({
  selector: 'app-holder-transfer-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldButtonComponent,
    FoldCalloutComponent,
    FoldFieldListComponent,
    FoldFieldComponent,
    ContactFields,
  ],
  templateUrl: './holder-transfer-panel.html',
  styleUrl: './holder-transfer-panel.scss',
})
export class HolderTransferPanel {
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto' };

  private readonly service = inject(AdminCompaniesService);
  private readonly ref = inject(FoldPanelRef);
  private readonly notify = inject(NotifyService);
  private readonly intents = new GestureIntents();

  readonly data = input.required<HolderTransferPanelData>();

  protected readonly draft = signal<CompanyContactDraft>(EMPTY_COMPANY_CONTACT_DRAFT);
  protected readonly step = signal<TransferStep>('form');
  protected readonly submitting = signal(false);
  /** Le refus du serveur, dit tel quel dans le panneau. */
  protected readonly refusal = signal<string | null>(null);

  protected readonly previousEmail = computed(() => this.data().current.email);
  protected readonly nextEmail = computed(() => this.draft().email.trim());

  protected readonly canContinue = computed(
    () => isCompanyContactValid(this.draft()) && this.nextEmail() !== '',
  );

  constructor() {
    // Le détenteur actuel prérempli, l'adresse vide : c'est elle qu'on vient changer.
    effect(() => {
      this.draft.set({ ...this.data().current, email: '', role: '' });
    });
  }

  protected review(): void {
    if (!this.canContinue()) {
      return;
    }
    this.refusal.set(null);
    this.step.set('confirm');
  }

  protected back(): void {
    this.step.set('form');
  }

  protected async confirm(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.refusal.set(null);
    try {
      const { companyId, revision } = this.data();
      const result = await this.service.transferHolder(
        companyId,
        trim(this.draft()),
        revision,
        this.intents.keyFor(TRANSFER_INTENT),
      );
      this.intents.done(TRANSFER_INTENT);
      this.announce(result);
      this.ref.close(true);
    } catch (error) {
      this.refusal.set(httpErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }

  protected cancel(): void {
    this.ref.close();
  }

  private announce(result: HolderTransferred): void {
    const message = transferMessage(result, this.nextEmail());
    if (message.tone === 'warning') {
      this.notify.error(null, message.text);
    } else {
      this.notify.success(message.text);
    }
  }
}

/**
 * Ce qu'on annonce après le geste. L'e-mail qui n'est pas parti ne s'arrondit
 * pas : la détention a changé, mais personne n'a reçu de lien.
 */
export function transferMessage(
  result: HolderTransferred,
  email: string,
): { readonly tone: 'success' | 'warning'; readonly text: string } {
  if (result.outcome === 'unchanged') {
    return { tone: 'success', text: "C'est déjà l'adresse du détenteur." };
  }
  return result.mailAccepted
    ? { tone: 'success', text: `Détention transférée, l'accès est en route vers ${email}.` }
    : {
        tone: 'warning',
        text: "Détention transférée, mais l'e-mail d'accès n'est pas parti — prévenez le nouveau détenteur.",
      };
}

/** Rogne avant l'envoi — l'e-mail surtout, qui désigne le compte. */
function trim(draft: CompanyContactDraft): CompanyContactDraft {
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    fonction: draft.fonction.trim(),
    email: draft.email.trim(),
    phone: draft.phone.trim(),
    role: '',
  };
}
