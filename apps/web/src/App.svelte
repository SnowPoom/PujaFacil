<script lang="ts">
  import { onMount } from 'svelte';
  import { bootstrap } from './lib/auth';
  import { matchRoute, type PageComponent, type Route } from './routes';

  let pathname = $state(window.location.pathname);
  const match = $derived(matchRoute(pathname));

  async function loadPage(route: Route): Promise<PageComponent> {
    return (await route.load()).default as PageComponent;
  }

  function onNavigate(event: MouseEvent): void {
    const link = (event.target as Element | null)?.closest('a');
    const isPlainClick = event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    if (!link || !isPlainClick || event.defaultPrevented || link.target || link.hasAttribute('download')) return;
    if (link.origin !== window.location.origin || link.pathname.startsWith('/api/')) return;
    event.preventDefault();
    window.history.pushState(null, '', link.href);
    pathname = window.location.pathname;
    window.scrollTo(0, 0);
  }

  onMount(() => {
    void bootstrap();
  });
</script>

<svelte:window onpopstate={() => (pathname = window.location.pathname)} />
<svelte:document onclick={onNavigate} />

<header class="pf-header">
  <a href="/" class="pf-header__logo" aria-label="PujaFácil — Inicio">Puja<span>Fácil</span></a>
</header>

<main class="pf-page">
  {#if match}
    {#key pathname}
      {#await loadPage(match.route)}
        <p aria-live="polite">Cargando…</p>
      {:then Page}
        <Page id={match.id} />
      {:catch}
        <p class="pf-error" role="alert">No se pudo cargar la página. Revisa tu conexión e inténtalo de nuevo.</p>
      {/await}
    {/key}
  {:else}
    <section class="pf-card">
      <h1 class="pf-title">Página no encontrada</h1>
      <a href="/">Volver al catálogo</a>
    </section>
  {/if}
</main>
