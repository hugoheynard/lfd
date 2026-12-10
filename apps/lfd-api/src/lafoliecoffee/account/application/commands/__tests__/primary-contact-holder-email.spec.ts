import { inertStaffContactPorts } from "./carried-activation-doubles.js";
import { DirectUnitOfWork } from "../../../../../platform/database/__tests__/direct-unit-of-work.js";
import { RecordingPublisher } from "../../../../../platform/events/__tests__/recording-publisher.js";
import {
  HolderEmailChangedByMemberError,
  HolderEmailChangeRequiresTransferError,
} from "../../../domain/errors/holder-transfer-errors.js";
import { UpdatePrimaryContactCommand } from "../contact-commands.js";
import { UpdatePrimaryContactByStaffCommand } from "../update-primary-contact-by-staff.command.js";
import { UpdatePrimaryContactByStaffHandler } from "../update-primary-contact-by-staff.handler.js";
import { UpdatePrimaryContactHandler } from "../update-primary-contact.handler.js";
import { FixedHolderAccountEmail } from "./holder-account-email-doubles.js";
import { InMemoryCompanies, OwnerMembership } from "./member-acts-doubles.js";
import { silentGestures } from "./site-gesture-doubles.js";

/**
 * Les deux « Modifier le détenteur » lisent l'adresse du COMPTE détenteur et
 * la passent à l'agrégat : un refus n'écrit rien et ne journalise rien.
 */

/** Le compte détenteur ; la fiche témoin dit `camille@pqmarais.fr`. */
const ACCOUNT_EMAIL = "camille.r@pqmarais.fr";
const DETAILS = {
  firstName: "Camille",
  lastName: "Rousseau",
  fonction: "Gérante",
  phone: "06 11 22 33 44",
};

function build(holderEmail: string | null) {
  const companies = new InMemoryCompanies();
  const events = new RecordingPublisher();
  const holder = new FixedHolderAccountEmail(holderEmail);
  const byStaff = new UpdatePrimaryContactByStaffHandler(
    companies,
    events,
    new DirectUnitOfWork(),
    silentGestures(),
    holder,
    ...inertStaffContactPorts(),
  );
  const byMember = new UpdatePrimaryContactHandler(
    new OwnerMembership(),
    companies,
    events,
    new DirectUnitOfWork(),
    silentGestures(),
    holder,
  );
  return { companies, events, holder, byStaff, byMember };
}

describe("« Modifier le détenteur » ne déplace pas son adresse de connexion", () => {
  it("staff : une autre adresse est refusée, rien n'est écrit ni journalisé", async () => {
    const b = build(ACCOUNT_EMAIL);
    await expect(
      b.byStaff.execute(
        new UpdatePrimaryContactByStaffCommand("c1", "staff_1", {
          ...DETAILS,
          email: "autre@pqmarais.fr",
        }),
      ),
    ).rejects.toThrow(HolderEmailChangeRequiresTransferError);
    expect(b.holder.asked).toEqual(["c1"]);
    expect(b.companies.saved).toHaveLength(0);
    expect(b.events.traced).toHaveLength(0);
  });

  it("client : le refus renvoie à « Mes informations », rien n'est écrit", async () => {
    const b = build(ACCOUNT_EMAIL);
    await expect(
      b.byMember.execute(
        new UpdatePrimaryContactCommand("u1", "c1", { ...DETAILS, email: "autre@pqmarais.fr" }),
      ),
    ).rejects.toThrow(HolderEmailChangedByMemberError);
    expect(b.companies.saved).toHaveLength(0);
  });

  it("fiche divergente : renvoyer l'adresse du compte, à la casse près, est accepté", async () => {
    const b = build(ACCOUNT_EMAIL);
    await b.byStaff.execute(
      new UpdatePrimaryContactByStaffCommand("c1", "staff_1", {
        ...DETAILS,
        email: " Camille.R@PQmarais.fr",
      }),
    );
    expect(b.companies.saved).toHaveLength(1);
    expect(b.companies.saved[0]?.contact?.email.value).toBe(ACCOUNT_EMAIL);
  });

  it("sans compte détenteur, l'adresse reste éditable", async () => {
    const b = build(null);
    await b.byMember.execute(
      new UpdatePrimaryContactCommand("u1", "c1", { ...DETAILS, email: "autre@pqmarais.fr" }),
    );
    expect(b.companies.saved).toHaveLength(1);
  });
});
