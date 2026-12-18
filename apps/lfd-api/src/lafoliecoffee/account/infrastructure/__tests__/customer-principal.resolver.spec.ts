import { RecordingPublisher } from "../../../../platform/events/__tests__/recording-publisher.js";
import { Test } from "@nestjs/testing";
import { UserRegisteredEvent } from "../../domain/events/user-registered.event.js";
import { CustomerPrincipalResolver } from "../customer-principal.resolver.js";
import { UnknownSubjectAdmission } from "../unknown-subject-admission.js";
import { GuestAccountClaim } from "../guest-account-claim.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DirectUnitOfWork } from "../../../../platform/database/__tests__/direct-unit-of-work.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  CustomerRole,
  UserStatus,
  type User,
} from "../../../../platform/database/client/client.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import type { VerifiedToken } from "../../../../platform/auth/principal.js";
import { BackgroundWork } from "../../../../platform/events/background-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { FixedClock } from "../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { MembershipAcceptance } from "../membership-acceptance.js";

/** L'instant de la requête — une horloge figée : l'échéance se compare à elle seule. */
const NOW = new Date("2026-08-12T10:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;
/** Une invitation émise il y a `days` jours. */
const daysBefore = (days: number): Date => new Date(NOW.getTime() - days * DAY_MS);

/** La cloche doublée : retient ce qu'on lui fait sonner. */
class RecordingBell extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

/** Publisher doublé : capture les événements publiés (extension du port, sans cast). */
const token: VerifiedToken = {
  subject: "auth0|123",
  scopes: ["read:orders"],
};

/** Un rattachement tel que l'entrée le lit. */
interface MembershipRow {
  companyId: string;
  role: CustomerRole;
  invitedAt: Date;
  acceptedAt: Date | null;
}

/** Ce que le resolver lit : la personne et ses rattachements. */
type UserWithMemberships = User & { memberships: MembershipRow[] };

/** Une personne active, rattachée à une société. */
const activeUser: UserWithMemberships = {
  navPrefs: null,
  id: "user_1",
  auth0Sub: "auth0|123",
  email: "jean@client.fr",
  firstName: "Jean",
  lastName: "Client",
  phone: "01 02 03 04 05",
  status: UserStatus.active,
  emailVerified: false,
  invitedBy: null,
  becameAccountAt: new Date(0),
  firstLoginAt: null,
  counterRegisteredAt: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  // Entrée il y a longtemps : accepté, il ouvre quel que soit l'âge de l'invitation.
  memberships: [
    {
      companyId: "company_1",
      role: CustomerRole.orders,
      invitedAt: daysBefore(400),
      acceptedAt: daysBefore(399),
    },
  ],
};

/** Un rattachement accepté de longue date. */
const ACCEPTED = { invitedAt: daysBefore(400), acceptedAt: daysBefore(399) } as const;

/** Une invitation d'hier, pas encore acceptée — elle vit. */
const LIVE = { invitedAt: daysBefore(1), acceptedAt: null } as const;

/** Une invitation de trois semaines, jamais acceptée — elle a expiré. */
const EXPIRED = { invitedAt: daysBefore(21), acceptedAt: null } as const;

/** Une personne invitée, rattachée à une société par une invitation vivante. */
const invitedUser: UserWithMemberships = {
  ...activeUser,
  status: UserStatus.invited,
  memberships: [{ companyId: "company_1", role: CustomerRole.orders, ...LIVE }],
};

/** Un compte qui porte déjà l'adresse, tel que l'admission le lit. */
interface Holder {
  id: string;
  email: string;
  auth0Sub: string | null;
  status: UserStatus;
  firstName: string;
  lastName: string;
}

/** La réécriture conditionnelle du `sub` d'un invité. */
interface ClaimArgs {
  where: { id: string; status: UserStatus; auth0Sub: string | null };
  data: { auth0Sub: string; status: UserStatus };
}

/** Le passage `invited → active` d'une personne connue. */
interface ActivationArgs {
  where: { id: string; status: UserStatus };
  data: { status: UserStatus };
}

/** Le tampon de la première entrée, conditionné sur son absence. */
interface FirstLoginArgs {
  where: { id: string; firstLoginAt: null };
  data: { firstLoginAt: Date };
}

type UserUpdateManyArgs = ClaimArgs | ActivationArgs | FirstLoginArgs;

/** La réécriture du `sub` se reconnaît à ce qu'elle écrit un `sub`. */
function isClaim(args: UserUpdateManyArgs): args is ClaimArgs {
  return "auth0Sub" in args.data;
}

/** Le tampon se reconnaît à ce qu'il écrit `firstLoginAt`. */
function isFirstLogin(args: UserUpdateManyArgs): args is FirstLoginArgs {
  return "firstLoginAt" in args.data;
}

/** L'acceptation conditionnée des rattachements dont l'invitation vit. */
interface AcceptArgs {
  where: { userId: string; acceptedAt: null; invitedAt: { gte: Date } };
  data: { acceptedAt: Date };
}

/** Un compte actif ouvert par mot de passe, sous l'adresse donnée. */
function holder(email: string, overrides: Partial<Holder> = {}): Holder {
  return {
    id: "user_existing",
    email,
    auth0Sub: "auth0|existing",
    status: UserStatus.active,
    firstName: "Jean",
    lastName: "Client",
    ...overrides,
  };
}

/** Double Prisma : `findUnique` renvoie la séquence donnée (dernière valeur figée),
 *  `create` capture ses `data` et peut échouer (course d'unicité). */
interface PrismaDouble {
  readonly createCalls: {
    auth0Sub: string;
    email: string;
    status: UserStatus;
    becameAccountAt: Date;
  }[];
  readonly claimCalls: ClaimArgs[];
  readonly activationCalls: ActivationArgs[];
  readonly firstLoginCalls: FirstLoginArgs[];
  readonly acceptCalls: AcceptArgs[];
  readonly updateCalls: {
    where: { id: string };
    data: { status?: UserStatus; emailVerified?: boolean };
  }[];
  readonly prisma: {
    user: {
      findUnique: () => Promise<UserWithMemberships | null>;
      findMany: () => Promise<Holder[]>;
      updateMany: (args: UserUpdateManyArgs) => Promise<{ count: number }>;
      create: (args: {
        data: { auth0Sub: string; email: string; status: UserStatus; becameAccountAt: Date };
      }) => Promise<unknown>;
      update: (args: {
        where: { id: string };
        data: { status?: UserStatus; emailVerified?: boolean };
      }) => Promise<unknown>;
    };
    membership: {
      updateMany: (args: AcceptArgs) => Promise<{ count: number }>;
      count: () => Promise<number>;
    };
    /** Les sites atteints par héritage (S6) : la requête partagée les lit ici. */
    company: { findMany: () => Promise<readonly ReachableRow[]> };
  };
}

/** Une ligne de site atteignable, telle que `readReachableSites` la sélectionne. */
interface ReachableRow {
  readonly id: string;
  readonly enseigne: string;
  readonly raisonSociale: string;
  readonly parentCompany: {
    readonly id: string;
    readonly enseigne: string;
    readonly raisonSociale: string;
    readonly memberships: readonly { readonly role: CustomerRole }[];
  };
}

function prismaDouble(
  results: (UserWithMemberships | null)[],
  options: {
    createError?: Error;
    connectableEmails?: readonly string[];
    holders?: readonly Holder[];
    /** Lignes touchées par la réécriture conditionnelle — 0 : une autre requête est passée. */
    claimCounts?: readonly number[];
    /** Rattachements acceptés par l'écriture conditionnée — 0 : aucune invitation ne vit. */
    acceptCount?: number;
    /** Les sites que la base rend comme atteignables par héritage (S6). */
    reachable?: readonly ReachableRow[];
    /** Invitations vivantes vers une société fermée (supprimée ou résiliée). */
    closedLiveInvitations?: number;
  } = {},
): PrismaDouble {
  let index = 0;
  const createCalls: PrismaDouble["createCalls"] = [];
  const updateCalls: PrismaDouble["updateCalls"] = [];
  const claimCalls: ClaimArgs[] = [];
  const activationCalls: ActivationArgs[] = [];
  const firstLoginCalls: FirstLoginArgs[] = [];
  const acceptCalls: AcceptArgs[] = [];

  return {
    createCalls,
    updateCalls,
    claimCalls,
    activationCalls,
    firstLoginCalls,
    acceptCalls,
    prisma: {
      user: {
        findUnique: () => Promise.resolve(results[Math.min(index++, results.length - 1)] ?? null),
        // Le pré-filtre `ILIKE` de Prisma est simulé large : il rend TOUT ce qu'on
        // lui donne, et c'est au resolver de trancher l'égalité.
        findMany: () => {
          const fromEmails = (options.connectableEmails ?? []).map((email) => holder(email));
          return Promise.resolve([...(options.holders ?? fromEmails)]);
        },
        updateMany: (args) => {
          if (isFirstLogin(args)) {
            firstLoginCalls.push(args);
            return Promise.resolve({ count: 1 });
          }
          if (!isClaim(args)) {
            activationCalls.push(args);
            return Promise.resolve({ count: 1 });
          }
          claimCalls.push(args);
          const counts = options.claimCounts ?? [1];
          return Promise.resolve({
            count: counts[Math.min(claimCalls.length - 1, counts.length - 1)] ?? 1,
          });
        },
        create: ({ data }) => {
          createCalls.push(data);
          return options.createError === undefined
            ? Promise.resolve({})
            : Promise.reject(options.createError);
        },
        update: (args) => {
          updateCalls.push(args);
          return Promise.resolve({});
        },
      },
      membership: {
        updateMany: (args) => {
          acceptCalls.push(args);
          return Promise.resolve({ count: options.acceptCount ?? 1 });
        },
        count: () => Promise.resolve(options.closedLiveInvitations ?? 0),
      },
      company: { findMany: () => Promise.resolve(options.reachable ?? []) },
    },
  };
}

async function resolverWith(
  double: PrismaDouble,
  events: DomainEventPublisher = new RecordingPublisher(),
  bell: StaffNotifier = new RecordingBell(),
): Promise<CustomerPrincipalResolver> {
  const moduleRef = await Test.createTestingModule({
    providers: [
      CustomerPrincipalResolver,
      { provide: PrismaService, useValue: double.prisma },
      { provide: DomainEventPublisher, useValue: events },
      { provide: UnitOfWork, useValue: new DirectUnitOfWork() },
      { provide: Clock, useValue: new FixedClock(NOW) },
      { provide: StaffNotifier, useValue: bell },
      BackgroundWork,
      MembershipAcceptance,
      UnknownSubjectAdmission,
      GuestAccountClaim,
    ],
  }).compile();
  return moduleRef.get(CustomerPrincipalResolver);
}

describe("CustomerPrincipalResolver", () => {
  describe("la date de première connexion", () => {
    it("la pose à l'instant de l'horloge à la première entrée d'un invité", async () => {
      const double = prismaDouble([invitedUser]);
      await (await resolverWith(double)).resolve(token);

      expect(double.firstLoginCalls).toEqual([
        { where: { id: "user_1", firstLoginAt: null }, data: { firstLoginAt: NOW } },
      ]);
    });

    it("la pose à la création d'un compte par un `sub` inconnu", async () => {
      const double = prismaDouble([null, { ...activeUser, memberships: [] }]);
      await (await resolverWith(double)).resolve(token);

      expect(double.firstLoginCalls).toEqual([
        { where: { id: "user_1", firstLoginAt: null }, data: { firstLoginAt: NOW } },
      ]);
    });

    it("ne la réécrit pas à la connexion suivante", async () => {
      const double = prismaDouble([{ ...activeUser, firstLoginAt: daysBefore(3) }]);
      await (await resolverWith(double)).resolve(token);

      expect(double.firstLoginCalls).toEqual([]);
    });

    /**
     * Un compte entré avant que la colonne existe garde `null` : lui poser la
     * date du jour inventerait une première connexion qui n'en est pas une.
     */
    it("ne l'invente pas pour un compte déjà actif sans date", async () => {
      const double = prismaDouble([activeUser]);
      await (await resolverWith(double)).resolve(token);

      expect(double.firstLoginCalls).toEqual([]);
    });

    it("ne la pose pas quand l'entrée est refusée (invitation expirée)", async () => {
      const expired = {
        ...invitedUser,
        memberships: [{ companyId: "company_1", role: CustomerRole.orders, ...EXPIRED }],
      };
      const double = prismaDouble([expired], { acceptCount: 0 });
      await expect((await resolverWith(double)).resolve(token)).rejects.toThrow();

      expect(double.firstLoginCalls).toEqual([]);
    });
  });

  describe("compte existant", () => {
    it("résout un Principal autoritaire depuis la base pour un compte actif", async () => {
      const resolver = await resolverWith(prismaDouble([activeUser]));
      // userId / email / memberships viennent de la BASE ; subject + scopes du token.
      await expect(resolver.resolve(token)).resolves.toEqual({
        subject: "auth0|123",
        userId: "user_1",
        email: "jean@client.fr",
        emailProven: false,
        memberships: [{ companyId: "company_1", role: CustomerRole.orders }],
        reachableCompanyIds: [],
        scopes: ["read:orders"],
      });
    });

    it("rejette un compte DÉSACTIVÉ", async () => {
      // `disabled` est une décision prise sur la personne : rien dans un token
      // ne la renverse.
      const double = prismaDouble([{ ...activeUser, status: UserStatus.disabled }]);
      const resolver = await resolverWith(double);
      await expect(resolver.resolve(token)).rejects.toThrow("Compte non actif.");
      expect(double.updateCalls).toHaveLength(0);
    });

    it("ACTIVE l'invité qui se connecte pour la première fois", async () => {
      // Un compte provisionné par le staff n'a reçu qu'un lien de mot de passe :
      // présenter un token prouve qu'il l'a suivi. Le laisser `invited`
      // maintiendrait dehors le client à qui le commercial vient d'ouvrir
      // l'accès — pour toujours.
      const double = prismaDouble([invitedUser]);
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(token)).resolves.toMatchObject({ userId: "user_1" });

      expect(double.activationCalls).toEqual([
        {
          where: { id: "user_1", status: UserStatus.invited },
          data: { status: UserStatus.active },
        },
      ]);
    });

    it("recopie l'e-mail vérifié quand le token prouve l'adresse en base", async () => {
      const double = prismaDouble([activeUser]);
      const resolver = await resolverWith(double);

      await resolver.resolve({ ...token, email: "jean@client.fr", emailVerified: true });

      expect(double.updateCalls).toEqual([
        { where: { id: "user_1" }, data: { emailVerified: true } },
      ]);
    });

    /**
     * Régression : un jeton émis pour l'ANCIENNE adresse, encore valide après un
     * changement d'adresse, re-prouvait la nouvelle — la preuve remise à `false`
     * par le profil remontait à `true` à la requête suivante (2026-09-14).
     */
    it("ne recopie pas la preuve d'un jeton émis pour une autre adresse", async () => {
      const double = prismaDouble([{ ...activeUser, email: "jean@nouvelle.fr" }]);
      const resolver = await resolverWith(double);

      const principal = await resolver.resolve({
        ...token,
        email: "jean@client.fr",
        emailVerified: true,
      });

      expect(double.updateCalls).toEqual([]);
      expect(principal.emailProven).toBe(false);
    });

    it("ne recopie pas la preuve quand le token ne porte pas d'adresse", async () => {
      const double = prismaDouble([activeUser]);
      const resolver = await resolverWith(double);

      const principal = await resolver.resolve({ ...token, emailVerified: true });

      expect(double.updateCalls).toEqual([]);
      expect(principal.emailProven).toBe(false);
    });

    it("recopie la preuve d'une même adresse écrite dans une autre casse", async () => {
      const double = prismaDouble([activeUser]);
      const resolver = await resolverWith(double);

      await resolver.resolve({ ...token, email: "  Jean@CLIENT.fr ", emailVerified: true });

      expect(double.updateCalls).toEqual([
        { where: { id: "user_1" }, data: { emailVerified: true } },
      ]);
    });

    it("active l'invité même sans preuve d'adresse recopiable", async () => {
      // Seule la recopie de la preuve dépend de l'adresse du jeton.
      const double = prismaDouble([invitedUser]);
      const resolver = await resolverWith(double);

      await resolver.resolve({ ...token, email: "autre@client.fr", emailVerified: true });

      expect(double.updateCalls).toEqual([]);
      expect(double.activationCalls).toHaveLength(1);
    });

    /**
     * Régression : le `Principal` était construit sur la ligne lue AVANT la
     * recopie, si bien que la requête qui apportait la preuve voyait encore
     * `emailProven: false` (2026-09-14).
     */
    it("voit l'adresse prouvée dès la requête qui apporte la preuve", async () => {
      const resolver = await resolverWith(prismaDouble([activeUser]));

      await expect(
        resolver.resolve({ ...token, email: "jean@client.fr", emailVerified: true }),
      ).resolves.toMatchObject({ emailProven: true });
    });

    it("garde une preuve déjà acquise quand le token ne dit rien", async () => {
      const resolver = await resolverWith(prismaDouble([{ ...activeUser, emailVerified: true }]));

      await expect(resolver.resolve(token)).resolves.toMatchObject({ emailProven: true });
    });

    it("n'écrit RIEN quand le token ne dit rien de l'e-mail", async () => {
      // Un claim absent dit « on ne sait pas », pas « non vérifié » : le
      // traiter comme un `false` effacerait une vérification acquise dès qu'un
      // token est émis sans l'Action qui pose le claim.
      const double = prismaDouble([{ ...activeUser, emailVerified: true }]);
      const resolver = await resolverWith(double);

      await resolver.resolve(token);

      expect(double.updateCalls).toEqual([]);
    });

    it("authentifie une personne sans aucune société (compte tout juste créé)", async () => {
      const resolver = await resolverWith(prismaDouble([{ ...activeUser, memberships: [] }]));
      await expect(resolver.resolve(token)).resolves.toMatchObject({
        userId: "user_1",
        memberships: [],
      });
    });

    it("ne publie aucun événement pour un compte déjà existant", async () => {
      const events = new RecordingPublisher();
      const resolver = await resolverWith(prismaDouble([activeUser]), events);
      await resolver.resolve(token);
      expect(events.published).toEqual([]);
    });

    it("porte le rôle propre à chaque société pour une personne multi-sociétés", async () => {
      const resolver = await resolverWith(
        prismaDouble([
          {
            ...activeUser,
            memberships: [
              { ...ACCEPTED, companyId: "company_1", role: CustomerRole.owner },
              { ...ACCEPTED, companyId: "company_2", role: CustomerRole.orders },
            ],
          },
        ]),
      );
      await expect(resolver.resolve(token)).resolves.toMatchObject({
        memberships: [
          { companyId: "company_1", role: CustomerRole.owner },
          { companyId: "company_2", role: CustomerRole.orders },
        ],
      });
    });
  });

  /**
   * S6 (`plan-entrer-dans-ses-sites.md`, R4) : les sites atteints par
   * héritage sont portés À CÔTÉ des rattachements, jamais parmi eux — sans
   * quoi « le seul rattachement sert d'office » compterait un site.
   */
  describe("les sites atteignables (S6)", () => {
    it("les porte à part, sans toucher aux rattachements propres", async () => {
      const resolver = await resolverWith(
        prismaDouble([activeUser], {
          reachable: [
            {
              id: "site_1",
              enseigne: "Le Chalet",
              raisonSociale: "",
              parentCompany: {
                id: "company_1",
                enseigne: "Hip",
                raisonSociale: "",
                memberships: [{ role: CustomerRole.owner }],
              },
            },
          ],
        }),
      );
      const principal = await resolver.resolve(token);
      expect(principal.reachableCompanyIds).toEqual(["site_1"]);
      expect(principal.memberships.map((membership) => membership.companyId)).toEqual([
        "company_1",
      ]);
    });

    it("aucun site atteignable : une liste vide", async () => {
      const resolver = await resolverWith(prismaDouble([activeUser]));
      await expect(resolver.resolve(token)).resolves.toMatchObject({ reachableCompanyIds: [] });
    });
  });

  describe("provisioning JIT (self-signup)", () => {
    it("crée un compte ACTIF pour un sub inconnu et capture l'e-mail du token", async () => {
      const provisioned: UserWithMemberships = {
        ...activeUser,
        id: "user_new",
        auth0Sub: "auth0|new",
        email: "new@client.fr",
        memberships: [],
      };
      // 1er lookup: absent → provision ; 2e lookup: la personne créée.
      const double = prismaDouble([null, provisioned]);
      const resolver = await resolverWith(double);

      const principal = await resolver.resolve({
        subject: "auth0|new",
        scopes: [],
        email: "new@client.fr",
      });

      expect(double.createCalls).toEqual([
        {
          auth0Sub: "auth0|new",
          email: "new@client.fr",
          status: UserStatus.active,
          becameAccountAt: NOW,
          // Le jeton ne porte pas la preuve : l'adresse naît non prouvée.
          emailVerified: false,
        },
      ]);
      expect(principal).toMatchObject({
        subject: "auth0|new",
        userId: "user_new",
        email: "new@client.fr",
        memberships: [],
      });
    });

    it("publie UserRegisteredEvent au provisioning (signal lead mid)", async () => {
      const provisioned: UserWithMemberships = {
        ...activeUser,
        id: "user_new",
        auth0Sub: "auth0|new",
        email: "new@client.fr",
        memberships: [],
      };
      const events = new RecordingPublisher();
      const resolver = await resolverWith(prismaDouble([null, provisioned]), events);

      await resolver.resolve({ subject: "auth0|new", scopes: [], email: "new@client.fr" });

      expect(events.published).toHaveLength(1);
      const [event] = events.published;
      expect(event).toBeInstanceOf(UserRegisteredEvent);
      const registered = event as UserRegisteredEvent;
      expect(registered.userId).toBe("user_new");
      expect(registered.email).toBe("new@client.fr");
    });

    it("ne publie PAS sur une course d'unicité (l'autre requête l'a déjà émis)", async () => {
      const provisioned: UserWithMemberships = {
        ...activeUser,
        id: "user_race",
        auth0Sub: "auth0|race",
        memberships: [],
      };
      const events = new RecordingPublisher();
      const resolver = await resolverWith(
        prismaDouble([null, provisioned], {
          createError: Object.assign(new Error("duplicate"), { code: "P2002" }),
        }),
        events,
      );

      await resolver.resolve({ subject: "auth0|race", scopes: [] });

      expect(events.published).toEqual([]);
    });

    it("provisionne avec un e-mail vide quand le token n'en porte pas", async () => {
      const provisioned: UserWithMemberships = {
        ...activeUser,
        id: "user_new",
        auth0Sub: "auth0|new",
        email: "",
        memberships: [],
      };
      const double = prismaDouble([null, provisioned]);
      const resolver = await resolverWith(double);

      await resolver.resolve({ subject: "auth0|new", scopes: [] });

      expect(double.createCalls).toEqual([
        {
          auth0Sub: "auth0|new",
          email: "",
          status: UserStatus.active,
          becameAccountAt: NOW,
          emailVerified: false,
        },
      ]);
    });

    it("est idempotent : une course (create en conflit d'unicité) retombe sur le re-lookup", async () => {
      const provisioned: UserWithMemberships = {
        ...activeUser,
        id: "user_race",
        auth0Sub: "auth0|race",
        memberships: [],
      };
      // create échoue (P2002 : l'autre requête a gagné) ; le re-lookup trouve la ligne.
      const double = prismaDouble([null, provisioned], {
        createError: Object.assign(new Error("duplicate"), { code: "P2002" }),
      });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve({ subject: "auth0|race", scopes: [] })).resolves.toMatchObject({
        userId: "user_race",
      });
    });

    it("relaie une erreur de création non liée à l'unicité (pas un swallow silencieux)", async () => {
      const double = prismaDouble([null, null], {
        createError: Object.assign(new Error("db down"), { code: "P1001" }),
      });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve({ subject: "auth0|boom", scopes: [] })).rejects.toThrow(
        "db down",
      );
    });
  });

  /**
   * Régression : cliquer « Continuer avec Google » avec l'adresse de son compte
   * ouvrait un SECOND compte, vide (2026-09-17, panneau d'entrée).
   */
  describe("connexion sociale sous une adresse déjà connue", () => {
    const google: VerifiedToken = {
      subject: "google-oauth2|987",
      email: "Jean@Client.fr ",
      emailVerified: true,
      scopes: [],
    };

    it("🔴 refuse de créer un second compte, sans rien écrire", async () => {
      const double = prismaDouble([null], { connectableEmails: ["jean@client.fr"] });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(google)).rejects.toMatchObject({
        code: "account.identity.link_required",
      });
      expect(double.createCalls).toEqual([]);
    });

    it("crée le compte quand l'adresse n'appartient à personne", async () => {
      const double = prismaDouble([null, activeUser], { connectableEmails: [] });
      const resolver = await resolverWith(double);

      await resolver.resolve(google);

      expect(double.createCalls).toHaveLength(1);
    });

    it("ne confond pas deux adresses que le pré-filtre `ILIKE` rapproche", async () => {
      // `_` est un joker pour `ILIKE` : `jean_client.fr` y trouverait `jeanxclient.fr`.
      const double = prismaDouble([null, activeUser], {
        connectableEmails: ["jeanxclient@x.fr"],
      });
      const resolver = await resolverWith(double);

      await resolver.resolve({ ...google, email: "jean_client@x.fr" });

      expect(double.createCalls).toHaveLength(1);
    });

    it("laisse passer une connexion sociale sans adresse", async () => {
      const double = prismaDouble([null, activeUser], { connectableEmails: ["jean@client.fr"] });
      const resolver = await resolverWith(double);

      await resolver.resolve({ subject: "facebook|1", scopes: [] });

      expect(double.createCalls).toHaveLength(1);
    });

    /**
     * Régression (2026-10-09) : les sujets `auth0|…` étaient exemptés, au motif
     * qu'Auth0 refuse une seconde inscription sous la même adresse. Vrai dans
     * UNE connexion ; la connexion `email` existe à côté depuis ce jour-là, et
     * un mot de passe sous l'adresse d'un compte ouvert par code le doublait.
     */
    it("🔴 refuse aussi un `auth0|…` sous l'adresse d'un compte ouvert par code, en nommant le code", async () => {
      const double = prismaDouble([null], {
        holders: [holder("jean@client.fr", { auth0Sub: "email|abc" })],
      });
      const resolver = await resolverWith(double);

      const refusal = resolver.resolve({ ...google, subject: "auth0|neuf" });
      await expect(refusal).rejects.toMatchObject({
        code: "account.identity.link_required",
        existingRoute: "email_code",
      });
      await expect(refusal).rejects.toThrow("par code reçu par e-mail");
      expect(double.createCalls).toEqual([]);
    });

    it("refuse un `email|…` sous l'adresse d'un compte à mot de passe, en nommant le mot de passe", async () => {
      const double = prismaDouble([null], { holders: [holder("jean@client.fr")] });
      const resolver = await resolverWith(double);

      const refusal = resolver.resolve({ ...google, subject: "email|neuf" });
      await expect(refusal).rejects.toMatchObject({ existingRoute: "password" });
      await expect(refusal).rejects.toThrow("avec votre mot de passe");
      expect(double.createCalls).toEqual([]);
      expect(double.claimCalls).toEqual([]);
    });

    it("nomme Google pour un compte ouvert par Google, « votre moyen habituel » sinon", async () => {
      for (const [sub, words] of [
        ["google-oauth2|1", "avec Google"],
        ["apple|1", "par votre moyen habituel"],
      ] as const) {
        const double = prismaDouble([null], {
          holders: [holder("jean@client.fr", { auth0Sub: sub })],
        });
        const resolver = await resolverWith(double);

        await expect(resolver.resolve({ ...google, subject: "email|neuf" })).rejects.toThrow(words);
      }
    });

    it("crée un compte pour un `email|…` neuf dont l'adresse n'appartient à personne", async () => {
      const double = prismaDouble([null, activeUser], { holders: [] });
      const resolver = await resolverWith(double);

      await resolver.resolve({ ...google, subject: "email|neuf" });

      expect(double.createCalls).toEqual([
        {
          auth0Sub: "email|neuf",
          email: "Jean@Client.fr ",
          status: UserStatus.active,
          becameAccountAt: NOW,
          // La preuve du jeton est écrite À la création, pas à la recopie qui
          // suit : l'abonné du bonus de bienvenue lit la ligne dès
          // `UserRegisteredEvent` (plan bienvenue, lot C).
          emailVerified: true,
        },
      ]);
    });

    it("le même `sub` retrouve la personne, sans passer par l'admission", async () => {
      const double = prismaDouble([{ ...activeUser, auth0Sub: "email|abc" }], {
        holders: [holder("jean@client.fr", { auth0Sub: "email|abc" })],
      });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve({ ...google, subject: "email|abc" })).resolves.toMatchObject({
        userId: "user_1",
      });
      expect(double.createCalls).toEqual([]);
      expect(double.claimCalls).toEqual([]);
    });
  });

  /**
   * La première entrée d'un invité par un autre moyen que son invitation
   * (2026-10-09) : 43 pros invités, `auth0|…` créé à l'invitation, jamais
   * entrés. Sans elle, chacun serait refusé en arrivant par code.
   */
  describe("première entrée d'un invité", () => {
    const code: VerifiedToken = {
      subject: "email|neuf",
      email: "pierre@brasserie.fr",
      emailVerified: true,
      scopes: [],
    };
    const invited = holder("Pierre@Brasserie.fr", {
      id: "user_invited",
      auth0Sub: "auth0|invitation",
      status: UserStatus.invited,
      firstName: "Pierre",
      lastName: "Marchand",
    });
    const claimed: UserWithMemberships = {
      ...activeUser,
      id: "user_invited",
      auth0Sub: "email|neuf",
      email: "Pierre@Brasserie.fr",
    };

    it("rattache le compte invité au nouveau `sub`, l'active, et le trace sans le `sub`", async () => {
      const events = new RecordingPublisher();
      const double = prismaDouble([null, claimed], { holders: [invited] });
      const resolver = await resolverWith(double, events);

      await expect(resolver.resolve(code)).resolves.toMatchObject({ userId: "user_invited" });

      expect(double.claimCalls).toEqual([
        {
          where: { id: "user_invited", status: UserStatus.invited, auth0Sub: "auth0|invitation" },
          data: { auth0Sub: "email|neuf", status: UserStatus.active },
        },
      ]);
      expect(double.createCalls).toEqual([]);
      const fact = events.traced[0]?.journalFact();
      expect(fact).toMatchObject({
        type: "user.login_method_switched_at_first_entry",
        subjectId: "user_invited",
        payload: { subjectLabel: "Pierre Marchand", provider: "email", connection: null },
      });
      expect(JSON.stringify(fact)).not.toContain("|");
      // Un compte rattaché n'est pas une inscription : pas de `user.registered`.
      expect(events.published.some((event) => event instanceof UserRegisteredEvent)).toBe(false);
    });

    it("refuse quand le jeton ne prouve pas l'adresse", async () => {
      const double = prismaDouble([null], { holders: [invited] });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve({ ...code, emailVerified: false })).rejects.toMatchObject({
        code: "account.identity.link_required",
      });
      expect(double.claimCalls).toEqual([]);
    });

    it("refuse un compte déjà entré (actif)", async () => {
      const double = prismaDouble([null], {
        holders: [{ ...invited, status: UserStatus.active }],
      });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(code)).rejects.toMatchObject({ existingRoute: "password" });
      expect(double.claimCalls).toEqual([]);
    });

    it("refuse quand deux comptes portent l'adresse, même si l'un est invité", async () => {
      const double = prismaDouble([null], {
        holders: [invited, { ...invited, id: "user_other", status: UserStatus.active }],
      });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(code)).rejects.toMatchObject({
        code: "account.identity.link_required",
      });
      expect(double.claimCalls).toEqual([]);
    });

    /**
     * Deux premières entrées simultanées, sous deux moyens : la réécriture est
     * conditionnelle, une seule touche la ligne. La perdante relit — son `sub`
     * n'est pas celui du compte —, rejoue l'admission et trouve un compte
     * désormais ACTIF : refus, et aucun second compte.
     */
    it("une course : la perdante ne crée rien et est refusée", async () => {
      const events = new RecordingPublisher();
      let reads = 0;
      const double = prismaDouble([null, null], { claimCounts: [0] });
      double.prisma.user.findMany = () => {
        reads += 1;
        return Promise.resolve(
          reads === 1
            ? [invited]
            : [{ ...invited, auth0Sub: "google-oauth2|9", status: UserStatus.active }],
        );
      };
      const resolver = await resolverWith(double, events);

      await expect(resolver.resolve(code)).rejects.toMatchObject({ existingRoute: "google" });
      expect(double.createCalls).toEqual([]);
      expect(events.traced).toEqual([]);
    });

    it("une course sous le MÊME `sub` : la perdante retrouve le compte rattaché", async () => {
      const double = prismaDouble([null, claimed], { holders: [invited], claimCounts: [0] });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(code)).resolves.toMatchObject({ userId: "user_invited" });
      expect(double.createCalls).toEqual([]);
    });
  });

  /**
   * L'invitation expirée (2026-10-10, `architecture-compte-client-cycle-de-vie.md`
   * §8.1 bis). Régression : une personne invitée dont l'invitation avait passé
   * ses 7 jours entrait encore — par le lien (`record`), et surtout par code ou
   * par Google (`claim`) — et la société s'ouvrait des mois après.
   */
  describe("l'invitation expirée", () => {
    it("accepte le rattachement vivant, à l'instant de l'horloge, dans la même écriture conditionnée", async () => {
      const double = prismaDouble([invitedUser]);
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(token)).resolves.toMatchObject({
        memberships: [{ companyId: "company_1", role: CustomerRole.orders }],
      });

      expect(double.acceptCalls).toEqual([
        {
          where: {
            userId: "user_1",
            acceptedAt: null,
            invitedAt: { gte: daysBefore(7) },
            // Une invitation vers une société fermée ne s'accepte pas.
            company: { archivedAt: null, status: { not: "terminated" } },
          },
          data: { acceptedAt: NOW },
        },
      ]);
    });

    it("🔴 refuse l'invitée dont l'invitation a expiré, sans rien écrire — et le dit", async () => {
      const events = new RecordingPublisher();
      const bell = new RecordingBell();
      const expired: UserWithMemberships = {
        ...invitedUser,
        memberships: [{ companyId: "company_1", role: CustomerRole.orders, ...EXPIRED }],
      };
      const double = prismaDouble([expired]);
      const resolver = await resolverWith(double, events, bell);

      await expect(resolver.resolve(token)).rejects.toMatchObject({
        code: "account.invitation.expired",
        message:
          "Votre invitation a expiré. Demandez un nouvel accès à votre interlocuteur La Folie Coffee.",
      });

      expect(double.acceptCalls).toEqual([]);
      expect(double.activationCalls).toEqual([]);
      const fact = events.traced[0]?.journalFact();
      expect(fact).toEqual({
        type: "user.entry_refused_invitation_expired",
        subjectType: "user",
        subjectId: "user_1",
        payload: { subjectLabel: "Jean Client" },
      });
      // Ni le `sub`, ni l'adresse : le journal se relit largement.
      expect(JSON.stringify(fact)).not.toContain("auth0|");
      expect(JSON.stringify(fact)).not.toContain("@");
    });

    it("🔴 invitée par une société fermée : son propre refus, ni fait « expirée » ni cloche", async () => {
      const events = new RecordingPublisher();
      const bell = new RecordingBell();
      // La société fermée n'est pas chargée par `findBySub` : il ne reste rien.
      const double = prismaDouble([{ ...invitedUser, memberships: [] }], {
        closedLiveInvitations: 1,
      });
      const resolver = await resolverWith(double, events, bell);

      await expect(resolver.resolve(token)).rejects.toMatchObject({
        code: "account.invitation.company_closed",
        message: "Ce compte a été fermé : l'invitation ne peut plus être acceptée.",
      });
      await new Promise((resolve) => setImmediate(resolve));
      expect(events.traced).toEqual([]);
      expect(bell.notices).toEqual([]);
      expect(double.acceptCalls).toEqual([]);
    });

    it("refuse aussi quand l'invitation expire entre la lecture et l'écriture", async () => {
      // La règle est dans le `WHERE` : rien n'est accepté, la personne reste dehors.
      const double = prismaDouble([invitedUser], { acceptCount: 0 });
      const resolver = await resolverWith(double);

      await expect(resolver.resolve(token)).rejects.toMatchObject({
        code: "account.invitation.expired",
      });
      expect(double.activationCalls).toEqual([]);
    });

    it("🔴 active par B, A expirée : le Principal ne porte pas A", async () => {
      // Objection B2 de `vitruve` : le statut `invited` est porté par la
      // personne ; entrée par B, elle ouvrait A pour toujours.
      const double = prismaDouble([
        {
          ...activeUser,
          memberships: [
            { companyId: "company_a", role: CustomerRole.admin, ...EXPIRED },
            { companyId: "company_b", role: CustomerRole.orders, ...ACCEPTED },
          ],
        },
      ]);
      const resolver = await resolverWith(double);

      const principal = await resolver.resolve(token);

      expect(principal.memberships).toEqual([
        { companyId: "company_b", role: CustomerRole.orders },
      ]);
      // Rien n'attendait d'être accepté : aucune écriture.
      expect(double.acceptCalls).toEqual([]);
    });

    it("une personne active accepte une société de plus à sa première requête", async () => {
      const double = prismaDouble([
        {
          ...activeUser,
          memberships: [
            { companyId: "company_1", role: CustomerRole.orders, ...ACCEPTED },
            { companyId: "company_2", role: CustomerRole.admin, ...LIVE },
          ],
        },
      ]);
      const resolver = await resolverWith(double);

      const principal = await resolver.resolve(token);

      expect(principal.memberships.map((m) => m.companyId)).toEqual(["company_1", "company_2"]);
      expect(double.acceptCalls).toHaveLength(1);
      expect(double.activationCalls).toEqual([]);
    });

    it("🔴 par code (sub inconnu) : refuse, et défait la réécriture du `sub`", async () => {
      const events = new RecordingPublisher();
      const invited = holder("jean@client.fr", {
        id: "user_invited",
        auth0Sub: "auth0|invitation",
        status: UserStatus.invited,
      });
      const double = prismaDouble([null, null], { holders: [invited], acceptCount: 0 });
      const resolver = await resolverWith(double, events);

      await expect(
        resolver.resolve({
          subject: "email|neuf",
          email: "jean@client.fr",
          emailVerified: true,
          scopes: [],
        }),
      ).rejects.toMatchObject({ code: "account.invitation.expired" });

      // L'écriture conditionnée a été tentée, puis défaite par la transaction
      // (la `DirectUnitOfWork` n'annule rien : l'e2e le prouve en base).
      expect(double.claimCalls).toHaveLength(1);
      expect(double.createCalls).toEqual([]);
      expect(events.traced.map((event) => event.journalFact().type)).toEqual([
        "user.entry_refused_invitation_expired",
      ]);
    });
  });
});

