import {
  staffPermission,
  type AgentReadView,
  type StaffPermission,
  type StaffResource,
} from "@lfd/backoffice-contracts";
import { RequestMethod, type Type } from "@nestjs/common";
import {
  HEADERS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from "@nestjs/common/constants.js";
import { RouteParamtypes } from "@nestjs/common/enums/route-paramtypes.enum.js";
import { MetadataScanner, Reflector } from "@nestjs/core";

import {
  ADMIN_PERMISSION_KEY,
  ADMIN_RESOURCE_KEY,
  ADMIN_SELF_KEY,
} from "../auth/admin-surface.keys.js";
import { ZodQuery } from "../shared/http/zod-body.pipe.js";
import { AGENT_READ_KEY } from "./agent-read.decorator.js";
import { NOT_FOR_AGENT_KEY } from "./not-for-agent.decorator.js";

/** Un contrôleur, et le préfixe que son module lui donne (`RouterModule`). */
export interface MountedController {
  readonly controller: Type;
  readonly prefix: string;
}

interface RouteArgument {
  readonly kind: number;
  readonly pipes: readonly unknown[];
}

/** Une méthode de contrôleur, telle que `Reflector` la lit. */
type Handler = Parameters<typeof Reflect.apply>[0];

const reflector = new Reflector();
const scanner = new MetadataScanner();

/**
 * **Les lectures de l'équipe, décrites par les contrôleurs eux-mêmes.**
 *
 * Tout se lit sur ce que Nest exécute — chemins, droits, et le schéma que
 * `ZodQuery` applique. Rien n'est recopié ni généré : l'annuaire ne peut pas
 * dire autre chose que le code en service.
 *
 * Écartées : les routes hors de l'équipe, celles qui portent `@NotForAgent`, et
 * les fichiers.
 */
export function describeAgentReads(mounted: readonly MountedController[]): AgentReadView[] {
  return mounted
    .flatMap(({ controller, prefix }) => readsOf(controller, prefix))
    .sort((left, right) => left.path.localeCompare(right.path));
}

function readsOf(controller: Type, prefix: string): AgentReadView[] {
  const prototype: unknown = controller.prototype;
  if (typeof prototype !== "object" || prototype === null) {
    return [];
  }
  return scanner.getAllMethodNames(prototype).flatMap((name) => {
    const method: unknown = Reflect.get(prototype, name);
    return typeof method === "function" ? readOf(controller, prefix, name, method) : [];
  });
}

function readOf(
  controller: Type,
  prefix: string,
  name: string,
  method: Handler,
): readonly AgentReadView[] {
  const permissions = permissionsOf(controller, method);
  const args = argumentsOf(controller, name);
  if (
    Reflect.getMetadata(METHOD_METADATA, method) !== RequestMethod.GET ||
    permissions === null ||
    Reflect.hasMetadata(NOT_FOR_AGENT_KEY, method) ||
    servesFile(method, args)
  ) {
    return [];
  }
  const description: unknown = Reflect.getMetadata(AGENT_READ_KEY, method);
  const pipe = args
    .filter(({ kind }) => kind === Number(RouteParamtypes.QUERY))
    .flatMap(({ pipes }) => pipes)
    .find((candidate) => candidate instanceof ZodQuery);
  return pathsOf(controller).flatMap((base) =>
    pathsOf(method).map((path) => ({
      path: joined(prefix, base, path),
      handler: `${controller.name}.${name}`,
      description: typeof description === "string" ? description : "",
      permissions,
      filters: pipe?.describe() ?? null,
    })),
  );
}

/**
 * Le droit que `StaffAccessGuard` exigera d'une lecture ; `null` hors de
 * l'équipe. Le garde reste le seul juge : s'y tromper ici montrerait une route
 * en trop ou en moins, jamais une donnée.
 */
function permissionsOf(controller: Type, method: Handler): readonly StaffPermission[] | null {
  const targets = [method, controller];
  const explicit = reflector.getAllAndOverride<readonly StaffPermission[] | undefined>(
    ADMIN_PERMISSION_KEY,
    targets,
  );
  if (explicit !== undefined) {
    return explicit;
  }
  if (reflector.getAllAndOverride<boolean | undefined>(ADMIN_SELF_KEY, targets) === true) {
    return [];
  }
  const resources = reflector.getAllAndOverride<readonly StaffResource[] | undefined>(
    ADMIN_RESOURCE_KEY,
    targets,
  );
  return resources?.map((resource) => staffPermission(resource, "read")) ?? null;
}

/** Une route qui écrit elle-même la réponse (`@Res`) ou en fixe le type rend un fichier. */
function servesFile(method: Handler, args: readonly RouteArgument[]): boolean {
  const headers: unknown = Reflect.getMetadata(HEADERS_METADATA, method);
  return (
    args.some(({ kind }) => kind === Number(RouteParamtypes.RESPONSE)) ||
    (Array.isArray(headers) &&
      headers.some(
        (header: { readonly name?: unknown }) =>
          String(header.name).toLowerCase() === "content-type",
      ))
  );
}

/** Nest range les arguments d'une route sous `"<nature>:<rang>"`. */
function argumentsOf(controller: Type, name: string): readonly RouteArgument[] {
  const raw: unknown = Reflect.getMetadata(ROUTE_ARGS_METADATA, controller, name);
  if (typeof raw !== "object" || raw === null) {
    return [];
  }
  return Object.entries(raw).map(([key, value]: [string, unknown]) => ({
    kind: Number(key.split(":")[0]),
    pipes:
      typeof value === "object" && value !== null && "pipes" in value && Array.isArray(value.pipes)
        ? value.pipes
        : [],
  }));
}

function pathsOf(target: Handler | Type): readonly string[] {
  const path: unknown = Reflect.getMetadata(PATH_METADATA, target);
  return (Array.isArray(path) ? path : [path]).map((value) =>
    typeof value === "string" ? value : "",
  );
}

/** `/a/b`, quelles que soient les barres posées sur chaque morceau. */
function joined(...parts: readonly string[]): string {
  return `/${parts
    .flatMap((part) => part.split("/"))
    .filter(Boolean)
    .join("/")}`;
}
