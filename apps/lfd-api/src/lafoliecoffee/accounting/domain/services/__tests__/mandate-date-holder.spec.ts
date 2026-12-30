import {
  DOWNLOADS_RECORDED_SINCE,
  mandateDateHolderOf,
  type MandateFileTrace,
} from "../mandate-date-holder.js";

const RECENT = new Date(DOWNLOADS_RECORDED_SINCE.getTime() + 1);
const OLD = new Date(DOWNLOADS_RECORDED_SINCE.getTime() - 1);

function file(over: Partial<MandateFileTrace> = {}): MandateFileTrace {
  return {
    kind: "batch",
    createdAt: RECENT,
    withdrawn: false,
    concluded: false,
    lastDownloadedAt: null,
    ...over,
  };
}

describe("mandateDateHolderOf — la banque connaît-elle déjà ce mandat ?", () => {
  it("dans aucun fichier : la date est libre", () => {
    expect(mandateDateHolderOf([], false)).toBeNull();
  });

  it("un fichier en préparation la retient, et dit lequel", () => {
    expect(mandateDateHolderOf([file()], false)).toBe("open_batch");
    expect(mandateDateHolderOf([file({ kind: "export" })], false)).toBe("open_export");
  });

  it("retiré sans avoir été téléchargé : la date est libre", () => {
    expect(mandateDateHolderOf([file({ withdrawn: true })], false)).toBeNull();
  });

  it("🔴 téléchargé vaut envoyé, même annulé ensuite", () => {
    const downloaded = file({ withdrawn: true, lastDownloadedAt: RECENT });
    expect(mandateDateHolderOf([downloaded], false)).toBe("sent");
  });

  it("déposé, importé ou rejeté : envoyé", () => {
    expect(mandateDateHolderOf([file({ concluded: true })], false)).toBe("sent");
  });

  it("d'avant l'enregistrement des téléchargements : dans le doute, envoyé", () => {
    expect(mandateDateHolderOf([file({ createdAt: OLD, withdrawn: true })], false)).toBe("sent");
  });

  it("« envoyé » l'emporte sur un fichier en préparation : annuler n'y changerait rien", () => {
    expect(mandateDateHolderOf([file(), file({ concluded: true })], false)).toBe("sent");
  });

  it("un prélèvement d'essai suffit", () => {
    expect(mandateDateHolderOf([], true)).toBe("sent");
  });
});
