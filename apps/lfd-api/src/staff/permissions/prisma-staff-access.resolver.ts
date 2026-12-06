import type { StaffOverride, StaffStatus } from "@lfd/backoffice-contracts";
import { Injectable, Logger } from "@nestjs/common";

import { StampedCaches } from "../../platform/cache/stamped-caches.js";
import type { StampedCache } from "../../platform/cache/stamped-cache.js";
import { AppConfig } from "../../platform/config/app-config.js";
import {
  currentRequestContext,
  runWithRequestContext,
} from "../../platform/context/request-context.store.js";
import { newTraceId } from "../../platform/context/trace-context.js";
import { PrismaService } from "../../platform/database/prisma.service.js";
import { JournalFactNotCataloguedError } from "../../platform/journal/journal-fact-check.js";
import { Journal } from "../../platform/journal/journal.js";
import { Clock } from "../../platform/time/clock.js";
import { isOutsideDatabaseConnection } from "../../platform/auth/auth0-claims.js";
import { StaffAccessResolver } from "../../platform/auth/staff-access.resolver.js";
import type { StaffAccess, StaffPrincipal } from "../../platform/auth/staff-principal.js";
import { staffStatusFact } from "../directory/domain/staff-facts.js";
import { linkedSubject } from "../directory/infrastructure/staff-subject-aliases.js";
import { HELD_ROLE_SELECT, isRescueFiche, resolveHeldRole } from "./infrastructure/held-role.js";
import {
  isInvitationAlive,
  oldestLiveInvitation,
} from "../../platform/shared/invitation/invitation-expiry.js";
import { StaffEntryRefusal } from "./staff-entry-refusal.js";

/** Combien de fiches gardées au plus : le staff se compte en dizaines. */
const KEPT_FICHES = 500;

const STAFF_SELECT = {
  id: true,
  // Le nom : la première entrée s'écrit au journal, et une personne s'y cite
  // par son nom figé (D6 du plan des phrases).
  firstName: true,
  lastName: true,
  // L'adresse de la FICHE reconnaît la racine (§3.4) — jamais celle du jeton.
  email: true,
  ...HELD_ROLE_SELECT,
  status: true,
  auth0Id: true,
  // L'échéance de l'invitation : une fiche `invited` n'entre que si elle vit.
  invitedAt: true,
  overrides: { select: { resource: true, action: true, effect: true } },
} as const;

