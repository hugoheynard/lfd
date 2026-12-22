import { Injectable } from "@nestjs/common";
import type { EmailAddress } from "../domain/value-objects/email-address.js";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { Clock } from "../../../platform/time/clock.js";
import {
  AccountEmailAmbiguousError,
  CompanyAlreadyHasOwnerError,
  GuestBecameAccountMeanwhileError,
} from "../domain/errors/account-errors.js";
import {
  CompanyMemberReader,
  CompanyMemberRepository,
  type CompanyMemberRecord,
  type KnownAccount,
  type MemberToCreate,
} from "../domain/ports/company-member.repository.js";
import type { AssignableRole, CompanyRole } from "../domain/value-objects/company-role.js";

/** Ce qu'une personne connue rapporte — de quoi décider, pas de quoi afficher. */
const KNOWN_ACCOUNT_SELECT = {
  id: true,
  auth0Sub: true,
  firstName: true,
  status: true,
  emailVerified: true,
} as const;

/**
 * Ligne Prisma → personne connue.
 *
 * `auth0Sub` est **nullable depuis le 2026-09-17** : un invité — quelqu'un qui a
 * commandé sans compte — n'a aucune identité de connexion. Le nul traverse tel
 * quel jusqu'au port, qui en fait le cas nommé ; le remplacer par une chaîne
 * vide ici ferait demander un lien de mot de passe pour le sujet `""`.
 */
function toKnownAccount(user: {
  id: string;
  auth0Sub: string | null;
  firstName: string;
  status: KnownAccount["status"];
  emailVerified: boolean;
}): KnownAccount {
  return {
    userId: user.id,
    subject: user.auth0Sub,
    firstName: user.firstName,
    status: user.status,
    emailVerified: user.emailVerified,
  };
}

/** Forme de comparaison d'une adresse : la casse et les blancs ne font pas une autre boîte. */
function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Ce qu'une lecture de rattachement rapporte — la personne, avec son rôle. */
const MEMBER_SELECT = {
  role: true,
  createdAt: true,
  user: {
    select: { id: true, email: true, firstName: true, lastName: true, phone: true, status: true },
  },
} as const;

/** Adaptateur Prisma de la **lecture** des accès. */
@Injectable()
export class PrismaCompanyMemberReader extends CompanyMemberReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listOf(companyId: string): Promise<readonly CompanyMemberRecord[]> {
    const rows = await this.prisma.membership.findMany({
      where: { companyId },
      select: MEMBER_SELECT,
      // Le gestionnaire d'abord — c'est celui qu'on cherche des yeux —, puis par
      // ancienneté : l'ordre d'arrivée est la seule chronologie qu'on ait.
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(toMemberRecord);
  }
}

/** Adaptateur Prisma de l'**écriture** des accès. */
@Injectable()
export class PrismaCompanyMemberRepository extends CompanyMemberRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async findAccountByEmail(address: EmailAddress): Promise<KnownAccount | null> {
    const email = address.value;
    // L'adresse ne se compare jamais telle quelle : `Jean@X.fr` et `jean@x.fr`
    // sont la même boîte, et deux identités pour une boîte, c'est deux mots de
    // passe pour une seule personne.
    //
    // Mais `mode: "insensitive"` n'est qu'un PRÉ-FILTRE : Prisma le traduit en
    // `ILIKE` sans échapper `_` ni `%` (constaté le 2026-09-14, Prisma 7.8), et
    // `jean_dupont@x.fr` y trouvait `jeanXdupont@x.fr` — la boîte de quelqu'un
    // d'autre. L'égalité se tranche donc ici, sur la forme normalisée.
    const candidates = await this.prisma.user.findMany({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { ...KNOWN_ACCOUNT_SELECT, email: true },
    });
    const target = normalizeEmail(email);
    const matching = candidates.filter((user) => normalizeEmail(user.email) === target);
    // 🔴 **Un compte CONNECTABLE gagne, toujours** (D6, Hugo, 2026-09-17), et
    // un invité n'est pas un compte : il n'a aucune identité de connexion,
    // aucun droit, rien à quoi se rattacher. Or les deux appelants d'ici
    // cherchent précisément un compte au sens de l'ACCÈS — ouvrir un accès
    // (`grant-account-access`) et aligner un rôle (`company-contact-book`).
    // Aligner le rôle d'un invité n'a aucun sens : il n'a pas de droits.
    //
    // Sans ce tri, n'importe qui bloquait un vrai client en tapant son adresse
    // au panier public : la ligne invitée créée là rendait l'adresse ambiguë,
    // et les deux gestes commerciaux devenaient impossibles sur cette personne.
    const connectable = matching.filter((user) => user.auth0Sub !== null);
    const chosen = connectable.length > 0 ? connectable : matching;
    // Aucune unicité en base : l'inscription libre crée un compte par sujet
    // d'identité, pas par adresse. Plusieurs comptes pour une boîte, c'est ne
    // pas savoir lequel est le bon — et `findFirst` sans ordre le tranchait par
    // l'ordre physique des lignes. On refuse plutôt que de choisir.
    //
    // ⚠️ L'ambiguïté entre deux COMPTES reste refusée, exactement comme avant :
    // le tri ci-dessus ne fait pas passer un cas douteux, il écarte ce qui n'a
    // jamais été un candidat.
    if (chosen.length > 1) {
      throw new AccountEmailAmbiguousError(target);
    }
    const [user] = chosen;
    return user === undefined ? null : toKnownAccount(user);
  }

