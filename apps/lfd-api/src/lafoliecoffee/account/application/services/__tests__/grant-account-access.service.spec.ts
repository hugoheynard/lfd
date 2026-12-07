import { IdentityWithoutLoginMethods } from "../../../domain/ports/__tests__/login-method-doubles.js";
import {
  type DeferrableMailTemplate,
  type DeferredMailDemand,
  type MailRequested,
  type MailDemand,
  Mail,
} from "../../../../../mail/channels/requests/mail.js";
import type { B2bMails } from "../../../../../mail/channels/templates/b2b-mails.js";
import { AppConfig } from "../../../../../platform/config/app-config.js";
import {
  AccountDisabledError,
  AccountEmailUnverifiedError,
  CompanyAlreadyHasOwnerError,
  HolderRoleLockedError,
  InvalidEmailError,
} from "../../../domain/errors/account-errors.js";
import {
  CompanyMemberRepository,
  type CompanyMemberRecord,
  type KnownAccount,
  type MemberStatus,
  type MemberToCreate,
} from "../../../domain/ports/company-member.repository.js";
import type {
  IdentityToProvision,
  ProvisionedIdentity,
} from "../../../domain/ports/customer-identity.port.js";
import {
  IdentityProviderUnavailableError,
  IdentitySubjectUnknownError,
} from "../../../../../platform/shared/errors/identity-errors.js";
import type { CompanyRole } from "../../../domain/value-objects/company-role.js";
import { GrantAccountAccess, type AccessToGrant } from "../grant-account-access.service.js";
import type { MailReceipt } from "@lfd/mailer";

/** Un rattachement enregistré, tel que le double le capture. */
interface Attachment {
  readonly userId: string;
  readonly companyId: string;
  readonly role: CompanyRole;
}

/** Ce que la base sait déjà : une personne (ou non), et un détenteur (ou non). */
interface Existing {
  readonly account?: KnownAccount;
  readonly owner?: KnownAccount;
}

class FakeMembers extends CompanyMemberRepository {
  readonly created: MemberToCreate[] = [];
  readonly attached: Attachment[] = [];
  readonly rebound: { readonly userId: string; readonly subject: string }[] = [];
  readonly boundGuests: { readonly userId: string; readonly subject: string }[] = [];

  constructor(private readonly existing: Existing = {}) {
    super();
  }

  findAccountByEmail(): Promise<KnownAccount | null> {
    return Promise.resolve(this.existing.account ?? null);
  }

  findOwner(): Promise<KnownAccount | null> {
    return Promise.resolve(this.existing.owner ?? null);
  }

  createInvited(input: MemberToCreate): Promise<string> {
    this.created.push(input);
    return Promise.resolve("user_new");
  }

  attach(userId: string, companyId: string, role: CompanyRole): Promise<void> {
    this.attached.push({ userId, companyId, role });
    return Promise.resolve();
  }

  rebindSubject(userId: string, subject: string): Promise<void> {
    this.rebound.push({ userId, subject });
    return Promise.resolve();
  }

  bindGuestSubject(userId: string, subject: string): Promise<void> {
    this.boundGuests.push({ userId, subject });
    return Promise.resolve();
  }

  alignRole(): Promise<void> {
    return Promise.resolve();
  }

  findMember(): Promise<CompanyMemberRecord | null> {
    return Promise.resolve(null);
  }
}

class FakeIdentity extends IdentityWithoutLoginMethods {
  readonly provisioned: IdentityToProvision[] = [];
  readonly reissuedFor: string[] = [];

  /**
   * @param unknownSubjects les sujets que ce fournisseur **ne connaît pas** —
   *   nos deux bases ont divergé, mais le canal répond très bien.
   * @param down le canal est en **panne** : rien ne répond, pour rien.
   */
  constructor(
    private readonly unknownSubjects: readonly string[] = [],
    private readonly down = false,
  ) {
    super();
  }

  changeEmail(): Promise<void> {
    return Promise.resolve();
  }

