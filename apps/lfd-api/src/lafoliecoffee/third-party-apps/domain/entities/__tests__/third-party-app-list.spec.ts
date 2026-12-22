import {
  ThirdPartyAppArchivedError,
  ThirdPartyAppNameTakenError,
  ThirdPartyAppNotArchivedError,
  ThirdPartyAppNotFoundError,
} from "../../errors/third-party-app-errors.js";
import type { ThirdPartyAppState } from "../third-party-app.js";
import { ThirdPartyAppList } from "../third-party-app-list.js";

const AT = new Date("2026-12-18T10:00:00.000Z");

function state(id: string, name: string, archivedAt: Date | null = null): ThirdPartyAppState {
  return { id, name, archivedAt, createdAt: AT, createdByStaffId: "staff_1" };
}

function list(...states: readonly ThirdPartyAppState[]): ThirdPartyAppList {
  return ThirdPartyAppList.rehydrate(states);
}

const ADD = { createdAt: AT, createdByStaffId: "staff_2" };

describe("ThirdPartyAppList", () => {
  it("ajoute une application rognée, proposée, et ne touche qu'elle", () => {
    const apps = list(state("a1", "Deliveroo"));

    const added = apps.add({ id: "a2", name: " Uber Eats ", ...ADD });

    expect(added.toState()).toEqual({ id: "a2", name: "Uber Eats", archivedAt: null, ...ADD });
    expect(apps.touched().map((app) => app.id)).toEqual(["a2"]);
  });

  it("🔴 refuse deux noms égaux sans casse ni espaces", () => {
    const apps = list(state("a1", "Uber Eats"));

    expect(() => apps.add({ id: "a2", name: "  uber EATS", ...ADD })).toThrow(
      ThirdPartyAppNameTakenError,
    );
    expect(apps.touched()).toEqual([]);
  });

  it("refuse le nom d'une archivée, en disant de la désarchiver", () => {
    const apps = list(state("a1", "Uber Eats", AT));

    expect(() => apps.add({ id: "a2", name: "Uber Eats", ...ADD })).toThrow(/désarchivez-la/u);
  });

  it("renomme, y compris en changeant la seule casse de son propre nom", () => {
    const apps = list(state("a1", "uber eats"), state("a2", "Deliveroo"));

    apps.rename("a1", "Uber Eats");

    expect(apps.touched()[0]?.name.value).toBe("Uber Eats");
    expect(() => apps.rename("a1", "deliveroo")).toThrow(ThirdPartyAppNameTakenError);
  });

  it("archive, refuse de renommer ou d'archiver une archivée, puis désarchive", () => {
    const apps = list(state("a1", "Uber Eats"));
    const later = new Date(AT.getTime() + 1000);

    apps.archive("a1", later);
    expect(apps.touched()[0]?.toState().archivedAt).toEqual(later);
    expect(() => apps.rename("a1", "Uber")).toThrow(ThirdPartyAppArchivedError);
    expect(() => apps.archive("a1", later)).toThrow(ThirdPartyAppArchivedError);

    apps.unarchive("a1");
    expect(apps.touched()[0]?.archived).toBe(false);
    expect(() => apps.unarchive("a1")).toThrow(ThirdPartyAppNotArchivedError);
  });

  it("refuse une application inconnue", () => {
    expect(() => list().archive("absente", AT)).toThrow(ThirdPartyAppNotFoundError);
  });
});