/**
 * L'adaptateur de {@link StaffAccessResolver} — il vit dans l'annuaire, parce
 * que c'est l'annuaire qu'il lit.
 *
 * Relie l'identité **externe** prouvée par Auth0 (le `sub`) à une fiche de
 * l'annuaire staff, et en tire l'**effectif** de permissions.
 *
 * Trois décisions se rejoignent ici :
 *
 * - **Le jeton porte l'identité, jamais les droits.** Un jeton vit une heure ;
 *   un accès retiré doit prendre effet tout de suite. La fiche lue par `sub`
 *   (rôle et dérogations compris) est gardée sous l'estampille du sujet
 *   `staff`, poussée par la base : elle n'est relue que quand une fiche, un
 *   rôle, une dérogation ou un `sub` change (plan
 *   `documentation/caching-usage/plan-l-ecoute-et-les-droits-du-staff.md`,
 *   § 3.2). Ce qui se garde est la LECTURE, jamais la décision : le statut,
 *   l'invitation vivante (à l'horloge) et le secours se rejouent à chaque
 *   requête sur la fiche gardée. Un `sub` introuvable ne se garde pas, et la
 *   recherche par e-mail (premier contact) non plus.
 * - **L'entrée se constate.** Au premier appel authentifié, on rapproche par
 *   e-mail et on **lie `auth0Id`** ; ensuite c'est le `sub` qui relie, et il ne
 *   bouge plus même si l'adresse change. Une fiche `pending`/`invited` devient
 *   `active` à cette occasion : présenter un jeton prouve qu'on est entré.
 * - **Le rapprochement par e-mail ne vole jamais une fiche** (2026-09-17). Il
 *   ne vaut que pour une fiche **jamais liée**, et que si le jeton atteste
 *   une adresse **vérifiée**. Avant, il réécrivait `auth0Id` sans condition :
 *   quiconque ouvrait un compte Auth0 sous l'adresse d'un membre — inscription
 *   sans confirmation — prenait ses droits et le mettait dehors.
 * - **Pas de connexion sociale** (Hugo, 2026-09-17). Un `sub` Google ou
 *   Facebook n'entre pas au back-office, même lié : le staff se connecte par
 *   e-mail et mot de passe, ceux que l'invitation a ouverts. Google est coupé
 *   sur l'application admin du tenant le même jour ; ceci tient si ce réglage
 *   se perd. ⚠️ Ce n'est PAS le mur client/staff : un `auth0|` client passe
 *   cette règle, et c'est l'audience du jeton qui le tient.
 *
 * - **Une invitation expirée n'ouvre plus rien** (2026-10-10,
 *   `architecture-compte-client-cycle-de-vie.md` §8.1 bis, point 8). Une fiche
 *   `invited` dont le lien est mort entrait encore par « mot de passe oublié »
 *   sur la connexion de base, ou par le rapprochement d'adresse vérifiée.
 *   Elle ne passe `active` que si son invitation vit ; sinon, refus nommé
 *   ({@link StaffEntryRefusal}). La condition est aussi dans le `WHERE` de
 *   l'écriture.
 *
 * La sortie d'une fiche liée à un `sub` mort ou refusé est la **réinvitation**
 * (`OpenStaffAccess`), qui rouvre une identité par l'adresse et relie la fiche.
 * - **Fail-closed.** Un `sub` inconnu de l'annuaire n'obtient **rien**. Porter un
 *   jeton valide prouve qu'on est authentifié, pas qu'on est de l'équipe — et
 *   c'est exactement l'inverse de ce que faisait la surface admin jusqu'ici.
 *
 * Le contraste avec `CustomerPrincipalResolver` est délibéré : côté client, un `sub`
 * inconnu est provisionné (zéro friction) ; côté staff, il est refusé. On ne
 * rejoint pas l'équipe en se connectant.
 */
