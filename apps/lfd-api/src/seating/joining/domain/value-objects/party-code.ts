import { isShortCode } from "../../../../platform/id/short-code.js";

/** Le code tel qu'on le tape : espaces, tirets et minuscules ne comptent pas. `null` : ce n'en est pas un. */
export function readPartyCode(typed: string): string | null {
  const code = typed.replace(/[\s-]/gu, "").toUpperCase();
  return isShortCode(code) ? code : null;
}