  provision(input: IdentityToProvision): Promise<ProvisionedIdentity> {
    this.provisioned.push(input);
    return Promise.resolve({ subject: "auth0|1", passwordSetupUrl: "https://tickets/neuf" });
  }

  issuePasswordLink(subject: string): Promise<string> {
    this.reissuedFor.push(subject);
    if (this.down) {
      return Promise.reject(new IdentityProviderUnavailableError("canal en panne"));
    }
    if (this.unknownSubjects.includes(subject)) {
      return Promise.reject(new IdentitySubjectUnknownError(subject));
    }
    return Promise.resolve("https://tickets/renvoye");
  }
}

/**
 * Un envoi observé. On note **si** le corps porte un lien de mot de passe plutôt
 * que sa valeur : c'est le fait qui compte — qui n'a jamais posé de mot de passe
 * doit en recevoir un, et lire une clé sur une union de gabarits ne se type pas.
 */
interface SentMail {
  readonly to: string;
  readonly template: string;
  readonly carriesPasswordLink: boolean;
  /** Le prénom réellement écrit dans le corps — le sien, jamais celui saisi. */
  readonly greeting: unknown;
  /** L'entrée par code proposée d'abord (2026-10-09), ou `null` / absente. */
  readonly signInUrl?: unknown;
  /** Les sujets de la demande (lot E5) : le compte et sa société. */
  readonly subjects: MailDemand<keyof B2bMails>["subjects"];
}

/**
 * La porte du bloc `mail`, doublée — capture les envois immédiats, refuse pour
 * simuler un canal en panne, ou tourne **à blanc** (reçu sans identifiant de
 * fournisseur) comme lorsqu'aucune clé n'est configurée. Un `send` serait
 * une faute : l'écran lit `mailSent`, l'envoi est immédiat (S2b).
 */
class GrantMails extends Mail {
  readonly sent: SentMail[] = [];
  readonly keys: string[] = [];

  constructor(private readonly options: { readonly failing: boolean; readonly enabled: boolean }) {
    super();
  }

  send<K extends DeferrableMailTemplate>(demand: DeferredMailDemand<K>): Promise<MailRequested> {
    return Promise.reject(new TypeError(`request inattendu (${demand.template})`));
  }

  sendAndAwaitReceipt<K extends keyof B2bMails>(demand: MailDemand<K>): Promise<MailReceipt> {
    if (this.options.failing) {
      return Promise.reject(new Error("canal indisponible"));
    }
    const data: object = demand.data;
    this.keys.push(demand.idempotencyKey);
    this.sent.push({
      to: demand.to,
      template: demand.template,
      carriesPasswordLink: "passwordSetupUrl" in data,
      greeting: "firstName" in data ? String(data.firstName) : "",
      ...("signInUrl" in data ? { signInUrl: data.signInUrl } : {}),
      subjects: demand.subjects,
    });
    return Promise.resolve({ providerId: this.options.enabled ? "re_1" : null });
  }
}

function fakeMailer(options: { readonly failing?: boolean; readonly enabled?: boolean } = {}): {
  readonly mailer: GrantMails;
  readonly sent: SentMail[];
} {
  const mailer = new GrantMails({
    failing: options.failing ?? false,
    enabled: options.enabled ?? true,
  });
  return { mailer, sent: mailer.sent };
}

/**
 * Une personne connue, dans l'état voulu. Adresse **prouvée** par défaut : c'est
 * l'état de toute cliente installée, et les cas sans preuve le disent.
 */
function account(status: MemberStatus, userId = "user_known", emailVerified = true): KnownAccount {
  return { userId, subject: "auth0|known", firstName: "Claire", status, emailVerified };
}

/**
 * Un **invité** : quelqu'un qui a commandé sans compte (plan
 * `architecture-commande-sans-compte.md`, D1).
 *
 * Les trois traits comptent ensemble, et c'est leur combinaison qui piège :
 * `subject: null` (aucune identité de connexion), `status: "active"` — D1
 * l'impose, il n'y a pas de quatrième valeur d'énuméré — et une adresse jamais
 * prouvée, puisque personne ne la lui a fait confirmer.
 */
