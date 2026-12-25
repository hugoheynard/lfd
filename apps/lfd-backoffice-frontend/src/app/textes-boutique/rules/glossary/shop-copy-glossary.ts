import { GLOSSARY_A_B } from './glossary-a-b';
import { GLOSSARY_C } from './glossary-c';
import { GLOSSARY_D_H } from './glossary-d-h';
import { GLOSSARY_GIFTS } from './glossary-gifts';
import { GLOSSARY_OPERATION_PAGE } from './glossary-operation-page';
import { GLOSSARY_I_L } from './glossary-i-l';
import { GLOSSARY_INVOICES } from './glossary-invoices';
import { GLOSSARY_EXTERNAL_ORDER_NUMBER } from './glossary-external-order-number';
import { GLOSSARY_PUBLIC_BUYER } from './glossary-public-buyer';
import { GLOSSARY_MARKETING_CONSENT } from './glossary-marketing-consent';
import { GLOSSARY_M_O } from './glossary-m-o';
import { GLOSSARY_ORDER_CANCEL } from './glossary-order-cancel';
import { GLOSSARY_ORDER_REVISION } from './glossary-order-revision';
import { GLOSSARY_ORDERS_SUMMARY } from './glossary-orders-summary';
import { GLOSSARY_P } from './glossary-p';
import { GLOSSARY_PAY_LINK } from './glossary-pay-link';
import { GLOSSARY_PLANNER } from './glossary-planner';
import { GLOSSARY_RECURRING_BASKETS } from './glossary-recurring-baskets';
import { GLOSSARY_Q_R } from './glossary-q-r';
import { GLOSSARY_S } from './glossary-s';
import { GLOSSARY_SITE_MENU } from './glossary-site-menu';
import { GLOSSARY_T_W } from './glossary-t-w';

/**
 * Le glossaire des segments de clé : ce que chaque texte de la boutique EST,
 * en français, et non la traduction de son identifiant. Découpé par initiale
 * pour rester lisible ; la spec `copy-labels.spec.ts` exige que tout segment
 * du manifeste y figure (ou parmi les rôles génériques de `copy-labels.ts`).
 */
export const SHOP_COPY_GLOSSARY: Readonly<Record<string, string>> = {
  ...GLOSSARY_PAY_LINK,
  ...GLOSSARY_PLANNER,
  ...GLOSSARY_RECURRING_BASKETS,
  ...GLOSSARY_ORDER_CANCEL,
  ...GLOSSARY_ORDER_REVISION,
  ...GLOSSARY_ORDERS_SUMMARY,
  ...GLOSSARY_INVOICES,
  ...GLOSSARY_PUBLIC_BUYER,
  ...GLOSSARY_EXTERNAL_ORDER_NUMBER,
  ...GLOSSARY_MARKETING_CONSENT,
  ...GLOSSARY_SITE_MENU,
  ...GLOSSARY_A_B,
  ...GLOSSARY_C,
  ...GLOSSARY_D_H,
  ...GLOSSARY_GIFTS,
  ...GLOSSARY_OPERATION_PAGE,
  ...GLOSSARY_I_L,
  ...GLOSSARY_M_O,
  ...GLOSSARY_P,
  ...GLOSSARY_Q_R,
  ...GLOSSARY_S,
  ...GLOSSARY_T_W,
};