/**
 * Ce que le résolveur gardé en mémoire peut ranger
 * (`documentation/caching-usage/qui-est-le-client.md`, « Quand le principal n'est pas gardé ») : seul le
 * chemin qui n'écrit rien et ne dépend pas de l'heure.
 */
describe("CustomerPrincipalResolver — ce qui peut être gardé", () => {
  it("garde le compte actif dont les rattachements sont tous acceptés", async () => {
    const outcome = await (await resolverWith(prismaDouble([activeUser]))).resolveTracked(token);
    expect(outcome.storable).toBe(true);
  });

  it("ne garde pas la création d'un compte (premier passage)", async () => {
    const double = prismaDouble([null, { ...activeUser, memberships: [] }]);
    expect((await (await resolverWith(double)).resolveTracked(token)).storable).toBe(false);
  });

  it("ne garde pas l'entrée d'un invité", async () => {
    const double = prismaDouble([invitedUser]);
    expect((await (await resolverWith(double)).resolveTracked(token)).storable).toBe(false);
  });

  it("ne garde pas la requête qui recopie la preuve de l'adresse", async () => {
    const double = prismaDouble([activeUser]);
    const outcome = await (
      await resolverWith(double)
    ).resolveTracked({ ...token, email: "jean@client.fr", emailVerified: true });
    expect(outcome.storable).toBe(false);
  });

  it("ne garde pas un compte actif dont une invitation vivante attend (elle s'accepte)", async () => {
    const pending = {
      ...activeUser,
      memberships: [
        ...activeUser.memberships,
        { companyId: "company_2", role: CustomerRole.orders, ...LIVE },
      ],
    };
    const outcome = await (await resolverWith(prismaDouble([pending]))).resolveTracked(token);
    expect(outcome.storable).toBe(false);
  });

  /**
   * Une invitation expirée ne s'ouvre plus jamais avec le temps : le principal
   * ne dépend plus de l'heure, il peut être gardé. Un `acceptedAt IS NULL`
   * l'aurait exclu à tort — c'est la règle de vie qui compte.
   */
  it("garde un compte actif dont une invitation non acceptée a expiré", async () => {
    const expired = {
      ...activeUser,
      memberships: [
        ...activeUser.memberships,
        { companyId: "company_2", role: CustomerRole.orders, ...EXPIRED },
      ],
    };
    const outcome = await (await resolverWith(prismaDouble([expired]))).resolveTracked(token);
    expect(outcome.storable).toBe(true);
    expect(outcome.principal.memberships).toEqual([
      { companyId: "company_1", role: CustomerRole.orders },
    ]);
  });
});