function guest(userId = "user_guest"): KnownAccount {
  return { userId, subject: null, firstName: "Claire", status: "active", emailVerified: false };
}

const INPUT: AccessToGrant = {
  companyId: "cmp_1",
  companyName: "Café des Halles",
  email: "camille@halles.fr",
  firstName: "Camille",
  lastName: "Rousseau",
  phone: "0600000000",
  role: "owner",
  invitedBy: "staff-sub",
  intentKey: "0b7f6f0e-8a52-4c1e-9d43-0d8e5f0a1b2c",
};

/** Une racine cliente posée : le `.env` du poste ne décide de rien. */
class FakeConfig extends AppConfig {
  constructor(private readonly root: string | null) {
    super();
  }

  override clientBaseUrl(): string | null {
    return this.root;
  }
}

/** Le service, monté sur des doubles — aucun réseau, aucune base. */
function granter(
  members: FakeMembers,
  mail: Mail,
  identity = new FakeIdentity(),
  clientRoot: string | null = "https://boutique.lfc.test/",
) {
  return {
    service: new GrantAccountAccess(members, identity, mail, new FakeConfig(clientRoot)),
    identity,
  };
}

describe("GrantAccountAccess — personne inconnue", () => {
  it("provisionne une identité et envoie le lien de mot de passe", async () => {
    const members = new FakeMembers();
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    const granted = await service.grant(INPUT);

    expect(granted).toEqual({ userId: "user_new", outcome: "identity_created", mailSent: true });
    expect(identity.provisioned).toHaveLength(1);
    expect(members.attached).toEqual([{ userId: "user_new", companyId: "cmp_1", role: "owner" }]);
    expect(sent[0]?.template).toBe("customer.access-opened");
    expect(sent[0]?.carriesPasswordLink).toBe(true);
    expect(sent[0]?.subjects).toEqual([
      { type: "account", id: "user_new" },
      { type: "company", id: "cmp_1" },
    ]);
  });
});

/**
 * L'invitation propose d'abord `/connexion/code`, l'adresse invitée dans le
 * fragment seulement, et garde le lien de mot de passe en second.
 */
describe("GrantAccountAccess — l'entrée par code proposée d'abord", () => {
  it("joint l'entrée par code de la boutique, ET le lien de mot de passe", async () => {
    const { mailer, sent } = fakeMailer();

    await granter(new FakeMembers(), mailer).service.grant(INPUT);

    expect(sent[0]?.signInUrl).toBe("https://boutique.lfc.test/connexion/code#camille%40halles.fr");
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });

  /**
   * Régression : l'invité tapait une autre adresse à la connexion et entrait
   * dans un compte neuf, sans société (CCAS, 2026-12-07).
   */
  it("porte l'adresse invitée dans le fragment, jamais dans le chemin ni la requête", async () => {
    const { mailer, sent } = fakeMailer();

    await granter(new FakeMembers(), mailer).service.grant(INPUT);

    const url = new URL(String(sent[0]?.signInUrl));
    expect(decodeURIComponent(url.hash.slice(1))).toBe(INPUT.email);
    expect(url.pathname + url.search).not.toContain("halles");
  });

  it("sans racine cliente, pas d'entrée par code : le lien de mot de passe seul", async () => {
    const { mailer, sent } = fakeMailer();

    await granter(new FakeMembers(), mailer, new FakeIdentity(), null).service.grant(INPUT);

    expect(sent[0]?.signInUrl).toBeNull();
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });
});

