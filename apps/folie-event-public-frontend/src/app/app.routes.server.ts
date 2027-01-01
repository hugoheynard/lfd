import { RenderMode, type ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Server },
  { path: 'evenements/:slug', renderMode: RenderMode.Server },
  { path: 'achat', renderMode: RenderMode.Server },
  { path: 'billets', renderMode: RenderMode.Server },
  { path: 'billets/recevoir', renderMode: RenderMode.Server },
  { path: 'billets/invitation', renderMode: RenderMode.Server },
  { path: 'billets/retrouver', renderMode: RenderMode.Server },
  { path: 'invitation', renderMode: RenderMode.Server },
  { path: 'convive', renderMode: RenderMode.Server },
  { path: 'cgu', renderMode: RenderMode.Server },
  { path: 'confidentialite', renderMode: RenderMode.Server },
  { path: 'mentions-legales', renderMode: RenderMode.Server },
  { path: 'textes/:versionId', renderMode: RenderMode.Server },
  { path: '**', renderMode: RenderMode.Server, status: 404 },
];
