import { GestureIntents } from '../../../shared/gesture-intents';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  toRoleGrants,
  type RoleGrants,
  type StaffOverride,
  type StaffRoleView,
  type StaffUserPayload,
  type StaffUserView,
} from '@lfd/backoffice-contracts';
import {
  FoldButtonComponent,
  FoldInputComponent,
  FoldPanelHeaderComponent,
  FoldPanelRef,
  FoldSelectComponent,
} from 'fold-ng';

import { PermissionsStore } from '../../../auth/permissions.store';
import { NotifyService } from '../../../notify.service';
import { StaffRolesService } from '../../roles/staff-roles.service';
import { roleOptionsFrom, staffRoleLabelOf } from '../staff-roles';
import { OverridesGrid } from './overrides-grid/overrides-grid';
import { StaffUsersService } from '../staff-users.service';

/** Charge d'ouverture du panneau : le user à éditer, ou `null` pour en créer un. */
export interface StaffUserPanelData {
  readonly user: StaffUserView | null;
}

/** Contient un `@` entouré de caractères — garde-fou de forme (le backend tranche). */
const LOOKS_LIKE_EMAIL = /^[^\s@]+@[^\s@]+$/u;

/**
 * Panneau **Utilisateur staff** — crée ou édite une personne du back-office :
 * identité (prénom, nom, e-mail, téléphone, fonction) + **rôle**. Container
 * mince : il seede des signaux depuis `data`, valide de forme, puis enchaîne la
 * sauvegarde et ferme avec un résultat vrai (la page recharge la liste).
 *
 * Les **dérogations** au rôle s'éditent dans une grille dédiée
 * ({@link OverridesGrid}) : c'est le geste rare, il ne doit pas encombrer le
 * geste courant.
 */
@Component({
  selector: 'app-staff-user-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FoldPanelHeaderComponent,
    FoldButtonComponent,
    FoldInputComponent,
    FoldSelectComponent,
    OverridesGrid,
    RouterLink,
  ],
  templateUrl: './staff-user-panel.html',
  styleUrl: './staff-user-panel.scss',
})
export class StaffUserPanel {
  private readonly staff = inject(StaffUsersService);
  /** Une clé par geste voulu : un double clic n'envoie pas deux e-mails (revue de S2, cas 4). */
  private readonly intents = new GestureIntents();
  private readonly notify = inject(NotifyService);
  private readonly ref = inject(FoldPanelRef<boolean>);
  private readonly permissions = inject(PermissionsStore);
  private readonly roles = inject(StaffRolesService);

  readonly data = input<StaffUserPanelData | undefined>(undefined);

  /** Les définitions de rôle, lues en base — la seule liste qu'une fiche accepte. */
  private readonly definitions = signal<readonly StaffRoleView[]>([]);

  /**
   * La fiche de secours (`BOOTSTRAP_ADMIN_EMAIL`) a tous les droits quels que
   * soient son rôle et ses écarts : le sélecteur est figé et la grille absente,
   * et le serveur refuse de toute façon de les changer.
   */
  protected readonly isRescue = computed(() => this.data()?.user?.isRescue ?? false);

  protected readonly roleHint = computed(() =>
    this.isRescue()
      ? "Cette fiche a tous les droits, quel que soit son rôle — c'est l'adresse de secours " +
        '(BOOTSTRAP_ADMIN_EMAIL).'
      : 'Ce que cette personne peut faire dans le back-office.',
  );

  protected readonly roleOptions = computed(() => {
    const user = this.data()?.user ?? null;
    const current = user === null ? null : { value: user.role, label: staffRoleLabelOf(user) };
    return this.isRescue() && current !== null
      ? [current]
      : roleOptionsFrom(this.definitions(), current);
  });

  /**
   * Les droits du rôle choisi, lus dans sa définition. Vides tant que la liste
   * n'est pas arrivée : la grille montre alors les seuls écarts, plutôt que des
   * droits du contrat que la base a peut-être changés.
   */
  protected readonly roleGrants = computed<RoleGrants>(() => {
    const definition = this.definitions().find((entry) => entry.key === this.role());
    return definition === undefined ? {} : toRoleGrants(definition.grants);
  });

  protected readonly firstName = signal('');
  protected readonly lastName = signal('');
  protected readonly email = signal('');
  protected readonly phone = signal('');
  protected readonly jobTitle = signal('');
  /**
   * Vide tant qu'on n'a pas choisi : un défaut (« commercial » jusqu'au
   * 2026-10-30) s'affichait mal — les options arrivent APRÈS la valeur, le
   * navigateur montrait la première de la liste (« Administrateur ») pendant
   * que la fiche partait en « commercial », et choisir l'option déjà affichée
   * ne déclenchait aucun changement. Hugo l'a vu en créant un administrateur.
   */
  protected readonly role = signal('');
  protected readonly saving = signal(false);

