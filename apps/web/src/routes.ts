import type { Component } from 'svelte';

/** Las páginas con parámetro reciben la prop `id`; las demás la ignoran. */
export type PageComponent = Component<{ id: string }>;
type PageModule = { default: PageComponent | Component };

export interface Route {
  path: string;
  load: () => Promise<PageModule>;
}

/** Única tabla de rutas de la SPA. La administra Leonel; cada propietario crea solo su componente. */
export const routes: readonly Route[] = [
  { path: '/', load: () => import('./pages/CatalogPage.svelte') },
  { path: '/catalogo', load: () => import('./pages/CatalogPage.svelte') },
  { path: '/panel', load: () => import('./pages/PanelPage.svelte') },
  { path: '/mis-articulos', load: () => import('./features/articles/MyArticlesPage.svelte') },
  { path: '/mis-articulos/nuevo', load: () => import('./features/articles/ArticleFormPage.svelte') },
  { path: '/mis-articulos/:id', load: () => import('./features/articles/ArticleDetailPage.svelte') },
  { path: '/articulos/:id', load: () => import('./features/articles/PublicArticlePage.svelte') },
  { path: '/iniciar-sesion', load: () => import('./features/identity/LoginPage.svelte') },
  { path: '/registro', load: () => import('./features/identity/RegisterPage.svelte') },
  { path: '/recuperar-clave', load: () => import('./features/identity/ForgotPage.svelte') },
  { path: '/restablecer-clave', load: () => import('./features/identity/ResetPage.svelte') },
  { path: '/perfil', load: () => import('./features/identity/ProfilePage.svelte') },
  { path: '/admin/usuarios', load: () => import('./features/identity/UsersPage.svelte') },
  { path: '/admin/identidades', load: () => import('./features/identity/AliasesPage.svelte') },
  { path: '/verificacion', load: () => import('./features/reviews/ReviewQueuePage.svelte') },
  { path: '/verificacion/:id', load: () => import('./features/reviews/ReviewDetailPage.svelte') },
  { path: '/admin/verificaciones', load: () => import('./features/reviews/AssignReviewPage.svelte') },
  { path: '/subastas', load: () => import('./features/auctions/AuctionsPage.svelte') },
  { path: '/subastas/:id', load: () => import('./features/auctions/AuctionDetailPage.svelte') },
  { path: '/mis-subastas', load: () => import('./features/auctions/MyAuctionsPage.svelte') },
  { path: '/admin/subastas', load: () => import('./features/auctions/AdminAuctionsPage.svelte') },
  { path: '/admin', load: () => import('./features/auctions/AdminPage.svelte') },
  { path: '/mis-ofertas', load: () => import('./features/auctions/MyBidsPage.svelte') },
  { path: '/ordenes/:id', load: () => import('./features/orders/OrderPage.svelte') },
  { path: '/mis-ordenes', load: () => import('./features/orders/OrdersPage.svelte') },
  { path: '/admin/pagos', load: () => import('./features/orders/AdminPaymentsPage.svelte') },
  { path: '/entregas/:id', load: () => import('./features/fulfillment/DeliveryPage.svelte') },
  { path: '/admin/entregas', load: () => import('./features/fulfillment/AdminDeliveriesPage.svelte') },
  { path: '/reportes', load: () => import('./features/reports/ReportsPage.svelte') },
  { path: '/chat', load: () => import('./features/messaging/ChatPage.svelte') },
  { path: '/notificaciones', load: () => import('./features/messaging/NotificationsPage.svelte') },
  { path: '/auditoria', load: () => import('./features/audit/AuditPage.svelte') },
];

export interface RouteMatch {
  route: Route;
  id: string;
}

/** Busca la ruta exacta. Las estáticas tienen prioridad sobre las que llevan `:id`. */
export function matchRoute(pathname: string): RouteMatch | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const exact = routes.find((route) => route.path === path);
  if (exact) return { route: exact, id: '' };

  for (const route of routes) {
    if (!route.path.endsWith('/:id')) continue;
    const prefix = route.path.slice(0, -':id'.length);
    const id = path.startsWith(prefix) ? path.slice(prefix.length) : '';
    if (!id || id.includes('/')) continue;
    try {
      return { route, id: decodeURIComponent(id) };
    } catch {
      return null;
    }
  }
  return null;
}
