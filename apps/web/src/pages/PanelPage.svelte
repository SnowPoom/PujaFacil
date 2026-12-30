<script lang="ts">
  import Badge from '../components/ui/Badge.svelte';
  import Card from '../components/ui/Card.svelte';
  import EmptyState from '../components/ui/EmptyState.svelte';
  import Loading from '../components/ui/Loading.svelte';
  import { session } from '../lib/auth';

  interface PanelLink {
    href: string;
    label: string;
    secondary?: boolean;
  }

  interface PanelSection {
    id: string;
    title: string;
    description: string;
    links: readonly PanelLink[];
  }

  const currentUser = $derived($session.state === 'authenticated' ? $session.user : null);

  const roleSections = $derived.by((): PanelSection[] => {
    if (!currentUser || currentUser.status !== 'ACTIVA') return [];
    const sections: PanelSection[] = [];

    if (currentUser.roles.includes('VENDEDOR')) {
      sections.push({
        id: 'vendedor',
        title: 'Vendedor',
        description: 'Registra artículos, adjunta documentación y sigue tus subastas.',
        links: [
          { href: '/mis-articulos', label: 'Mis artículos' },
          { href: '/mis-articulos/nuevo', label: 'Nuevo artículo', secondary: true },
          { href: '/mis-subastas', label: 'Mis subastas', secondary: true },
        ],
      });
    }

    if (currentUser.roles.includes('COMPRADOR')) {
      sections.push({
        id: 'comprador',
        title: 'Comprador',
        description: 'Consulta subastas activas, revisa tus ofertas y gestiona tus órdenes.',
        links: [
          { href: '/subastas', label: 'Subastas' },
          { href: '/mis-ofertas', label: 'Mis ofertas', secondary: true },
          { href: '/mis-ordenes', label: 'Mis órdenes', secondary: true },
        ],
      });
    }

    if (currentUser.roles.includes('VERIFICADOR')) {
      sections.push({
        id: 'verificador',
        title: 'Verificación',
        description: 'Revisa los artículos asignados y emite dictámenes de verificación.',
        links: [{ href: '/verificacion', label: 'Cola de verificación' }],
      });
    }

    if (currentUser.roles.includes('ADMIN_SUBASTAS')) {
      sections.push({
        id: 'admin',
        title: 'Administración de subastas',
        description: 'Supervisa usuarios, verificaciones, subastas, pagos y entregas.',
        links: [{ href: '/admin', label: 'Ir a administración' }],
      });
    }

    if (currentUser.roles.includes('AUDITOR')) {
      sections.push({
        id: 'auditoria',
        title: 'Auditoría',
        description: 'Consulta eventos de auditoría, alertas y verificaciones de evidencia.',
        links: [{ href: '/auditoria', label: 'Ver auditoría' }],
      });
    }

    sections.push({
      id: 'comunicacion',
      title: 'Comunicación y cuenta',
      description: 'Mensajería en tiempo real, avisos del sistema y datos de tu perfil.',
      links: [
        { href: '/chat', label: 'Chat', secondary: true },
        { href: '/notificaciones', label: 'Notificaciones', secondary: true },
        { href: '/perfil', label: 'Mi perfil', secondary: true },
      ],
    });

    return sections;
  });
</script>

<section aria-labelledby="panel-title">
  <header class="pf-page-header">
    <div>
      <h1 id="panel-title" class="pf-title">Panel</h1>
      {#if currentUser}
        <p class="pf-subtitle">Bienvenido, {currentUser.nombreCompleto}.</p>
      {:else}
        <p class="pf-subtitle">Centro de accesos según tu cuenta y roles.</p>
      {/if}
    </div>
    {#if currentUser}
      <Badge
        variant={currentUser.status === 'ACTIVA'
          ? 'success'
          : currentUser.status === 'PENDIENTE'
            ? 'accent'
            : 'error'}
      >
        {currentUser.status}
      </Badge>
    {/if}
  </header>

  {#if $session.state === 'loading'}
    <Loading message="Verificando sesión…" />
  {:else if $session.state === 'anonymous' || !currentUser}
    <EmptyState
      title="Inicia sesión para acceder a tu panel"
      message="Aquí verás las acciones habilitadas para tu cuenta."
    >
      <a href="/iniciar-sesion" class="pf-btn">Iniciar sesión</a>
      <a href="/registro" class="pf-btn-secondary">Registrarse</a>
      <a href="/catalogo" class="pf-btn-secondary">Explorar catálogo</a>
    </EmptyState>
  {:else if currentUser.status === 'PENDIENTE'}
    <div class="pf-stack">
      <div class="pf-alert pf-alert--warning" role="status">
        <strong>Cuenta pendiente de activación.</strong> Un administrador debe revisar y activar tu
        cuenta antes de habilitar las operaciones comerciales y el chat.
      </div>
      <Card>
        <h2 class="pf-panel-card__title">Accesos disponibles</h2>
        <p class="pf-panel-card__desc">
          Mientras tu solicitud es revisada, puedes consultar el catálogo público o revisar tu perfil.
        </p>
        <div class="pf-panel-card__links">
          <a href="/perfil" class="pf-btn">Mi perfil</a>
          <a href="/catalogo" class="pf-btn-secondary">Ver catálogo</a>
        </div>
      </Card>
    </div>
  {:else if currentUser.status !== 'ACTIVA'}
    <div class="pf-stack">
      <div class="pf-alert pf-alert--error" role="alert">
        <strong>Cuenta {currentUser.status.toLocaleLowerCase('es-EC')}.</strong> No tienes
        habilitadas las operaciones comerciales ni el chat en este momento.
      </div>
      <Card>
        <h2 class="pf-panel-card__title">Accesos disponibles</h2>
        <p class="pf-panel-card__desc">
          Consulta tu información personal o navega el catálogo público.
        </p>
        <div class="pf-panel-card__links">
          <a href="/perfil" class="pf-btn">Mi perfil</a>
          <a href="/catalogo" class="pf-btn-secondary">Ver catálogo</a>
        </div>
      </Card>
    </div>
  {:else}
    <div class="pf-grid">
      {#each roleSections as section (section.id)}
        <Card class="pf-panel-card">
          <h2 class="pf-panel-card__title">{section.title}</h2>
          <p class="pf-panel-card__desc">{section.description}</p>
          <div class="pf-panel-card__links">
            {#each section.links as link (link.href)}
              <a
                href={link.href}
                class={link.secondary ? 'pf-btn-secondary' : 'pf-btn'}
              >
                {link.label}
              </a>
            {/each}
          </div>
        </Card>
      {/each}
    </div>
  {/if}
</section>