  /** Les écarts au rôle — édités par la grille, enregistrés avec le reste. */
  protected readonly overrides = signal<readonly StaffOverride[]>([]);

  protected readonly isCreate = computed(() => (this.data()?.user ?? null) === null);
  protected readonly heading = computed(() =>
    this.isCreate() ? 'Nouvel utilisateur staff' : "Modifier l'utilisateur staff",
  );
  /**
   * **Ce que changer l'adresse fait vraiment**, et ça dépend d'une seule chose :
   * cette personne a-t-elle déjà une identité chez le fournisseur ?
   *
   * Sur une fiche liée, l'adresse n'est pas un champ de contact — c'est son
   * **identifiant de connexion**. L'enregistrer la propage chez Auth0, qui la
   * repasse non vérifiée et lui envoie son mail de vérification. Le libellé ne
   * disait que « c'est à cette adresse que part l'invitation » : vrai à la
   * création, muet là où l'effet compte, et la personne prenait ce mail
   * inattendu pour du hameçonnage.
   *
   * `pending` est exactement « aucune identité » : `auth0Id` et un statut autre
   * que `pending` s'écrivent ensemble, à l'invitation comme au rapprochement de
   * première connexion (vérifié le 2026-09-09 — `markInvited` et
   * `PrismaStaffAccessResolver`, les deux seuls écrivains du champ).
   */
  protected readonly emailHint = computed(() =>
    this.isCreate() || (this.data()?.user?.status ?? 'pending') === 'pending'
      ? "C'est à cette adresse que part l'invitation."
      : "C'est son identifiant de connexion : la changer la met à jour chez le fournisseur d'identité, " +
        'qui lui enverra un mail de vérification à confirmer.',
  );

  /**
   * L'identifiant de fiche à passer au journal, ou `null` quand le lien ne
   * doit pas s'offrir : à la création, il n'y a encore rien à lire ; sans
   * `activity:read`, le journal rendrait `403` — une dérogation `staff_access`
   * n'ouvre pas le journal. Le serveur résout l'id de fiche en tous les
   * identifiants de la personne.
   */
  protected readonly activityActorId = computed(() => {
    const user = this.data()?.user ?? null;
    return user !== null && this.permissions.can('activity:read') ? user.id : null;
  });

  protected readonly canSubmit = computed(
    () =>
      this.firstName().trim() !== '' &&
      this.lastName().trim() !== '' &&
      LOOKS_LIKE_EMAIL.test(this.email().trim()) &&
      this.role() !== '',
  );

  constructor() {
    void this.loadDefinitions();
    // Préremplit à l'ouverture. `data` est fixé et ne change plus.
    effect(() => {
      const user = this.data()?.user ?? null;
      if (user === null) {
        return;
      }
      this.firstName.set(user.firstName);
      this.lastName.set(user.lastName);
      this.email.set(user.email);
      this.phone.set(user.phone);
      this.jobTitle.set(user.jobTitle);
      this.role.set(user.role);
      this.overrides.set(user.overrides);
    });
  }

  /**
   * Le `<select>` natif ne rend qu'une chaîne : on ne garde que ce que la liste
   * propose. Le serveur revalide de toute façon contre les définitions actives.
   */
  protected setRole(value: string): void {
    if (this.roleOptions().some((option) => option.value === value)) {
      this.role.set(value);
    }
  }

  private async loadDefinitions(): Promise<void> {
    try {
      this.definitions.set(await this.roles.list());
    } catch (error) {
      this.notify.error(error);
    }
  }

  protected async submit(): Promise<void> {
    const user = this.data()?.user ?? null;
    if (!this.canSubmit() || this.saving()) {
      return;
    }
    this.saving.set(true);
    const payload: StaffUserPayload = {
      firstName: this.firstName().trim(),
      lastName: this.lastName().trim(),
      email: this.email().trim(),
      phone: this.phone().trim(),
      jobTitle: this.jobTitle().trim(),
      role: this.role(),
      overrides: [...this.overrides()],
    };
    try {
      if (user === null) {
        // Une clé par ouverture du panneau : un double clic sur « Ajouter » ne
        // crée qu'une fiche et n'envoie qu'une invitation.
        await this.staff.create(payload, this.intents.keyFor('create'));
        this.notify.success('Utilisateur ajouté.');
      } else {
        await this.staff.update(user.id, payload);
        this.notify.success('Utilisateur mis à jour.');
      }
      this.ref.close(true);
    } catch (error) {
      this.notify.error(error);
    } finally {
      this.saving.set(false);
    }
  }

  /** Le panneau ne suit pas la navigation : il se ferme sur le lien qui part. */
  protected leave(): void {
    this.ref.close();
  }

  protected cancel(): void {
    this.ref.close();
  }
}