describe("GrantAccountAccess — connue, mais SANS mot de passe", () => {
  it("RENVOIE un vrai lien plutôt qu'un e-mail sans rien dedans", async () => {
    // C'est l'état de tout compte ouvert pendant que l'e-mail ne partait pas.
    // Le traiter comme un client installé lui écrirait « utilisez vos
    // identifiants habituels » alors qu'il n'en a jamais eu.
    const members = new FakeMembers({ account: account("invited") });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    const granted = await service.grant(INPUT);

    expect(granted).toEqual({ userId: "user_known", outcome: "link_reissued", mailSent: true });
    // Aucune seconde identité : la sienne existe, on lui rouvre juste la porte.
    expect(identity.provisioned).toEqual([]);
    expect(identity.reissuedFor).toEqual(["auth0|known"]);
    expect(sent[0]?.template).toBe("customer.access-opened");
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });

  it("rattache aussi la société au passage", async () => {
    const members = new FakeMembers({ account: account("invited") });
    const { mailer } = fakeMailer();

    await granter(members, mailer).service.grant(INPUT);

    expect(members.attached).toEqual([{ userId: "user_known", companyId: "cmp_1", role: "owner" }]);
  });
});

describe("GrantAccountAccess — notre `sub` a vieilli", () => {
  it("RETROUVE l'identité par l'adresse et réaligne le sujet stocké", async () => {
    // L'état que laisse tout compte ouvert pendant que l'adaptateur de
    // développement fabriquait des `dev|…` : le fournisseur ne connaît pas ce
    // sujet-là. Sans reprise, la personne est DÉFINITIVEMENT injoignable — la
    // même erreur à chaque clic, et rien dans le produit pour en sortir.
    const members = new FakeMembers({ account: account("invited") });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer, new FakeIdentity(["auth0|known"]));

    const granted = await service.grant(INPUT);

    expect(granted).toEqual({ userId: "user_known", outcome: "link_reissued", mailSent: true });
    // L'adresse a servi de clé — jamais le sujet périmé.
    expect(identity.provisioned).toEqual([
      { email: "camille@halles.fr", firstName: "Claire", lastName: "" },
    ]);
    // Et le pointeur est réécrit, pour que le passage suivant n'ait rien à réparer.
    expect(members.rebound).toEqual([{ userId: "user_known", subject: "auth0|1" }]);
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });

  it("laisse remonter une VRAIE panne du fournisseur", async () => {
    // La reprise ne doit rattraper que le désaccord de sujet. Avaler une panne
    // ferait annoncer un accès ouvert sur un canal muet.
    const members = new FakeMembers({ account: account("invited") });
    const { mailer } = fakeMailer();
    const identity = new FakeIdentity([], true);

    await expect(granter(members, mailer, identity).service.grant(INPUT)).rejects.toBeInstanceOf(
      IdentityProviderUnavailableError,
    );
    // Surtout pas de seconde identité fabriquée « au cas où ».
    expect(identity.provisioned).toEqual([]);
    expect(members.rebound).toEqual([]);
  });
});

describe("GrantAccountAccess — cliente active", () => {
  it("RATTACHE sans refaire d'identité ni renvoyer de lien", async () => {
    // Le second établissement d'un restaurateur : deux identités lui donneraient
    // deux mots de passe pour une seule boîte, et un lien de mot de passe
    // laisserait croire que le sien ne marche plus.
    const members = new FakeMembers({ account: account("active") });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    const granted = await service.grant(INPUT);

    expect(granted).toEqual({ userId: "user_known", outcome: "attached", mailSent: true });
    expect(identity.provisioned).toEqual([]);
    expect(identity.reissuedFor).toEqual([]);
    expect(sent[0]?.template).toBe("customer.company-attached");
    expect(sent[0]?.carriesPasswordLink).toBe(false);
    expect(sent[0]?.subjects).toEqual([
      { type: "account", id: "user_known" },
      { type: "company", id: "cmp_1" },
    ]);
  });

  it("aligne le rôle d'un rattachement déjà en place", async () => {
    // `attach` est un upsert : ré-ouvrir un accès ne doit ni échouer ni laisser
    // un rôle périmé derrière l'écran. Le compte est un COLLÈGUE : ce test
    // réalignait autrefois le détenteur lui-même en `billing`, c'est-à-dire la
    // faille corrigée le 2026-09-14 (cf. « les refus »).
    const members = new FakeMembers({
      account: account("active"),
      owner: account("active", "user_owner"),
    });
    const { mailer } = fakeMailer();

    await granter(members, mailer).service.grant({ ...INPUT, role: "billing" });

    expect(members.attached).toEqual([
      { userId: "user_known", companyId: "cmp_1", role: "billing" },
    ]);
  });
});

