import { GestureIntents } from '../../shared/gesture-intents';
import {
  ChangeDetectionStrategy,
  ElementRef,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import {
  BILLING_RHYTHM_KIND_LABELS,
  DEFERRED_TERM_LABELS,
  deferredTermSchema,
  MANDATE_STATUS_LABELS,
  publicPaymentDeadlineDays,
  SEPA_SCHEME_LABELS,
  toLegalForm,
  type CompanyBankAccountView,
  type DeferredTerm,
  type MintBlocker,
  type PayerBillingModeView,
  type PaymentMandateView,
} from '@lfd/contracts';
import {
  FoldBadgeComponent,
  FoldButtonComponent,
  FoldCalloutComponent,
  FoldDateComponent,
  FoldCardComponent,
  FoldDangerZoneComponent,
  FoldElementTitleComponent,
  FoldInlineConfirmComponent,
  FoldPanelHostService,
  FoldPageSectionComponent,
  FoldTimelineComponent,
  type FoldTimelineNode,
} from 'fold-ng';

import type { AdminCompanyDetail } from '../../comptes-clients/admin-company';
import { longDay } from '../../comptabilite/collection-month-wording';
import { saveBlob } from '../../shared/download/save-blob';
import { PayerBillingModeCard } from '../payer-billing-mode-card/payer-billing-mode-card';
import {
  MandatePreviewPanel,
  type MandatePreviewPanelData,
} from '../mandate-preview-panel/mandate-preview-panel';
import { ProofPanel, type ProofPanelData } from '../proof-panel/proof-panel';
import { BankAccountSection } from '../bank-account-section/bank-account-section';
import { BankTransferMeans } from '../bank-transfer-means/bank-transfer-means';
import {
  CollectionMeansChoice,
  type ShownCollectionMeans,
} from '../collection-means-choice/collection-means-choice';
import { MandateOptionsSection } from '../mandate-options-section/mandate-options-section';
import { NotifyService } from '../../notify.service';
import { MandatesService } from '../mandat/mandates.service';
import { mintBlockerLines } from '../mandat/mint-blockers';
import { isProofConflict } from '../mandat/proof-conflict';

/** Une ligne de la section : un moyen de règlement, et où il en est. */
interface PaymentMeanRow {
  readonly term: DeferredTerm;
  readonly label: string;
  readonly granted: boolean;
  /** Le client l'a demandé et il n'est pas encore accordé. */
  readonly requested: boolean;
}

/**
 * Un retrait possible, tel que la zone de danger l'affiche.
 *
 * `key` est soit un terme accordé, soit le mandat : une seule liste plutôt que
 * deux blocs, parce que du point de vue du client ce sont les mêmes dégâts —
 * quelque chose qu'il avait ne l'est plus.
 */
interface DangerousAction {
  readonly key: DeferredTerm | 'mandate';
  readonly label: string;
  readonly consequence: string;
  readonly question: string;
  /** Le mot exact à taper pour confirmer. */
  readonly match: string;
}

/**
 * Section **Moyens de paiement** d'une fiche client (staff).
 *
 * Les moyens sont **cumulatifs**. Payer à la commande n'est pas un réglage :
 * c'est le socle, offert à tout le monde, et il ne se retire pas. Ce qui
 * s'accorde, ce sont des **crédits** — régler plus tard —, et les accorder
 * n'enlève rien : un client au mensuel doit pouvoir régler une commande
 * ponctuelle à part. Dès qu'un crédit est accordé, il devient le **défaut** à
 * l'encaissement : c'est le régime négocié.
 *
 * Facturer au terme suppose de savoir encaisser : la section porte donc aussi
 * le **mandat de prélèvement**. Elle le charge et le mute elle-même plutôt que
 * de le faire remonter à la fiche — le mandat n'intéresse personne d'autre, et
 * la page qui l'héberge est déjà longue.
 *
 * Tout ce qui **retire** quelque chose au client est rassemblé en bas, dans une
 * zone de danger à saisie confirmée. Un « Retirer » posé à côté d'un
 * « Débloquer » finit par être cliqué, et le client ne l'apprend qu'à la
 * commande suivante — ou à l'échéance.
 */
/**
 * Combien de caractères de la RUM il faut retaper pour révoquer.
 *
 * Six : le tirage final, la partie qui distingue deux mandats du même client le
 * même jour. Recopier les 24 caractères ferait un copier-coller, c'est-à-dire un
 * geste qui ne prouve rien.
 */
const RUM_CONFIRM_LENGTH = 6;

/**
 * Ce que l'écran dit quand la signature vise une pièce remplacée entre-temps.
 * Le message du serveur parle de « recharger la fiche » : la section se relit
 * d'elle-même, il ne reste donc que le geste qui compte — relire le scan.
 */
const PROOF_REPLACED_ON_SIGN =
  "La pièce a été remplacée depuis que vous l'avez ouverte : relisez-la avant d'activer.";

@Component({
  selector: 'app-paiement-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PayerBillingModeCard,
    DatePipe,
    BankAccountSection,
    BankTransferMeans,
    CollectionMeansChoice,
    MandateOptionsSection,
    FoldPageSectionComponent,
    FoldCardComponent,
    FoldCalloutComponent,
    FoldDateComponent,
    FoldBadgeComponent,
    FoldButtonComponent,
    FoldDangerZoneComponent,
    FoldElementTitleComponent,
    FoldInlineConfirmComponent,
    FoldTimelineComponent,
  ],
  templateUrl: './paiement-section.html',
  styleUrl: './paiement-section.scss',
})
export class PaiementSection {
  private readonly mandates = inject(MandatesService);
  /** Les intentions des gestes du mandat (dépôt du scan, révocation) : un double clic ne refait rien. */
  private readonly mandateIntents = new GestureIntents();
  private readonly notify = inject(NotifyService);