  async createInvited(input: MemberToCreate): Promise<string> {
    const user = await this.prisma.user.create({
      data: {
        auth0Sub: input.subject,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        // `invited` : l'identité existe, le mot de passe pas encore. C'est ce qui
        // distingue « n'a pas encore posé son mot de passe » de « ne s'est pas
        // connecté depuis longtemps ».
        status: "invited",
        invitedBy: input.invitedBy,
      },
      select: { id: true },
    });
    return user.id;
  }

  async rebindSubject(userId: string, subject: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { auth0Sub: subject } });
  }

  async bindGuestSubject(userId: string, subject: string): Promise<void> {
    // Une fiche sans `sub` n'a jamais de `became_account_at` : aucun chemin ne
    // retire un `sub` (vérifié le 2026-10-11). La condition sur le `sub` suffit
    // donc à ne jamais le réécrire.
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, auth0Sub: null },
      data: { auth0Sub: subject, becameAccountAt: this.clock.now() },
    });
    if (count !== 1) {
      throw new GuestBecameAccountMeanwhileError(userId);
    }
  }

  async findOwner(companyId: string): Promise<KnownAccount | null> {
    const owner = await this.prisma.membership.findFirst({
      where: { companyId, role: "owner" },
      // Le plus ancien fait foi : c'est celui qui a ouvert l'espace.
      orderBy: { createdAt: "asc" },
      select: { user: { select: KNOWN_ACCOUNT_SELECT } },
    });
    return owner === null ? null : toKnownAccount(owner.user);
  }

  async alignRole(userId: string, companyId: string, role: AssignableRole): Promise<void> {
    // `updateMany` : sans rattachement, il n'y a rien à aligner, et c'est un cas
    // normal (un interlocuteur sans accès). Un `update` lèverait pour un
    // non-événement.
    await this.rewriteRole(userId, companyId, role);
  }

  /**
   * Rattache, ou réécrit le rôle — **jamais celui du détenteur**.
   *
   * L'ancien `upsert` réécrivait le rôle sans condition : ré-inviter l'adresse
   * du détenteur avec un autre rôle le rétrogradait (corrigé le 2026-09-14).
   *
   * Pourquoi lire d'abord plutôt qu'écrire et rattraper le doublon : renvoyer
   * son lien au détenteur est le geste COURANT, et le faire passer par un
   * `P2002` avorterait toute transaction englobante. La lecture ne porte pas la
   * règle — c'est le `role <> owner` de {@link rewriteRole}, dans la même
   * instruction SQL que l'écriture, qui la tient sous concurrence.
   *
   * **Rattacher, c'est inviter** (2026-10-10, §8.1 bis, point 4) : la date
   * d'invitation du rattachement est posée, ou REPOSÉE s'il existait — y
   * compris celui du détenteur, dont le rôle, lui, ne bouge pas. Sans quoi
   * renvoyer son lien à quelqu'un dont l'invitation a expiré lui enverrait de
   * quoi se faire refuser à l'entrée.
   */
  async attach(userId: string, companyId: string, role: CompanyRole): Promise<void> {
    try {
      const existing = await this.prisma.membership.findUnique({
        where: { userId_companyId: { userId, companyId } },
        select: { id: true },
      });
      if (existing === null) {
        await this.createOrRewrite(userId, companyId, role);
      } else {
        await this.rewriteRole(userId, companyId, role);
        await this.renewInvitation(userId, companyId);
      }
    } catch (error) {
      throw translateRivalOwner(error, companyId);
    }
  }

  /**
   * Crée le rattachement ; s'il est apparu entre la lecture et l'écriture (un
   * double clic), on retombe sur la réécriture conditionnelle. Toute autre
   * violation — le second détenteur, notamment — repart telle quelle.
   */
  private async createOrRewrite(
    userId: string,
    companyId: string,
    role: CompanyRole,
  ): Promise<void> {
    try {
      await this.prisma.membership.create({
        data: { userId, companyId, role, invitedAt: this.clock.now() },
      });
    } catch (error) {
      const raced = await this.prisma.membership.findUnique({
        where: { userId_companyId: { userId, companyId } },
        select: { id: true },
      });
      if (raced === null) {
        throw error;
      }
      await this.rewriteRole(userId, companyId, role);
      await this.renewInvitation(userId, companyId);
    }
  }

  /**
   * Repose la date d'invitation, sans condition de rôle : le détenteur se
   * réinvite comme les autres. Un rattachement déjà accepté ouvre de toute
   * façon ; la date n'y change rien.
   */
  private async renewInvitation(userId: string, companyId: string): Promise<void> {
    await this.prisma.membership.updateMany({
      where: { userId, companyId },
      data: { invitedAt: this.clock.now() },
    });
  }

  /**
   * Le seul endroit qui réécrit un rôle. `role <> owner` est dans le `WHERE` de
   * l'`UPDATE` que Prisma émet (une instruction, vérifié le 2026-09-14) : une
   * ligne devenue détentrice entre-temps est relue par Postgres et laissée
   * intacte. La colonne est `NOT NULL`, le `<>` n'a pas de trou.
   */
  private async rewriteRole(userId: string, companyId: string, role: CompanyRole): Promise<void> {
    await this.prisma.membership.updateMany({
      where: { userId, companyId, role: { not: "owner" } },
      data: { role },
    });
  }

  async findMember(userId: string, companyId: string): Promise<CompanyMemberRecord | null> {
    const membership = await this.prisma.membership.findUnique({
      where: { userId_companyId: { userId, companyId } },
      select: MEMBER_SELECT,
    });
    return membership === null ? null : toMemberRecord(membership);
  }
}

