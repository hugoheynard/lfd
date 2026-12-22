import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  untracked,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { CompanyActivationChecklist } from '@lfd/b2b-ui/company';
import type { CollectionMeansName, CompanyMemberRole } from '@lfd/contracts';
import {
  FoldButtonComponent,
  FoldEmptyStateComponent,
  FoldIconComponent,
  FoldLoadingStateComponent,
  FoldPanelHostService,
  FoldSurfaceDirective,
} from 'fold-ng';

import { AccountService } from '../../../account/account.service';
import { CompletionSheet } from '../completion/completion-sheet/completion-sheet';
import { AuthFacade } from '../../../auth/auth.facade';

/** Les états de l'écran — exclusifs, et c'est tout leur intérêt. */
type AccountView = 'loading' | 'signed-out' | 'failed' | 'incomplete' | 'dossier';

import { ClientBannerOutlet } from '../../nav/client-banner';
import { ClientActivation } from '../../client-activation.service';
import { ClientCollectionMeans } from '../../client-collection-means.service';
import { ClientAddresses } from '../../client-addresses.service';
import { ClientBankAccount } from '../../client-bank-account.service';
import { ClientMandate } from '../../client-mandate.service';
import { ClientBannerBlock } from '../../nav/client-banner-block/client-banner-block';
import { ClientChrome } from '../../client-chrome.service';
import { ClientCopyService } from '../../copy/client-copy.service';
import { ClientFeatureAccess } from '../../feature-access/client-feature-access.service';
import { ClientCompany } from '../../client-company.service';
import { ProOnboarding } from '../../pro-onboarding.service';
import { FoldScrollIndicatorComponent, FoldWellComponent } from '../../../../shared';
import { AccountCard } from '../account-card/account-card';
import { AddressesDeskCard } from '../addresses/addresses-desk-card/addresses-desk-card';
import { AddressesMobileCard } from '../addresses/addresses-mobile-card/addresses-mobile-card';
import { BankDeskCard } from '../bank/bank-desk-card/bank-desk-card';
import { BankMobileCard } from '../bank/bank-mobile-card/bank-mobile-card';
import {
  completionCount,
  completionFor,
  completionItems,
  completionSteps,
  type CompletionTarget,
} from '../completion/completion-items';
import { openCompletion } from '../completion/completion-open';
import { DataDeskCard } from '../data/data-desk-card/data-desk-card';
import { DataMobileCard } from '../data/data-mobile-card/data-mobile-card';
import { DossierCard } from '../dossier-card/dossier-card';
import { IdentityDeskCard } from '../identity/identity-desk-card/identity-desk-card';
import { IdentityMobileCard } from '../identity/identity-mobile-card/identity-mobile-card';
import { KbisDeskCard } from '../kbis/kbis-desk-card/kbis-desk-card';
import { KbisMobileCard } from '../kbis/kbis-mobile-card/kbis-mobile-card';
import { mandateStage } from '../mandate/mandate-section';
import { MandateDeskCard } from '../mandate/mandate-desk-card/mandate-desk-card';
import { MandateMobileCard } from '../mandate/mandate-mobile-card/mandate-mobile-card';
import { PaymentDeskCard } from '../payment/payment-desk-card/payment-desk-card';
import { PaymentMobileCard } from '../payment/payment-mobile-card/payment-mobile-card';
import { PreferencesDeskCard } from '../preferences/preferences-desk-card/preferences-desk-card';
import { PreferencesMobileCard } from '../preferences/preferences-mobile-card/preferences-mobile-card';
import { SupportCard } from '../support-card/support-card';
import { UsersDeskCard } from '../users/users-desk-card/users-desk-card';
import { UsersMobileCard } from '../users/users-mobile-card/users-mobile-card';

/**
 * Les neuf sujets, numérotés dans l'ordre de lecture. Le mandat suit le RIB
 * qu'il autorise à débiter. Les factures ont quitté le dossier le 2026-10-21
 * pour leur page, `/mes-factures` (plan `plan-page-mes-factures.md`).
 *
 * « Mes informations » n'en est plus (2026-09-14) : Mon compte est le dossier
 * de la SOCIÉTÉ, et la personne a sa propre page, `/mon-profil` (2026-09-22).
 */