  /**
   * La société concernée ; `null` tant qu'elle n'existe pas (mode ouverture).
   *
   * Obligatoire, même nulle : la fiche l'a perdue le 2026-10-20 (`4f49992e0`),
   * et la section, croyant le compte pas encore ouvert, a caché le RIB et le
   * mandat de tous les clients sans qu'aucun contrôle ne rougisse. Requise, son
   * oubli ne compile plus.
   */
  readonly companyId = input.required<string | null>();
  /** Raison sociale — rappelée dans le panneau, pour ne pas mandater le mauvais compte. */
  readonly companyName = input('');
  /** Les crédits accordés — vide veut dire « paie à la commande », comme tout le monde. */
  readonly grantedTerms = input.required<readonly DeferredTerm[]>();
  /** Le crédit **demandé** par le client, en attente d'arbitrage ; `null` = aucun. */
  readonly requestedTerm = input<DeferredTerm | null>(null);
  /**
   * Le SIREN de la société. Pas affiché ici : lu pour **relire** la section quand
   * l'identité change, parce que les mentions du mandat en dépendent — la raison
   * sociale (`companyName`) joue le même rôle.
   */
  readonly siren = input('');
  /**
   * La forme juridique de la société (`formeJuridique`) — de quoi préremplir la
   * case « forme » d'un RIB vide. `''` = inconnue, rien ne se propose.
   */
  readonly companyLegalForm = input('');
  /**
   * Le compte entier, pour la carte du mode de facturation, qui vit dans le
   * bloc « Paiement différé » ; `null` à l'ouverture d'un compte, où la
   * société n'existe pas encore.
   */
  readonly company = input<AdminCompanyDetail | null>(null);

  /**
   * Le délai légal d'un **organisme public**, en jours ; `null` pour une
   * entreprise. Un organisme public paie par virement sur mandat administratif,
   * après dépôt de la facture sur Chorus Pro : la section ne montre alors qu'un
   * bloc fixe, sans carte, sans RIB, sans mandat SEPA et sans choix du moyen.
   */
  protected readonly publicDeadline = computed(() => {
    const form = toLegalForm(this.companyLegalForm());
    return form === null ? null : publicPaymentDeadlineDays(form);
  });