/** Ligne Prisma → enregistrement de domaine (aplatit la personne). */
function toMemberRecord(row: {
  role: CompanyRole;
  createdAt: Date;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    phone: string;
    status: "invited" | "active" | "disabled";
  };
}): CompanyMemberRecord {
  return {
    userId: row.user.id,
    email: row.user.email,
    firstName: row.user.firstName,
    lastName: row.user.lastName,
    phone: row.user.phone,
    role: row.role,
    status: row.user.status,
    joinedAt: row.createdAt,
  };
}

/**
 * Traduit la violation de l'index `memberships_one_owner` en refus **métier**.
 *
 * Le refus normal vient d'`ensureNoRivalOwner`, en amont, sur une lecture. Ce
 * chemin-ci n'existe que pour la **course** que cette lecture ne peut pas
 * fermer : deux commerciaux ouvrant l'accès détenteur à la même société dans la
 * même seconde lisent tous les deux « personne ».
 *
 * Ce qu'on gagne n'est PAS le statut — un `P2002` non traduit sort déjà en 409
 * par `mapPersistenceError`. C'est le **message** : « ressource dupliquée » ne
 * dit ni ce qui s'est passé, ni quoi faire, à quelqu'un qui n'a pas le code sous
 * les yeux. Celui de `CompanyAlreadyHasOwnerError` nomme le cas réel et le geste
 * de sortie, et les deux chemins deviennent indiscernables devant l'écran.
 *
 * Toute autre erreur repart telle quelle — on ne déguise pas une panne en
 * conflit. Un `P2002` sur `(user_id, company_id)`, notamment, n'est pas celui-ci
 * et ne doit pas emprunter ce message.
 */
function translateRivalOwner(error: unknown, companyId: string): unknown {
  if (readField(error, "code") !== "P2002") {
    return error;
  }
  const target = readField(readField(error, "meta"), "target");
  return mentionsOwnerIndex(target) ? new CompanyAlreadyHasOwnerError(companyId) : error;
}

/**
 * L'index violé est-il celui du détenteur ? Prisma nomme sa cible tantôt par une
 * chaîne (index posé en SQL brut, notre cas), tantôt par une liste de champs.
 */
function mentionsOwnerIndex(target: unknown): boolean {
  if (typeof target === "string") {
    return target.includes("one_owner");
  }
  return Array.isArray(target) && target.some((field) => String(field).includes("one_owner"));
}

/** Une propriété d'un objet d'erreur — sans assertion, et sans supposer sa forme. */
function readField(source: unknown, key: string): unknown {
  return typeof source === "object" && source !== null ? Reflect.get(source, key) : undefined;
}