@Injectable()
export class PrismaStaffAccessResolver extends StaffAccessResolver {
  private readonly logger = new Logger(PrismaStaffAccessResolver.name);
  private readonly fiches: StampedCache<string, StaffRow | null>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly journal: Journal,
    private readonly config: AppConfig,
    private readonly refusal: StaffEntryRefusal,
    caches: StampedCaches,
  ) {
    super();
    this.fiches = caches.create({
      subject: "staff",
      audience: "staff",
      capacity: KEPT_FICHES,
      load: (sub: string) => readStaffBySub(this.prisma, sub),
      keep: (row) => row !== null,
    });
  }

  /** @throws {StaffInvitationExpiredError} une fiche `invited` dont l'invitation a expiré. */
  async resolve(principal: StaffPrincipal): Promise<StaffAccess | null> {
    if (isOutsideDatabaseConnection(principal.subject)) {
      return null;
    }
    const row = await this.findStaff(principal);
    if (row === null || row.status === "suspended") {
      return null;
    }
    if (row.status === "invited" && !this.invitationLives(row)) {
      return this.refusal.refuse(row);
    }
    if (!(await this.recordEntry(row, principal.subject))) {
      return null;
    }

    const overrides: StaffOverride[] = row.overrides.map((entry) => ({ ...entry }));
    // 🔴 Le secours s'ancre sur la FICHE trouvée par `findStaff`, jamais sur le
    // claim `email` du jeton, qui se fabrique (`plan-roles-lus-en-base.md` §3.4).
    const isRescue = isRescueFiche(row.email, this.config.bootstrapAdminEmail());
    const role = resolveHeldRole(row, overrides, isRescue, (key, error) =>
      this.reportUnreadableRole(key, error),
    );
    return {
      staffUserId: row.id,
      role: role.key,
      roleLabel: role.label,
      permissions: [...role.permissions],
    };
  }

  /** Oublie les fiches gardées (tests, gestes du staff) ; l'estampille suffit en production. */
  forgetAll(): void {
    void this.fiches.forget();
  }

  /**
   * Par `sub` d'abord (le lien durable), par e-mail ensuite (le premier
   * contact) — et ce second chemin ne rend qu'une fiche **sans lien**, à qui
   * prouve son adresse.
   */
  private async findStaff(principal: StaffPrincipal): Promise<StaffRow | null> {
    const bySub = await this.fiches.get(principal.subject);
    if (bySub !== null || principal.email === undefined || principal.emailVerified !== true) {
      return bySub;
    }
    // Trimée autant que minusculée : une clé e-mail se normalise en entier, et
    // un espace parasite dans un claim rendrait la personne introuvable.
    const byEmail = await this.prisma.staffUser.findUnique({
      where: { email: principal.email.trim().toLowerCase() },
      select: STAFF_SELECT,
    });
    // Une fiche déjà liée appartient à son `sub`. Un autre `sub` sous la même
    // adresse est un autre compte Auth0 — pas la même personne, jusqu'à preuve
    // du contraire, et cette preuve se fait par une nouvelle invitation.
    // `recordEntry` le revérifie en base : ce test-ci ne tient pas une course.
    return byEmail?.auth0Id === null ? byEmail : null;
  }

  /**
   * Écrit ce que **cette connexion** vient de prouver : la fiche est liée à son
   * identité, et la personne est entrée. N'écrit que si quelque chose change —
   * une écriture par requête serait un coût permanent pour un fait qui ne bouge
   * qu'une fois.
   *
   * La liaison est **conditionnée en base** à une fiche encore sans lien : deux
   * premières connexions simultanées ne se la disputent pas, la seconde est
   * refusée. Rend `false` quand elle a perdu.
   *
   * Une fiche qui passe ici de `pending`/`invited` à `active` laisse ensuite
   * `staff_user.activated` au journal, par l'un ou l'autre chemin — voir
   * {@link recordActivation}.
   */
  private async recordEntry(row: EnteringStaff, subject: string): Promise<boolean> {
    if (row.auth0Id === null) {
      const won = await this.link(row, subject);
      if (won) {
        await this.recordActivation(row);
      }
      return won;
    }
    if (row.status !== "active") {
      const { count } = await this.prisma.staffUser.updateMany({
        where: { id: row.id, status: row.status, ...this.liveInvitationOf(row) },
        data: { status: "active" },
      });
      if (count !== 1) {
        // Expirée (ou réécrite) entre la lecture et l'écriture : la fiche n'entre pas.
        return false;
      }
      await this.recordActivation(row);
    }
    return true;
  }

  /** L'invitation de cette fiche vit-elle ? Une date absente n'a jamais rien ouvert. */
  private invitationLives(row: EnteringStaff): boolean {
    return row.invitedAt !== null && isInvitationAlive(row.invitedAt, this.clock.now());
  }

  /**
   * La règle de l'échéance, en condition d'écriture — pour une fiche `invited`
   * seulement : `pending` n'a jamais reçu de lien, et le plan ne la vise pas.
   */
  private liveInvitationOf(row: EnteringStaff): { invitedAt?: { gte: Date } } {
    return row.status === "invited"
      ? { invitedAt: { gte: oldestLiveInvitation(this.clock.now()) } }
      : {};
  }

  /**
   * Relie la fiche à ce `sub` et l'inscrit dans la table des `sub`, dans la
   * même transaction (`architecture-journalisation.md` §12, D5.1).
   *
   * L'inscription n'a lieu que si la liaison a GAGNÉ : un `sub` qui a perdu la
   * course n'est pas celui de cette fiche, et l'inscrire lui attribuerait des
   * actes qu'elle n'a pas faits.
   */
  private async link(row: EnteringStaff, subject: string): Promise<boolean> {
    const staffUserId = row.id;
    return this.prisma.$transaction(async (tx) => {
      const linked = await tx.staffUser.updateMany({
        where: { id: staffUserId, auth0Id: null, ...this.liveInvitationOf(row) },
        data: { auth0Id: subject, status: "active" },
      });
      if (linked.count !== 1) {
        return false;
      }
      await tx.staffSubjectAlias.createMany(linkedSubject(subject, staffUserId));
      return true;
    });
  }

  /**
   * La **première activation** au journal (D7 du plan des phrases), la fiche
   * pour auteur — seulement si elle était `pending` ou `invited`.
   *
   * 🔴 **Best-effort, APRÈS l'écriture, et c'est l'inverse des gestes**
   * (décision du 2026-09-19). Un geste du staff est opposable : sa trace est
   * dans sa transaction, et une trace qui tombe l'annule. Ici il n'y a pas de
   * geste — c'est le système qui constate qu'une personne est entrée — et
   * l'accès prime : une panne du journal qui refuserait la connexion serait
   * pire que le fait perdu, et se répéterait à chaque requête tant que la
   * fiche resterait `invited`. L'échec part donc en erreur au log, et la
   * personne entre.
   *
   * Seule exception : l'écart au catalogue en mode strict (tests) remonte,
   * comme sur le chemin best-effort de la croissance — sinon aucun test ne
   * verrait une charge mal décrite.
   */
  private async recordActivation(row: EnteringStaff): Promise<void> {
    const activated = staffStatusFact(row.id, row, row.status, "active");
    if (activated === null) {
      return;
    }
    try {
      await this.asTheFiche(row.id, () => this.journal.append(activated));
    } catch (error) {
      if (error instanceof JournalFactNotCataloguedError) {
        throw error;
      }
      this.reportLostActivation(row.id, error);
    }
  }

  /** Une définition illisible : le log, avec la clé ; ses porteurs gardent leurs écarts (§2). */
  protected reportUnreadableRole(roleKey: string, error: unknown): void {
    this.logger.error(
      `Droits illisibles pour le rôle « ${roleKey} » : ses porteurs n'ont plus que leurs ` +
        `écarts individuels. Corriger la définition dans Admin › Rôles.`,
      error,
    );
  }

  /** Où part une première activation perdue : le log applicatif, en erreur. */
  protected reportLostActivation(staffUserId: string, error: unknown): void {
    this.logger.error(`Première activation non journalisée (fiche ${staffUserId}).`, error);
  }

  /**
   * Fait de la fiche l'**auteur** de ce qui s'écrit dans `work` : c'est elle
   * qui entre, et personne d'autre n'a agi. Le guard ne l'attache au contexte
   * qu'APRÈS la décision d'accès ; on ne l'y attache pas plus tôt — la
   * requête garde son acteur, seul ce fait-là voit la fiche. Même instant et
   * même trace que la requête.
   */
  private asTheFiche<T>(staffUserId: string, work: () => Promise<T>): Promise<T> {
    const context = currentRequestContext();
    return runWithRequestContext(
      {
        now: context?.now ?? this.clock.now(),
        traceId: context?.traceId ?? newTraceId(),
        actor: { type: "staff", id: staffUserId },
      },
      work,
    );
  }
}

/** Ce que l'entrée d'une fiche lit d'elle. */
interface EnteringStaff {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly status: StaffStatus;
  readonly auth0Id: string | null;
  readonly invitedAt: Date | null;
}

/**
 * La fiche liée à ce `sub`, rôle et dérogations compris — gelée : gardée et
 * partagée entre requêtes, la décision ne doit pas pouvoir la modifier.
 */
async function readStaffBySub(prisma: PrismaService, sub: string) {
  const row = await prisma.staffUser.findUnique({
    where: { auth0Id: sub },
    select: STAFF_SELECT,
  });
  return row === null ? null : deepFrozen(row);
}

/** La fiche telle que la résolution la lit. */
type StaffRow = NonNullable<Awaited<ReturnType<typeof readStaffBySub>>>;

/** Gèle `value` et tout ce qu'elle contient. */
function deepFrozen<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const inner of Object.values(value)) {
      deepFrozen(inner);
    }
    Object.freeze(value);
  }
  return value;
}
