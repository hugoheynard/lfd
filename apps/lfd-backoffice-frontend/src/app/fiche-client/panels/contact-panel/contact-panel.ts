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
  type FoldPanelDefaults,
  FoldPanelHeaderComponent,
  FoldPanelRef,
} from 'fold-ng';
import {
  ContactFields,
  EMPTY_COMPANY_CONTACT_DRAFT,
  isAdditionalContactValid,
  isCompanyContactValid,
  type CompanyContactDraft,
} from '@lfd/b2b-ui/company';

import { AdminCompaniesService } from '../../../comptes-clients/admin-companies.service';
import { isStaleSheet } from '../../../comptes-clients/sheet-revision';
import { NotifyService } from '../../../notify.service';
import { GestureIntents } from '../../../shared/gesture-intents';

/**
 * La fermeture qui demande « Changer l'adresse du détenteur » : l'e-mail du
 * détenteur est figé ici, et la fiche enchaîne sur le transfert de détention.
 */
export const CHANGE_HOLDER_EMAIL = 'change-holder-email';

/** Le sujet de l'intention : un seul ajout par panneau ouvert. */
const ADD_CONTACT_INTENT = 'add-contact';

/**
 * Qui l'on édite : le **détenteur** (aplati sur la société) ou un interlocuteur
 * additionnel — nouveau (`contactId` nul) ou existant.
 *
 * Un discriminant plutôt que deux panneaux : les champs sont les mêmes, et deux
 * composants divergeraient au premier ajouté d'un seul côté.
 */
export type AdminContactTarget =
  { readonly kind: 'primary' } | { readonly kind: 'additional'; readonly contactId: string | null };

/** Charge d'ouverture : la société, la cible, et de quoi préremplir. */
export interface AdminContactPanelData {
  readonly companyId: string;
  /** La révision de la fiche lue : le détenteur vit sur la fiche, et s'y compare. */
  readonly revision: number;
  readonly target: AdminContactTarget;
  readonly initial: CompanyContactDraft;
}

/**
 * Panneau **Contact** côté staff — le même geste que côté client, depuis l'autre
 * côté du comptoir (Porte B).
 *
 * Le carnet d'adresses d'une société n'a rien de réservé au client : le
 * commercial qui a un interlocuteur au téléphone doit pouvoir le noter tout de
 * suite. Ce qu'il ne fait pas ici, c'est ouvrir un **accès** — noter un numéro
 * et donner les clés de l'espace sont deux décisions, et les confondre ferait
 * d'un carnet d'adresses une liste de droits.
 */
@Component({
  selector: 'app-admin-contact-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FoldPanelHeaderComponent, FoldButtonComponent, FoldCalloutComponent, ContactFields],
  templateUrl: './contact-panel.html',
  styleUrl: './contact-panel.scss',
})
export class AdminContactPanel {
  /**
   * Nature du panneau : tiroir latéral au large, **bottom-sheet** sur étroit
   * (`side: 'auto'`). Un tiroir de 490 px sur un téléphone, c'est un plein
   * écran qui feint d'être un côté ; la feuille par le bas dit ce qu'elle est
   * et laisse le pouce à portée du pied de panneau.
   *
   * Déclaré ICI : le côté appartient à la nature du panneau, pas au geste qui
   * l'ouvre — six call-sites répétant `side` finissent par diverger.
   */
  static readonly foldPanel: FoldPanelDefaults = { side: 'auto' };

  private readonly service = inject(AdminCompaniesService);
  private readonly ref = inject(FoldPanelRef);
  private readonly notify = inject(NotifyService);
  /**
   * L'intention d'ajouter : une clé tirée au premier clic, renvoyée jusqu'au
   * succès — un double clic n'ajoute pas deux contacts.
   */
  private readonly intents = new GestureIntents();

  readonly data = input.required<AdminContactPanelData>();

  protected readonly draft = signal<CompanyContactDraft>(EMPTY_COMPANY_CONTACT_DRAFT);
  protected readonly submitting = signal(false);
  /** La fiche a changé depuis son ouverture : le seul geste utile est de la relire. */
  protected readonly stale = signal(false);

  protected readonly title = computed(() => {
    const target = this.data().target;
    if (target.kind === 'primary') {
      return 'Détenteur du compte';
    }
    return target.contactId === null ? 'Nouveau contact' : 'Modifier le contact';
  });

  /**
   * L'e-mail du détenteur est son adresse de connexion : il se lit ici, et se
   * change par le transfert de détention. Les autres champs restent éditables,
   * et la charge envoyée porte l'adresse inchangée.
   */
  protected readonly isHolder = computed(() => this.data().target.kind === 'primary');

  /** Le détenteur n'a pas de rôle à choisir : le sien est constaté. */
  protected readonly withRole = computed(() => this.data().target.kind === 'additional');

  /**
   * Seule l'adresse est exigée — c'est par elle qu'on joint quelqu'un, et le nom
   * est un confort qu'exiger bloquerait une saisie faite au téléphone. Un
   * contact du carnet doit en plus dire ce qu'il fait.
   */
  protected readonly canSubmit = computed(() =>
    this.withRole() ? isAdditionalContactValid(this.draft()) : isCompanyContactValid(this.draft()),
  );

  constructor() {
    // Préremplit à l'ouverture ; `data` est fixé et ne change plus.
    effect(() => {
      this.draft.set(this.data().initial);
    });
  }

  protected async submit(): Promise<void> {
    if (!this.canSubmit() || this.submitting()) {
      return;
    }
    this.submitting.set(true);
    try {
      await this.save();
      this.notify.success('Contact enregistré.');
      this.ref.close(true);
    } catch (error) {
      if (isStaleSheet(error)) {
        this.stale.set(true);
      } else {
        this.notify.error(error);
      }
    } finally {
      this.submitting.set(false);
    }
  }

  private async save(): Promise<void> {
    const { companyId, target, revision } = this.data();
    const payload = trim(this.draft());
    if (target.kind === 'primary') {
      await this.service.updatePrimaryContact(companyId, payload, revision);
      return;
    }
    // Un interlocuteur additionnel part avec son rôle choisi ; le vide est déjà
    // refusé par la validation du panneau, et ne part jamais.
    const role = payload.role;
    if (role === '') {
      return;
    }
    if (target.contactId === null) {
      await this.service.addContact(
        companyId,
        { ...payload, role },
        this.intents.keyFor(ADD_CONTACT_INTENT),
      );
      this.intents.done(ADD_CONTACT_INTENT);
      return;
    }
    await this.service.updateContact(companyId, target.contactId, { ...payload, role });
  }

  /** Ferme sans rien écrire, en demandant à la fiche le transfert de détention. */
  protected changeHolderEmail(): void {
    this.ref.close(CHANGE_HOLDER_EMAIL);
  }

  protected cancel(): void {
    this.ref.close();
  }

  /** Ferme le panneau : la fiche se relit à la fermeture, et on le rouvre sur elle. */
  protected reread(): void {
    this.ref.close();
  }
}

/** Rogne avant l'envoi — l'e-mail surtout, qui sert de clé humaine. */
function trim(draft: CompanyContactDraft): CompanyContactDraft {
  return {
    firstName: draft.firstName.trim(),
    lastName: draft.lastName.trim(),
    fonction: draft.fonction.trim(),
    email: draft.email.trim(),
    phone: draft.phone.trim(),
    role: draft.role,
  };
}