  /** Le staff change l'ensemble complet des crédits accordés. */
  readonly grantedTermsChange = output<readonly DeferredTerm[]>();
  /** Une mention d'identité manque au mandat : la fiche ouvre le panneau d'identité. */
  readonly editIdentity = output<void>();
  /**
   * Le RIB a été écrit, ou un mandat signé ou révoqué : la fiche se relit, car
   * ses étapes « RIB du client » et « Mandat SEPA signé » en dépendent.
   */
  readonly debitSetupChange = output<void>();

  protected readonly mandate = signal<PaymentMandateView | null>(null);
  /** Le schéma FIGÉ sur le mandat, pas celui de l'entité : c'est lui que le lot prélève. */
  protected readonly schemeLabels = SEPA_SCHEME_LABELS;
  /**
   * Le RIB du client, remonté par le bloc qui le charge.
   *
   * Il n'est **pas** affiché ici — c'est ce bloc-là qui le montre. Il sert
   * uniquement à dire où en est le dossier sur la frise. Le charger une seconde
   * fois pour l'avoir en propre ferait deux états du même fait, qui
   * divergeraient à la première écriture.
   */
  protected readonly bankAccount = signal<CompanyBankAccountView | null>(null);
  /** Le RIB a-t-il déjà été lu une fois ? Sa première lecture ne relit pas la section. */
  private bankRead = false;

  /**
   * Ce qui empêche aujourd'hui de frapper, tel que le serveur le calcule — par la
   * même fonction que la frappe. Vide tant que la section n'est pas lue.
   */
  protected readonly mintBlockers = signal<readonly MintBlocker[]>([]);
  /**
   * Le schéma sous lequel l'émetteur frapperait un mandat, lu sur la même
   * section. Interentreprises ⇒ le RIB exige la civilité ou forme juridique du
   * titulaire. `null` (inconnu, ou lecture échouée) ⇒ non exigée à l'écran.
   */
  protected readonly holderLegalFormRequired = signal(false);
  /** Les mentions manquantes en clair, chacune avec l'endroit où la saisir. */
  protected readonly blockerLines = computed(() => mintBlockerLines(this.mintBlockers()));
  protected readonly needsIdentity = computed(() =>
    this.blockerLines().some((line) => line.place === 'identity'),
  );
  protected readonly needsBank = computed(() =>
    this.blockerLines().some((line) => line.place === 'bank'),
  );
  protected readonly busy = signal(false);

  constructor() {
    // La raison sociale et le SIREN sont LUS ici : quand le panneau d'identité
    // les complète, la fiche relit la société, et les mentions du mandat changent.
    effect(() => {
      const id = this.companyId();
      this.companyName();
      this.siren();
      if (id !== null) {
        void this.load(id);
      }
    });
  }

  /**
   * Le RIB remonté par son bloc. Après sa première lecture, chaque remontée suit
   * une écriture — et le RIB porte deux mentions du mandat (le compte, la forme
   * juridique du titulaire) : la section se relit pour les recompter.
   */
  protected onBankAccount(account: CompanyBankAccountView | null): void {
    this.bankAccount.set(account);
    const id = this.companyId();
    if (this.bankRead && id !== null) {
      void this.load(id);
      this.debitSetupChange.emit();
    }
    this.bankRead = true;
  }

