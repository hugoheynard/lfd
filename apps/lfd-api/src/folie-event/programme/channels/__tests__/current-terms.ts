import { TermsInForce } from "../terms-in-force.js";

/** Les versions en vigueur, réglables par le test ; les CGU ne sont pas publiées au départ. */
export class CurrentTerms extends TermsInForce {
  sales: string | null = "cgv-1";
  use: string | null = null;
  salesTermsOf(): Promise<string | null> {
    return Promise.resolve(this.sales);
  }
  termsOfUse(): Promise<string | null> {
    return Promise.resolve(this.use);
  }
}
