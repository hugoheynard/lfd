import { describe, expect, it } from "vitest";

import { isClosedSurface } from "../closed-surfaces";
import { API_PREFIXES, resolveTarget, ZONE_HOSTNAME } from "../routes";

const HOSTS = [ZONE_HOSTNAME, "lfd-gateway.lafoliedouce.workers.dev", "folie-events.com"];
/** Comme la passerelle le reçoit : l'URL est lue avant le routage. */
const targetOf = (host: string, path: string) =>
  resolveTarget(host, new URL(`https://${host}${API_PREFIXES.lfd}${path}`).pathname);

describe("Folie Event, fermé au public", () => {
  it.each([
    "/folie-event/public/events",
    "/folie-event/public/events/soiree/registrations",
    "/folie-event/door/open",
    "/folie-event/une-adresse-de-demain",
    "/folie-event",
    "/folie-event/",
    "/Folie-Event/PUBLIC/events",
    "/%66olie-event/%70ublic/events",
    "/folie-event%2Fpublic/events",
    "/folie-event%5cpublic/events",
    "/folie-event/%zz/events",
    "/folie-event/administration",
    "/folie-event/admin/../public/events",
    "/folie-event/admin/%2e%2e/public/events",
    "/admin/../folie-event/door/open",
  ])("« %s » ne répond sur aucune adresse", (path) => {
    for (const host of HOSTS) {
      expect(targetOf(host, path)).toBeUndefined();
    }
  });

  it.each(["/folie-event/admin", "/folie-event/admin/events", "/folie-event/admin/tickets/42"])(
    "l'équipe garde « %s »",
    (path) => {
      expect(targetOf(ZONE_HOSTNAME, path)).toEqual({ kind: "backend", backend: "lfd", path });
    },
  );

  it.each([
    "/shop/catalogue",
    "/folie-shop/admin/products",
    "/folie-events/x",
    "/admin/folie-event",
    "/admin/companies/42",
    "/mail/unsubscribe/a%zz",
  ])("ne touche pas « %s »", (path) => {
    expect(isClosedSurface(path)).toBe(false);
    expect(targetOf(ZONE_HOSTNAME, path)).toEqual({ kind: "backend", backend: "lfd", path });
  });
});