const SECTIONS = [
  'identity',
  'users',
  'kbis',
  'addresses',
  'bank',
  'mandate',
  'payment',
  'preferences',
  'data',
] as const;

/**
 * Les rôles qui voient et déposent le RIB (`rib-client.md` §1) : le
 * détenteur, l'admin (depuis le 2026-10-27) et le rôle comptable. L'API refuse les autres ; l'écran ne leur
 * propose pas une carte qui ne ferait que dire non.
 */
const BANK_ROLES: ReadonlySet<CompanyMemberRole> = new Set(['owner', 'admin', 'billing']);

/**
 * `/mon-compte` — le dossier client, écrit pour celui qui le possède.
 *
 * **Jusqu'à neuf sections, pas neuf écrans.** Le rôle, le niveau de la boutique
 * et le drapeau du mandat en retirent ; le sommaire se renumérote sur ce qui
 * reste. Le back-office a une fiche à onglets parce
 * qu'un commercial y passe la journée ; un client y passe deux fois par an. Une
 * seule page, aucun sous-écran à retrouver — et le sommaire de bureau fait
 * DÉFILER, il ne change pas d'écran : chaque entrée pointe l'ancre de sa
 * section.
 *
 * **Deux cartes par section, une seule affichée** (règle de Hugo,
 * 2026-09-14). La carte BUREAU garde tout son contenu, et ses gestes
 * d'écriture ouvrent le panneau fold de la section. La carte MOBILE ne garde
 * que l'essentiel et un bouton pleine largeur en bas ; les phrases, les listes
 * et les formulaires sont dans le panneau. Les deux sont dans le DOM et le
 * CSS de la page masque l'une ou l'autre au pli — `display: none`, donc un
 * lecteur d'écran n'en lit qu'une. Les ancres du sommaire restent sur la
 * section.
 */
/** Le moyen lu demande-t-il un mandat ? Un moyen pas encore lu, oui : le prélèvement est le cas courant. */
function meansAsksMandate(means: CollectionMeansName | null): boolean {
  switch (means) {
    case 'sepa_debit':
    case null:
      return true;
    case 'bank_transfer':
    case 'card_link':
      return false;
  }
}

@Component({
  selector: 'app-compte-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AccountCard,
    AddressesDeskCard,
    AddressesMobileCard,
    BankDeskCard,
    BankMobileCard,
    ClientBannerBlock,
    CompanyActivationChecklist,
    ClientBannerOutlet,
    DataDeskCard,
    DataMobileCard,
    DossierCard,
    FoldButtonComponent,
    FoldIconComponent,
    FoldEmptyStateComponent,
    FoldLoadingStateComponent,
    FoldScrollIndicatorComponent,
    FoldSurfaceDirective,
    FoldWellComponent,
    IdentityDeskCard,
    IdentityMobileCard,
    KbisDeskCard,
    KbisMobileCard,
    MandateDeskCard,
    MandateMobileCard,
    PaymentDeskCard,
    PaymentMobileCard,
    PreferencesDeskCard,
    PreferencesMobileCard,
    SupportCard,
    UsersDeskCard,
    UsersMobileCard,
  ],
  templateUrl: './compte-page.html',
  styleUrl: './compte-page.scss',
  // La colonne à hauteur d'écran, en pile, ne vaut que pour le dossier : un
  // état de chargement ou la carte « Compléter » défilent comme une page.
  host: { '[class.dossier]': "view() === 'dossier'" },
})
export class ComptePage {
  protected readonly t = inject(ClientCopyService).t;
  private readonly chrome = inject(ClientChrome);
  protected readonly access = inject(ClientFeatureAccess);
  protected readonly onboarding = inject(ProOnboarding);

  private readonly auth = inject(AuthFacade);
  protected readonly account = inject(AccountService);

