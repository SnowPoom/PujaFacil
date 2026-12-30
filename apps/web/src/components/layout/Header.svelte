<script lang="ts">
  import type { Role, UserStatus } from '@pf/contracts';
  import { logout, session } from '../../lib/auth';
  import Badge, { type BadgeVariant } from '../ui/Badge.svelte';

  interface NavItem {
    href: string;
    label: string;
  }

  interface RoleNavItem extends NavItem {
    role: Role;
  }

  interface Props {
    pathname: string;
  }

  let { pathname }: Props = $props();

  const PUBLIC_NAV: readonly NavItem[] = [
    { href: '/catalogo', label: 'Catálogo' },
    { href: '/subastas', label: 'Subastas' },
  ];

  const GUEST_NAV: readonly NavItem[] = [
    { href: '/iniciar-sesion', label: 'Iniciar sesión' },
    { href: '/registro', label: 'Registrarse' },
  ];

  const ROLE_NAV: readonly RoleNavItem[] = [
    { role: 'VENDEDOR', href: '/mis-articulos', label: 'Mis artículos' },
    { role: 'COMPRADOR', href: '/mis-ofertas', label: 'Mis ofertas' },
    { role: 'COMPRADOR', href: '/mis-ordenes', label: 'Mis órdenes' },
    { role: 'VERIFICADOR', href: '/verificacion', label: 'Verificación' },
    { role: 'ADMIN_SUBASTAS', href: '/admin', label: 'Administración' },
    { role: 'AUDITOR', href: '/auditoria', label: 'Auditoría' },
  ];

  const ACTIVE_COMM_NAV: readonly NavItem[] = [
    { href: '/chat', label: 'Chat' },
    { href: '/notificaciones', label: 'Notificaciones' },
  ];

  const MOBILE_MENU_ID = 'pf-mobile-menu';

  let menuOpen = $state(false);
  let logoutBusy = $state(false);
  let logoutError = $state('');
  let hamburgerEl = $state<HTMLButtonElement | null>(null);
  let trackedPath = $state('');

  const currentUser = $derived($session.state === 'authenticated' ? $session.user : null);

  const authNavItems = $derived.by((): NavItem[] => {
    if (!currentUser) return [];
    const items: NavItem[] = [{ href: '/panel', label: 'Panel' }];
    if (currentUser.status === 'ACTIVA') {
      for (const entry of ROLE_NAV) {
        if (currentUser.roles.includes(entry.role) && !items.some((item) => item.href === entry.href)) {
          items.push({ href: entry.href, label: entry.label });
        }
      }
      for (const entry of ACTIVE_COMM_NAV) {
        if (!items.some((item) => item.href === entry.href)) {
          items.push(entry);
        }
      }
    }
    items.push({ href: '/perfil', label: 'Mi perfil' });
    return items;
  });

  function badgeVariant(status: UserStatus): BadgeVariant {
    if (status === 'ACTIVA') return 'success';
    if (status === 'PENDIENTE') return 'accent';
    return 'error';
  }

  function isActive(href: string): boolean {
    if (href === '/catalogo') {
      return pathname === '/' || pathname === '/catalogo' || pathname.startsWith('/catalogo/');
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function closeMenu(returnFocus = false): void {
    menuOpen = false;
    if (returnFocus) {
      hamburgerEl?.focus();
    }
  }

  function onWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && menuOpen) {
      event.preventDefault();
      closeMenu(true);
    }
  }

  $effect(() => {
    if (pathname !== trackedPath) {
      trackedPath = pathname;
      menuOpen = false;
      logoutError = '';
    }
  });

  async function handleLogout(): Promise<void> {
    if (logoutBusy) return;
    logoutBusy = true;
    logoutError = '';
    try {
      await logout();
      closeMenu();
    } catch (err) {
      logoutError = err instanceof Error ? err.message : 'No se pudo cerrar la sesión.';
    } finally {
      logoutBusy = false;
    }
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<header class="pf-header">
  <div class="pf-header__inner">
    <a href="/" class="pf-header__logo" aria-label="PujaFácil — Inicio" onclick={() => closeMenu()}>
      Puja<span>Fácil</span>
    </a>

    <nav class="pf-header__nav" aria-label="Navegación principal">
      {#each PUBLIC_NAV as item (item.href)}
        <a
          href={item.href}
          class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
          aria-current={isActive(item.href) ? 'page' : undefined}
        >
          {item.label}
        </a>
      {/each}

      <span class="pf-header__divider" aria-hidden="true"></span>

      {#if currentUser}
        {#each authNavItems as item (item.href)}
          <a
            href={item.href}
            class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.label}
          </a>
        {/each}
      {:else}
        {#each GUEST_NAV as item (item.href)}
          <a
            href={item.href}
            class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.label}
          </a>
        {/each}
      {/if}
    </nav>

    {#if currentUser}
      <div class="pf-header__user">
        {#if currentUser.status !== 'ACTIVA'}
          <Badge variant={badgeVariant(currentUser.status)}>{currentUser.status}</Badge>
        {/if}
        <span class="pf-header__username" title={currentUser.nombreCompleto}>
          {currentUser.nombreCompleto}
        </span>
        <button
          type="button"
          class="pf-btn-secondary pf-header__logout"
          disabled={logoutBusy}
          onclick={() => void handleLogout()}
        >
          {logoutBusy ? 'Saliendo…' : 'Cerrar sesión'}
        </button>
      </div>
    {/if}

    <button
      bind:this={hamburgerEl}
      type="button"
      class={['pf-header__hamburger', menuOpen && 'pf-header__hamburger--open']}
      aria-label={menuOpen ? 'Cerrar menú' : 'Abrir menú'}
      aria-expanded={menuOpen}
      aria-controls={MOBILE_MENU_ID}
      onclick={() => (menuOpen = !menuOpen)}
    >
      <span class="pf-header__bar" aria-hidden="true"></span>
      <span class="pf-header__bar" aria-hidden="true"></span>
      <span class="pf-header__bar" aria-hidden="true"></span>
    </button>
  </div>

  {#if logoutError}
    <p class="pf-header__error" role="alert">{logoutError}</p>
  {/if}

  {#if menuOpen}
    <div id={MOBILE_MENU_ID} class="pf-header__mobile-menu">
      <nav class="pf-header__mobile-inner" aria-label="Navegación móvil">
        {#each PUBLIC_NAV as item (item.href)}
          <a
            href={item.href}
            class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
            aria-current={isActive(item.href) ? 'page' : undefined}
            onclick={() => closeMenu()}
          >
            {item.label}
          </a>
        {/each}

        <div class="pf-header__mobile-section">
          {#if currentUser}
            {#each authNavItems as item (item.href)}
              <a
                href={item.href}
                class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
                aria-current={isActive(item.href) ? 'page' : undefined}
                onclick={() => closeMenu()}
              >
                {item.label}
              </a>
            {/each}

            <div class="pf-header__mobile-section">
              <div class="pf-header__mobile-user">
                <span class="pf-header__username" title={currentUser.nombreCompleto}>
                  {currentUser.nombreCompleto}
                </span>
                {#if currentUser.status !== 'ACTIVA'}
                  <Badge variant={badgeVariant(currentUser.status)}>{currentUser.status}</Badge>
                {/if}
              </div>
              <button
                type="button"
                class="pf-btn-secondary pf-header__logout"
                disabled={logoutBusy}
                onclick={() => void handleLogout()}
              >
                {logoutBusy ? 'Saliendo…' : 'Cerrar sesión'}
              </button>
            </div>
          {:else}
            {#each GUEST_NAV as item (item.href)}
              <a
                href={item.href}
                class={['pf-header__link', isActive(item.href) && 'pf-header__link--active']}
                aria-current={isActive(item.href) ? 'page' : undefined}
                onclick={() => closeMenu()}
              >
                {item.label}
              </a>
            {/each}
          {/if}
        </div>
      </nav>
    </div>
  {/if}
</header>