describe("GrantAccountAccess — une adresse jamais prouvée", () => {
  /**
   * Régression : un compte ouvert par inscription libre à l'adresse de quelqu'un
   * d'autre, jamais vérifiée, était rattaché d'office à la société — rôle
   * d'administration compris (corrigé le 2026-09-14).
   */
  it("REFUSE de rattacher un compte actif dont l'adresse n'est pas vérifiée", async () => {
    const members = new FakeMembers({ account: account("active", "user_known", false) });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    await expect(service.grant({ ...INPUT, role: "admin" })).rejects.toBeInstanceOf(
      AccountEmailUnverifiedError,
    );
    expect(members.attached).toEqual([]);
    expect(identity.provisioned).toEqual([]);
    expect(identity.reissuedFor).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("rattache le même compte une fois l'adresse prouvée", async () => {
    const members = new FakeMembers({ account: account("active", "user_known", true) });
    const { mailer } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).resolves.toMatchObject({
      outcome: "attached",
    });
    expect(members.attached).toEqual([{ userId: "user_known", companyId: "cmp_1", role: "owner" }]);
  });

  it("renvoie un LIEN à un compte invité, même sans adresse prouvée", async () => {
    // Un `invited` n'est créé que par nous, et on n'y ouvre rien : le lien part
    // à l'adresse, seule la personne qui lit la boîte peut s'en servir.
    const members = new FakeMembers({ account: account("invited", "user_known", false) });
    const { mailer, sent } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).resolves.toMatchObject({
      outcome: "link_reissued",
    });
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });
});

describe("GrantAccountAccess — un invité, qui n'a JAMAIS eu d'identité", () => {
  it("OUVRE son identité au lieu de demander un lien pour un sujet nul", async () => {
    // C'est « le commercial ouvre un accès à quelqu'un qui a déjà commandé en
    // public » — le seul chemin que l'absence de sujet casse (plan §4.1). Sans
    // ce traitement, `issuePasswordLink(null)` ne compile même pas, et l'écrire
    // avec un repli `?? ""` réclamerait un ticket pour le sujet vide.
    const members = new FakeMembers({ account: guest() });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    const granted = await service.grant(INPUT);

    expect(granted).toEqual({ userId: "user_guest", outcome: "link_reissued", mailSent: true });
    // Jamais de lien réclamé : il n'y a aucune identité à qui en demander un.
    expect(identity.reissuedFor).toEqual([]);
    // L'adresse est la clé, et son prénom À ELLE voyage avec.
    expect(identity.provisioned).toEqual([
      { email: "camille@halles.fr", firstName: "Claire", lastName: "" },
    ]);
    // Le pointeur est écrit : au prochain passage, elle est une personne comme
    // les autres. Par le PREMIER `sub` d'une fiche (2026-10-11), qui pose
    // aussi l'instant où elle devient un compte — pas par le réalignement d'un
    // `sub` périmé, qui ne fait pas d'un compte un compte une seconde fois.
    expect(members.boundGuests).toEqual([{ userId: "user_guest", subject: "auth0|1" }]);
    expect(members.rebound).toEqual([]);
    expect(sent[0]?.carriesPasswordLink).toBe(true);
  });

  it("rattache la société au passage, comme pour un compte invité", async () => {
    const members = new FakeMembers({ account: guest() });
    const { mailer } = fakeMailer();

    await granter(members, mailer).service.grant(INPUT);

    expect(members.attached).toEqual([{ userId: "user_guest", companyId: "cmp_1", role: "owner" }]);
  });

  it("ne le REFUSE pas pour une adresse non prouvée", async () => {
    // Le piège de D1 : son statut vaut `active` et son adresse n'a jamais été
    // prouvée — il tombait donc sur `AccountEmailUnverifiedError`, c'est-à-dire
    // un refus définitif sans geste de sortie, pour la personne même que ce lot
    // existe à servir. La garde d'adresse protège le rattachement d'un compte
    // sur lequel quelqu'un peut ENTRER ; un invité n'en est pas un.
    const members = new FakeMembers({ account: guest() });
    const { mailer } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).resolves.toMatchObject({
      outcome: "link_reissued",
    });
  });

  it("refuse quand même de rétrograder le détenteur", async () => {
    // Le chemin de l'invité n'est pas une porte dérobée : il passe par les mêmes
    // gardes de rôle, et AVANT toute identité ouverte chez le fournisseur.
    const known = guest();
    const members = new FakeMembers({ account: known, owner: known });
    const { mailer } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    await expect(service.grant({ ...INPUT, role: "billing" })).rejects.toBeInstanceOf(
      HolderRoleLockedError,
    );
    expect(identity.provisioned).toEqual([]);
    expect(members.attached).toEqual([]);
  });
});