  /**
   * **Ce que l'écran peut montrer**, un seul à la fois.
   *
   * 🔴 Il empilait tout (relevé le 2026-09-14) : une lecture de `/me` en échec
   * s'affichait « Compte non reconnu », et une personne pas encore entrée voyait
   * la carte « Compléter mon dossier » au-dessus de sept cartes de compte vides.
   * Le compte complet ne se montre donc qu'à qui a une société ; sans société,
   * seule la carte de dossier ; sans entrée, seulement de quoi entrer.
   */
  protected readonly view = computed<AccountView>(() => {
    if (this.auth.isLoading()) {
      return 'loading';
    }
    if (!this.auth.isAuthenticated()) {
      return 'signed-out';
    }
    const status = this.account.status();
    if (status === 'error') {
      return 'failed';
    }
    if (status !== 'ready') {
      return 'loading';
    }
    return this.client.company() === null ? 'incomplete' : 'dossier';
  });

  protected retry(): void {
    this.account.load();
  }

  protected signIn(): void {
    this.auth.continueWithEmailCode('/mon-compte');
  }

  /**
   * 🔴 **L'identité vient de notre base** (`GET /me`), plus d'une maquette. Cet
   * écran affichait « Brasserie Marchand », son SIRET et son n° de TVA à
   * quelqu'un qui n'est pas elle — sur l'écran censé lui dire qui il est chez
   * nous.
   */
  protected readonly client = inject(ClientCompany);
  protected readonly company = this.client.company;

  /** Le RIB ne se montre qu'au détenteur, à l'admin et au rôle comptable de la société. */
  protected readonly showsBank = computed(() => this.client.readsBilling(BANK_ROLES));

  private readonly bank = inject(ClientBankAccount);

  /**
   * La carte mandat (`le-mandat-cote-client.md`) — trois conditions,
   * toutes nécessaires :
   *
   * - **le rôle du RIB** : le mandat autorise à débiter le compte que ces rôles
   *   gèrent ;
   * - **un RIB enregistré** : l'API refuse de frapper un mandat sans lui (§2) ;
   * - **le drapeau `customerMandate` ouvert** : fermé, les routes refusent en
   *   409, et la carte n'enverrait que des refus. Fermé tant qu'on ne sait pas.
   *
   * Le RIB est lu par ses propres cartes, montrées au même rôle : tant qu'elles
   * ne l'ont pas lu, `account()` vaut `null` et la carte mandat attend.
   *
   * Et jamais pour un client **au virement** ni **à la carte par lien** : il
   * n'a rien à signer, rien ne sera prélevé. Un moyen pas encore lu (ou en échec) laisse la carte : le
   * prélèvement est le cas courant, et la retirer sur une lecture manquée
   * ferait disparaître le mandat d'un client prélevé.
   */
  protected readonly showsMandate = computed(
    () =>
      this.client.managesBank() &&
      this.bank.account() !== null &&
      this.access.customerMandate() === 'open' &&
      meansAsksMandate(this.collectionMeans.means()),
  );

  private readonly document = inject(DOCUMENT);
  private readonly activation = inject(ClientActivation);
  private readonly collectionMeans = inject(ClientCollectionMeans);
  private readonly addresses = inject(ClientAddresses);
  private readonly mandates = inject(ClientMandate);
  private readonly panels = inject(FoldPanelHostService);

  /**
   * **Ce qui manque au dossier** (`mon-compte-ce-qui-manque.md`, « Ce que la page liste ») —
   * la synthèse du haut et les encarts des cartes lisent cette seule liste.
   * Vide tant que le verdict du serveur n'est pas lu, et s'il ne l'est jamais.
   */
  private readonly completion = computed(() => {
    const company = this.company();
    if (company === null) {
      return [];
    }
    return completionItems(
      {
        gate: this.activation.gate(),
        company,
        deliveryCount: this.addresses.deliveries().length,
        mintBlockers: this.mandates.mintBlockers(),
        mandateShown: this.showsMandate(),
        mandateActive: mandateStage(this.mandates.mandate()) === 'active',
      },
      this.t().account,
    );
  });

  /** Les lignes de la synthèse : « empêche l'activation » seulement sur une société en attente. */
  protected readonly completionSteps = computed(() =>
    completionSteps(this.completion(), this.company()?.status === 'pending', this.t().account),
  );

