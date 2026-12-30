<script lang="ts">
  import { onMount } from 'svelte';
  import Footer from './components/layout/Footer.svelte';
  import Header from './components/layout/Header.svelte';
  import ErrorState from './components/ui/ErrorState.svelte';
  import Loading from './components/ui/Loading.svelte';
  import { bootstrap } from './lib/auth';
  import { matchRoute, type PageComponent, type Route } from './routes';

  let pathname = $state(window.location.pathname);
  let retryCount = $state(0);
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
    retryCount = 0;
    window.scrollTo(0, 0);
  }

  onMount(() => {
    void bootstrap();
  });
</script>

<svelte:window onpopstate={() => (pathname = window.location.pathname)} />
<svelte:document onclick={onNavigate} />

<div class="pf-shell">
  <Header {pathname} />

  <main class="pf-page">
    {#if match}
      {#key `${pathname}:${retryCount}`}
        {#await loadPage(match.route)}
          <Loading message="Cargando…" />
        {:then Page}
          <Page id={match.id} />
        {:catch}
          <ErrorState
            title="No se pudo cargar la página"
            message="No se pudo cargar la página. Revisa tu conexión e inténtalo de nuevo."
            onRetry={() => (retryCount += 1)}
          />
        {/await}
      {/key}
    {:else}
      <section class="pf-card">
        <h1 class="pf-title">Página no encontrada</h1>
        <a href="/">Volver al catálogo</a>
      </section>
    {/if}
  </main>

  <Footer />
</div>