  /** Amène l'étape du RIB sous les yeux : c'est là que se saisissent ses mentions. */
  protected goToBank(): void {
    this.bankStep()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  private readonly bankStep = viewChild('bankStep', { read: ElementRef<HTMLElement> });
  private readonly mandateStep = viewChild('mandateStep', { read: ElementRef<HTMLElement> });

  /**
   * Amène sous les yeux l'étape qu'une ligne de l'encart d'activation réclame —
   * le RIB ou le mandat. Pas de panneau : les deux se règlent ici, en place.
   */
  reveal(step: 'bank_account' | 'mandate'): void {
    const target = step === 'bank_account' ? this.bankStep() : this.mandateStep();
    target?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /**
   * Le mode de facturation du payeur, tel que la carte du mode l'a lu ;
   * `null` tant qu'il n'est pas lu (ou pas lisible, faute du droit
   * comptabilité). Le rythme du paiement au compte, c'est lui : le crédit
   * accordé n'en porte aucun.
   */
  protected readonly billingMode = signal<PayerBillingModeView | null>(null);

  /** Le rythme dit en clair — le mode en vigueur, et le programmé s'il y en a un. */
  protected readonly rhythm = computed<string | null>(() => {
    const view = this.billingMode();
    if (view === null) {
      return null;
    }
    const current = BILLING_RHYTHM_KIND_LABELS[view.mode];
    const said = view.since === null ? `${current} (mode non choisi)` : current;
    return view.scheduled === null
      ? said
      : `${said} — programmé : ${BILLING_RHYTHM_KIND_LABELS[view.scheduled.mode]}, à partir du ${longDay(view.scheduled.effectiveAt)}`;
  });

  protected readonly rows = computed<readonly PaymentMeanRow[]>(() => {
    const granted = this.grantedTerms();
    return deferredTermSchema.options.map((term) => ({
      term,
      label: DEFERRED_TERM_LABELS[term],
      granted: granted.includes(term),
      requested: this.requestedTerm() === term && !granted.includes(term),
    }));
  });

  /** Un crédit accordé signifie « facturé puis encaissé », donc un mandat à avoir. */
  /**
   * Le moyen que le choix montre, et l'entité qui encaisse ; `null` tant
   * qu'il n'est pas lu (ou illisible) : la section montre alors le
   * prélèvement, comme avant que le virement existe.
   */
  protected readonly shownMeans = signal<ShownCollectionMeans | null>(null);
  /** Le moyen montré ; tant qu'il n'est pas lu, le prélèvement. */
  protected readonly means = computed(() => this.shownMeans()?.means ?? 'sepa_debit');
  /** Le dessous suit le choix : le virement et la carte par lien n'ont ni RIB ni mandat. */
  protected readonly withoutMandate = computed(() => {
    switch (this.means()) {
      case 'sepa_debit':
        return false;
      case 'bank_transfer':
      case 'card_link':
        return true;
    }
  });

  protected readonly settlesOnAccount = computed(() => this.grantedTerms().length > 0);

  /** Un mandat sur lequel on peut prélever aujourd'hui. */
  protected readonly debitable = computed(() => this.mandate()?.status === 'active');

  /**
   * **La frise : les coordonnées, l'autorisation, l'ouverture.**
   *
   * Rail **vertical**, aucune
   * icône de statut, et ce sont les **libellés qui portent l'état** — « Aucun RIB
   * enregistré » plutôt qu'une pastille éteinte à côté de « RIB ». Un libellé
   * qui change se lit sans avoir appris le code couleur, et il reste lisible
   * quand on ne voit pas la pastille. Les icônes des nœuds, elles, ne disent
   * pas l'état mais le **sujet** — et ce sont les mêmes que celles des trois
   * titres d'étape en dessous, pour qu'on retrouve d'un coup d'œil à quel bloc
   * chaque ligne de la frise renvoie.
   *
   * ⚠️ `credit-card`, `banknote`, `contracts`, `repeat` : des noms du jeu fold,
   * vérifiés contre `FOLD_BUILTIN_ICONS`. `card` et `file` n'en font PAS partie,
   * et le typecheck ne l'aurait pas dit — seul le build AOT lit les gabarits.
   *
   * 🔴 La frise **décrit**, elle ne commande pas. Aucune étape n'est verrouillée
   * par la précédente : un commercial débloque un crédit devant son client et
   * fait suivre le mandat. Bloquer le geste pour tenir une belle séquence ferait
   * perdre la vente que la séquence sert — c'est ce que le callout « Rien pour
   * encaisser » accompagne, au lieu de l'empêcher.
   */
  protected readonly steps = computed<readonly FoldTimelineNode[]>(() => {
    const account = this.bankAccount();
    const mandate = this.mandate();
    const granted = this.grantedTerms();

    return [
      {
        key: 'rib',
        id: null,
        icon: 'banknote',
        label: account === null ? 'Aucun RIB enregistré' : `RIB enregistré — ••••${account.last4}`,
        done: account !== null,
      },
      {
        key: 'mandate',
        id: null,
        icon: 'contracts',
        label: this.mandateStepLabel(mandate),
        done: this.debitable(),
      },
      {
        key: 'terms',
        id: null,
        icon: 'repeat',
        label:
          granted.length === 0
            ? 'Paiement au compte non accordé'
            : granted.map((term) => DEFERRED_TERM_LABELS[term]).join(', ') + ' — accordé',
        done: granted.length > 0,
      },
    ];
  });

  /**
   * Le libellé de l'étape du mandat, qui distingue trois états que la seule
   * pastille confondrait : jamais signé, signé et actif, signé puis révoqué.
   *
   * Un mandat révoqué n'est PAS « aucun mandat » : il dit qu'on a eu
   * l'autorisation et qu'on ne l'a plus, ce qui ne se répare pas du même geste.
   */
  private mandateStepLabel(mandate: PaymentMandateView | null): string {
    if (mandate === null) {
      return 'Aucun mandat de prélèvement';
    }
    // Les quatre chiffres n'existent que sur un mandat Stripe ; un mandat frappé
    // ici n'en a pas. On nomme donc par la RUM, qui est toujours renseignée.
    const suffix = mandate.last4 === '' ? mandate.reference : `••••${mandate.last4}`;
    if (mandate.status === 'active') {
      return `Mandat signé, actif — ${suffix}`;
    }
    return `Mandat ${MANDATE_STATUS_LABELS[mandate.status].toLowerCase()} — ${suffix}`;
  }

  protected readonly statusLabel = computed(() => {
    const status = this.mandate()?.status;
    return status === undefined ? '' : MANDATE_STATUS_LABELS[status];
  });

  /**
   * Ce qui peut être retiré à ce client, à cet instant. Vide → pas de zone de
   * danger du tout : une section « dangereuse » toujours affichée cesse d'être
   * lue au bout de trois fiches.
   */
  protected readonly dangerous = computed<readonly DangerousAction[]>(() => {
    const credits = this.grantedTerms().map((term) => ({
      key: term,
      // On retire un RÉGIME — le paiement au compte —, pas une somme : le mot
      // « crédit » le ferait lire comme un montant accordé.
      label: `Retirer le ${DEFERRED_TERM_LABELS[term].toLowerCase()}`,
      consequence: 'Le client devra régler à la commande, dès la prochaine.',
      question: `Retirer le ${DEFERRED_TERM_LABELS[term].toLowerCase()} à ce client ?`,
      match: DEFERRED_TERM_LABELS[term],
    }));
    const current = this.mandate();
    // 🔴 `draft` AUTANT que `active` (corrigé le 2026-09-13). Un brouillon
    // n'était listé nulle part : impossible de l'abandonner à l'écran, et
    // l'index d'unicité interdit d'en frapper un second. Une société à laquelle
    // on avait frappé un mandat erroné n'avait donc **aucune sortie** — sauf en
    // SQL. L'agrégat sait révoquer un brouillon depuis la veille ; il manquait
    // l'endroit pour le demander.
    if (current === null || (current.status !== 'active' && current.status !== 'draft')) {
      return credits;
    }
    const isDraft = current.status === 'draft';
    return [
      ...credits,
      {
        key: 'mandate' as const,
        label: isDraft
          ? `Abandonner le mandat ${current.reference}`
          : `Révoquer le mandat ${current.reference}`,
        // Deux conséquences, parce que ce ne sont pas les mêmes faits : un
        // brouillon n'a jamais autorisé personne, un actif oui. Dire « plus
        // aucun prélèvement ne partira » d'un mandat qui n'a jamais pu prélever
        // ferait croire qu'on retire quelque chose au client.
        consequence: isDraft
          ? 'Le papier déjà envoyé deviendra sans valeur. Sa référence ne sera pas réutilisée.'
          : 'Plus aucun prélèvement ne pourra partir sur ce compte.',
        question: isDraft
          ? 'Abandonner ce mandat non signé ?'
          : 'Retirer l’autorisation de prélever ?',
        // 🔴 La fin de la RUM, et non les 4 chiffres du compte (corrigé le
        // 2026-09-13). `last4` vient du mandat Stripe ; un mandat que NOUS
        // frappons naît sans — il peut l'être avant même que le RIB soit
        // recopié. Le mot à taper était donc VIDE, la confirmation ne pouvait
        // pas aboutir, et la révocation était inatteignable depuis l'écran
        // sans que rien ne le dise.
        //
        // La RUM est renseignée par construction, elle est affichée juste
        // au-dessus, et c'est elle qui est imprimée sur le papier signé : taper
        // autre chose signifie qu'on ne regarde pas le bon mandat.
        match: current.reference.slice(-RUM_CONFIRM_LENGTH),
      },
    ];
  });

  /** Accorde un crédit — l'ensemble complet part au serveur. */
  protected toggle(term: DeferredTerm): void {
    const granted = this.grantedTerms();
    const next = granted.includes(term)
      ? granted.filter((candidate) => candidate !== term)
      : [...granted, term];
    this.grantedTermsChange.emit(next);
  }

  /** Exécute un retrait confirmé de la zone de danger. */
  protected async runDanger(key: DeferredTerm | 'mandate'): Promise<void> {
    if (key === 'mandate') {
      await this.revoke();
      return;
    }
    this.toggle(key);
  }

  /** Ouvre la saisie d'IBAN, puis recharge : l'écran reflète ce qui a été écrit. */

  protected async uploadProof(event: Event): Promise<void> {
    const picker = event.target as HTMLInputElement;
    const file = picker.files?.[0];
    const id = this.companyId();
    if (file === undefined || id === null) {
      return;
    }
    picker.value = '';
    // Un fichier choisi est une intention : un autre fichier en est une autre.
    const subject = `proof|${id}|${file.name}|${String(file.size)}|${String(file.lastModified)}`;
    const key = this.mandateIntents.keyFor(subject);
    if (
      await this.run(id, () => this.mandates.uploadProof(id, file, key), 'Mandat signé déposé.')
    ) {
      this.mandateIntents.done(subject);
    }
  }

  /**
   * Frappe le mandat, puis recharge.
   *
   * `run` rend le trio muter / annoncer / relire, et le `void` du retour suffit
   * ici : l'identifiant rendu par le serveur ne sert à rien à l'écran, qui
   * relit la section de toute façon. Le garder pour l'afficher ferait une
   * seconde source de vérité sur ce qu'est le mandat courant.
   */
  protected async mint(): Promise<void> {
    const id = this.companyId();
    if (id === null || !this.canMint()) {
      return;
    }
    const minted = await this.run(
      id,
      async () => {
        await this.mandates.mint(id);
      },
      "Mandat frappé. Il reste à l'imprimer et à le faire signer.",
    );
    // Un refus (`MandateMentionsMissingError`, 409) a dit son message en toast ;
    // la relecture remet la liste des mentions à jour sous le bouton.
    if (!minted) {
      await this.load(id);
    }
  }

  /**
   * Peut-on frapper un mandat ? Seulement quand il n'y en a aucun, ou que le
   * dernier est mort.
   *
   * ⚠️ Un mandat `draft` fait dire NON : le serveur refuserait en 409, et un
   * bouton dont la seule issue est un message d'erreur vaut moins que pas de
   * bouton du tout.
   *
   * Ce qui manque au mandat ne cache PLUS le geste (2026-09-15) : le bouton
   * reste là, désactivé par {@link canMint}, et la liste dit quoi saisir.
   */
  protected readonly mintable = computed(() => {
    const status = this.mandate()?.status;
    return status === undefined || status === 'revoked' || status === 'failed';
  });

  /**
   * Le bouton « Frapper » est-il armé ? Quand rien ne manque, d'après le serveur
   * (`mintBlockers`) — RIB, émetteur et mentions interentreprises compris. Il
   * refuserait en 409 sinon.
   */
  protected readonly canMint = computed(() => this.mintable() && this.mintBlockers().length === 0);

  /**
   * Récupère la pièce déposée et la remet à l'utilisateur.
   *
   * 🔴 En TÉLÉCHARGEMENT et non dans un onglet, alors que la route sait servir
   * les deux. Ouvrir un onglet après un `await` se fait bloquer comme une
   * fenêtre surgissante sur une partie des navigateurs : le geste échouerait
   * silencieusement, au pire moment — quelqu'un qui cherche une preuve en
   * contestation. Le fichier descend, et l'onglet reste au choix de qui le veut.
   *
   * Hors de `run` : c'est une LECTURE. La passer par le trio muter / annoncer /
   * relire rechargerait la section pour rien et annoncerait un changement qui
   * n'a pas eu lieu.
   */
  protected async downloadProof(): Promise<void> {
    const id = this.companyId();
    const mandate = this.mandate();
    if (id === null || mandate === null) {
      return;
    }
    this.busy.set(true);
    try {
      saveBlob(
        await this.mandates.proof(id, mandate.id),
        mandate.proofFileName || 'mandat-signe.pdf',
      );
    } catch (error) {
      this.notify.error(error, "Le mandat signé n'a pas pu être récupéré.");
    } finally {
      this.busy.set(false);
    }
  }

  private readonly panels = inject(FoldPanelHostService);

  /**
   * Ouvre le mandat émis — le voir, le télécharger, l'envoyer au client.
   *
   * Le panneau relit le mandat lui-même plutôt que de le recevoir : deux écrans
   * l'ouvrent, et faire descendre l'état par les deux aurait donné deux sources
   * de vérité sur « ce document est-il signable ».
   */
  protected openMandate(): void {
    const id = this.companyId();
    if (id === null) {
      return;
    }
    this.panels.open<MandatePreviewPanelData>(MandatePreviewPanel, {
      data: { companyId: id, companyLabel: this.companyName() },
    });
  }

  /** Ouvre le scan déposé — le voir avant de le télécharger. */
  protected openProof(): void {
    const id = this.companyId();
    const mandate = this.mandate();
    if (id === null || mandate === null) {
      return;
    }
    this.panels.open<ProofPanelData>(ProofPanel, {
      data: { companyId: id, mandateId: mandate.id, fileName: mandate.proofFileName },
    });
  }

  /**
   * Amène la zone de danger sous les yeux, plutôt que d'y dupliquer le geste.
   *
   * La révocation vit en bas de la fiche, derrière un mot à retaper — c'est
   * voulu : une section dangereuse toujours visible cesse d'être lue. Mais elle
   * était **introuvable depuis le mandat**, qui est l'endroit où l'on se pose la
   * question. Le bouton ne révoque donc pas : il conduit.
   *
   * `smooth` et non un saut : un déplacement instantané vers une zone rouge fait
   * croire à un changement d'écran, et on cherche alors ce qu'on vient de
   * casser.
   */
  protected goToRevoke(): void {
    this.dangerZone()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /**
   * ⚠️ `viewChild` et non une référence de gabarit passée en paramètre : la zone
   * de danger vit dans un `@if`, donc dans une vue imbriquée, et sa référence
   * n'est pas visible depuis le bloc du mandat. Le compilateur le dit — encore
   * faut-il ne pas prendre son refus pour un caprice.
   */
  private readonly dangerZone = viewChild('dangerZone', { read: ElementRef<HTMLElement> });

  /** La date saisie pour la signature — `AAAA-MM-JJ`, celle du papier. */
  protected readonly signedAt = signal('');

  /**
   * Un brouillon attend-il sa signature ?
   *
   * Séparé de `mintable()` : les deux sont exclusifs, et les confondre ferait
   * afficher les deux gestes sur le même état.
   */
  protected readonly signable = computed(() => this.mandate()?.status === 'draft');

  /**
   * Déclare le mandat signé.
   *
   * La date part telle que saisie, sans normalisation ici : le serveur en
   * refuse la forme ET le fond (une date à venir, un mandat qui n'est pas un
   * brouillon). Revalider à l'écran ferait une seconde définition de « date
   * acceptable », et c'est celle que l'utilisateur lit qui dériverait.
   *
   * La date saisie reste en place après un refus : sur une pièce remplacée, le
   * geste suivant est de relire le nouveau scan puis de réactiver, pas de
   * retaper la date du papier.
   */
  protected async sign(): Promise<void> {
    const id = this.companyId();
    const mandate = this.mandate();
    const at = this.signedAt();
    if (id === null || mandate === null || at === '') {
      return;
    }
    // La révision part de la vue AFFICHÉE, pas d'une relecture : c'est la pièce
    // que le staff a regardée qu'il atteste.
    const signed = await this.run(
      id,
      () => this.mandates.sign(id, mandate.id, at, mandate.proofRevision),
      'Mandat signé et actif.',
      PROOF_REPLACED_ON_SIGN,
    );
    if (signed) {
      this.signedAt.set('');
      this.debitSetupChange.emit();
    }
  }

  private async revoke(): Promise<void> {
    const id = this.companyId();
    if (id === null) {
      return;
    }
    const subject = `revoke|${id}`;
    const key = this.mandateIntents.keyFor(subject);
    if (await this.run(id, () => this.mandates.revoke(id, key), 'Mandat révoqué.')) {
      this.mandateIntents.done(subject);
      this.debitSetupChange.emit();
    }
  }

  /**
   * Mute, annonce, recharge — le trio est le même pour tous les gestes. Rend
   * `true` au succès.
   *
   * Un refus « la pièce a changé » (`isProofConflict`) relit aussi la section :
   * la vue est périmée, et la garder ferait recommencer sur la même. Le geste
   * peut nommer ce cas par `conflictMessage` ; sinon le message du serveur
   * s'affiche.
   */
  private async run(
    companyId: string,
    mutate: () => Promise<void>,
    done: string,
    conflictMessage?: string,
  ): Promise<boolean> {
    this.busy.set(true);
    try {
      await mutate();
      this.notify.success(done);
      await this.load(companyId);
      return true;
    } catch (error) {
      if (!isProofConflict(error)) {
        this.notify.error(error, "L'opération a échoué.");
        return false;
      }
      // Le message de l'écran PRIME sur celui de l'enveloppe quand le geste en
      // donne un : `httpErrorMessage` ne rend le repli qu'à défaut de message.
      this.notify.refused(
        conflictMessage === undefined ? error : null,
        conflictMessage ?? "L'opération a échoué.",
      );
      await this.load(companyId);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Charge le mandat courant. Un échec laisse la section **muette** plutôt que
   * bruyante : le mandat est un à-côté de la fiche, et un canal Stripe non
   * configuré ne doit pas couvrir l'écran d'erreurs à chaque ouverture.
   */
  private async load(companyId: string): Promise<void> {
    try {
      const section = await this.mandates.section(companyId);
      this.mandate.set(section.mandate);
      this.mintBlockers.set(section.mintBlockers);
      this.holderLegalFormRequired.set(section.issuerScheme === 'B2B');
    } catch {
      this.mandate.set(null);
      this.mintBlockers.set([]);
      this.holderLegalFormRequired.set(false);
    }
  }
}