  protected readonly completionCount = computed(() =>
    completionCount(this.completion().length, this.t().account),
  );

  /** Les éléments de chaque carte, calculés une fois pour les neuf cartes. */
  protected readonly cardCompletion = computed(() => {
    const items = this.completion();
    return {
      identity: completionFor(items, 'identity'),
      users: completionFor(items, 'users'),
      kbis: completionFor(items, 'kbis'),
      addresses: completionFor(items, 'addresses'),
      bank: completionFor(items, 'bank'),
    };
  });

  /**
   * Un lien du sommaire : descend à sa section, sans changer d'écran.
   *
   * Un simple `href="#ancre"` se résout contre le `<base href="/">` de
   * l'application, pas contre la page : il menait à `/#compte-payment`,
   * c'est-à-dire l'accueil (constaté en production le 2026-10-22).
   */
  protected goToSection(event: MouseEvent, anchor: string): void {
    event.preventDefault();
    this.document.getElementById(anchor)?.scrollIntoView({ block: 'start' });
  }

  /** Un raccourci de la synthèse : le dialogue de l'élément. */
  /** La liste repliée, dans la feuille du bas : une étape choisie ouvre son dialogue. */
  protected async openCompletion(): Promise<void> {
    const key = await CompletionSheet.open(this.panels, {
      steps: this.completionSteps(),
      title: this.completionCount(),
      optionalNote: this.t().account.completion.optionalNote,
    }).closed;
    if (key !== undefined) {
      this.completeStep(key);
    }
  }

  protected completeStep(key: string): void {
    const item = this.completion().find((candidate) => candidate.key === key);
    if (item !== undefined) {
      this.complete(item.target);
    }
  }

  /** Le geste d'un encart ou d'un raccourci : le même dialogue que la carte. */
  protected complete(target: CompletionTarget): void {
    const company = this.company();
    if (company !== null) {
      openCompletion(target, {
        panels: this.panels,
        company,
        addresses: this.addresses,
        accounts: this.bank,
        mandates: this.mandates,
      });
    }
  }

  /** Le libellé de la pastille du rail : « Section 2 sur 7 ». */
  protected railPosition(active: number): string {
    return this.t()
      .account.railPosition.replace('{n}', String(active + 1))
      .replace('{total}', String(this.summary().length));
  }

  /**
   * Le sommaire — numéroté, chaque entrée pointant l'ancre de sa carte.
   *
   * La numérotation suit ce qui est MONTRÉ : une carte retirée ne laisse pas de
   * trou, sans quoi le sommaire promettrait une carte qu'on ne trouve pas.
   */
  protected readonly summary = computed(() => {
    const labels = this.t().account.sections;
    const bank = this.showsBank();
    const mandate = this.showsMandate();
    // Un site facturé par son principal n'a pas de carte KBIS : l'extrait est celui du principal.
    const kbis = this.client.billedBy() === null;
    const shown = SECTIONS.filter(
      (key) =>
        (bank || key !== 'bank') && (mandate || key !== 'mandate') && (kbis || key !== 'kbis'),
    );
    return shown.map((key, index) => ({
      key,
      label: labels[key],
      number: String(index + 1).padStart(2, '0'),
      anchor: `compte-${key}`,
    }));
  });

  constructor() {
    effect(() => this.chrome.kicker.set(this.t().nav.destinations.account));
    // Le verdict suit la société de `/me` : relue après chaque écriture, elle le relit.
    effect(() => {
      const company = this.company();
      if (company !== null) {
        untracked(() => {
          this.activation.follow(company);
          this.collectionMeans.follow(company);
        });
      }
    });
    this.chrome.back.set(null);
    this.chrome.menu.set(true);
    this.chrome.barOnDesktop.set(true);
    // En pile, le bandeau descend dans la page pour y défiler (voir le gabarit).
    // Rallumé en partant : l'écran suivant n'a pas repris le sien.
    this.chrome.bandNarrow.set(false);
    inject(DestroyRef).onDestroy(() => this.chrome.bandNarrow.set(true));
  }
}