describe("GrantAccountAccess — les refus", () => {
  /**
   * Régression : ré-ouvrir l'accès à l'adresse du détenteur avec un autre rôle
   * le rétrogradait, par la branche `update` de l'upsert (corrigé le 2026-09-14).
   */
  it("REFUSE de rétrograder le détenteur, avant tout lien émis", async () => {
    const known = account("invited");
    const members = new FakeMembers({ account: known, owner: known });
    const { mailer, sent } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    await expect(service.grant({ ...INPUT, role: "billing" })).rejects.toBeInstanceOf(
      HolderRoleLockedError,
    );
    expect(members.attached).toEqual([]);
    expect(identity.reissuedFor).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("REFUSE de rouvrir l'accès d'un compte désactivé", async () => {
    // `disabled` est une décision prise sur quelqu'un : un clic sur un bouton
    // d'invitation ne la renverse pas discrètement.
    const members = new FakeMembers({ account: account("disabled") });
    const { mailer, sent } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).rejects.toBeInstanceOf(
      AccountDisabledError,
    );
    expect(members.attached).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("REFUSE un second détenteur", async () => {
    // `owner` se constate, il ne s'ajoute pas : deux détenteurs, ce serait deux
    // personnes également légitimes sans règle pour trancher.
    const members = new FakeMembers({ owner: account("active", "user_autre") });
    const { mailer } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).rejects.toBeInstanceOf(
      CompanyAlreadyHasOwnerError,
    );
    expect(members.attached).toEqual([]);
  });

  it("laisse le détenteur en place se ré-ouvrir un accès", async () => {
    // Le même : ce n'est pas un rival, c'est lui.
    const known = account("invited");
    const members = new FakeMembers({ account: known, owner: known });
    const { mailer } = fakeMailer();

    await expect(granter(members, mailer).service.grant(INPUT)).resolves.toMatchObject({
      outcome: "link_reissued",
    });
  });

  it("garde l'accès quand l'e-mail ne part pas, et le DIT", async () => {
    // L'accès est en base ; le défaire pour un canal en panne ferait perdre le
    // travail du commercial. On le signale, il renverra le lien — et ce renvoi
    // portera vraiment un lien.
    const members = new FakeMembers();
    const { mailer } = fakeMailer({ failing: true });

    const granted = await granter(members, mailer).service.grant(INPUT);

    expect(granted.mailSent).toBe(false);
    expect(members.attached).toHaveLength(1);
  });
});

describe("GrantAccountAccess — un canal à blanc ne ment pas", () => {
  it("ne dit PAS « envoyé » quand aucun fournisseur n'est branché", async () => {
    // Sans clé, le mailer rend le gabarit, le journalise et n'envoie rien : il
    // résout donc sans erreur. Répondre « envoyé » ferait attendre au client un
    // e-mail que personne n'a posté.
    const members = new FakeMembers();
    const { mailer, sent } = fakeMailer({ enabled: false });

    const granted = await granter(members, mailer).service.grant(INPUT);

    expect(granted.mailSent).toBe(false);
    // Le gabarit est quand même rendu : une erreur de gabarit doit se voir en
    // local, pas le jour où la clé arrive.
    expect(sent[0]?.template).toBe("customer.access-opened");
  });
});

describe("GrantAccountAccess — le nom d'une personne lui appartient", () => {
  it("écrit à SON prénom, pas à celui tapé par le commercial", async () => {
    // Le commercial qui note « Camille » ne doit pas renommer une cliente qui
    // s'appelle Claire dans l'e-mail qu'elle reçoit.
    const members = new FakeMembers({ account: account("active") });
    const { mailer, sent } = fakeMailer();

    await granter(members, mailer).service.grant(INPUT);

    expect(sent[0]?.greeting).toBe("Claire");
  });
});

describe("GrantAccountAccess — l'adresse passe par le value object", () => {
  it("REFUSE une adresse vide, sans rien chercher ni écrire", async () => {
    // L'adresse vide était une clé de recherche valide : `findAccountByEmail("")`
    // trouvait la personne dont la colonne e-mail est vide, qui devenait alors
    // propriétaire d'une société qui n'est pas la sienne. Le mailer refusait
    // ensuite d'écrire « à blanc » — mais le rattachement était déjà en base.
    const members = new FakeMembers({ account: account("active") });
    const { mailer, sent } = fakeMailer();

    await expect(granter(members, mailer).service.grant({ ...INPUT, email: "  " })).rejects.toThrow(
      InvalidEmailError,
    );
    expect(members.attached).toEqual([]);
    expect(members.created).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("normalise l'adresse avant d'en faire une clé", async () => {
    // Deux graphies d'une même boîte ne doivent pas donner deux identités.
    const members = new FakeMembers();
    const { mailer } = fakeMailer();
    const { service, identity } = granter(members, mailer);

    await service.grant({ ...INPUT, email: "  Camille@Halles.FR " });

    expect(identity.provisioned[0]?.email).toBe("camille@halles.fr");
    expect(members.created[0]?.email).toBe("camille@halles.fr");
  });
});

/**
 * S2b (2026-11-06) : l'envoi passe par le bloc `mail`, dont la clé
 * d'idempotence est gardée un an. Une clé stable par compte rendrait le reçu
 * du premier envoi au second clic — sans renvoyer le lien neuf. Revue de S2,
 * cas 4 (2026-11-06) : la clé est celle de l'INTENTION fabriquée par l'écran,
 * plus un identifiant tiré au hasard — un double clic en tirait deux.
 */
describe("GrantAccountAccess — la clé d'envoi", () => {
  it("suit l'intention : la même pour un double clic, une neuve pour un renvoi", async () => {
    const members = new FakeMembers({ account: account("invited") });
    const { mailer } = fakeMailer();
    const { service } = granter(members, mailer);

    await service.grant(INPUT);
    await service.grant(INPUT);
    await service.grant({ ...INPUT, intentKey: "5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f" });

    expect(mailer.keys).toEqual([
      `account.access-opened:user_known:cmp_1:${INPUT.intentKey}`,
      `account.access-opened:user_known:cmp_1:${INPUT.intentKey}`,
      "account.access-opened:user_known:cmp_1:5c1d2e3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f",
    ]);
  });

  it("ne porte ni l'adresse ni le sujet", async () => {
    const members = new FakeMembers({ account: account("invited") });
    const { mailer } = fakeMailer();
    const { service } = granter(members, mailer);

    await service.grant(INPUT);

    for (const key of mailer.keys) {
      expect(key).not.toContain(INPUT.email);
      expect(key).not.toContain("auth0|");
    }
  });
});
