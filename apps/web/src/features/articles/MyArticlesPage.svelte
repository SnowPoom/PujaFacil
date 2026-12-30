<script lang="ts">
  import type { ArticleStatus, Paginated } from '@pf/contracts';
  import { onDestroy } from 'svelte';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import Badge from '../../components/ui/Badge.svelte';
  import Button from '../../components/ui/Button.svelte';
  import Card from '../../components/ui/Card.svelte';
  import EmptyState from '../../components/ui/EmptyState.svelte';
  import ErrorState from '../../components/ui/ErrorState.svelte';
  import Input from '../../components/ui/Input.svelte';
  import Loading from '../../components/ui/Loading.svelte';
  import Pagination from '../../components/ui/Pagination.svelte';
  import Table from '../../components/ui/Table.svelte';
  import { api, ApiError } from '../../lib/api';
  import { session } from '../../lib/auth';
  import {
    ARTICLE_ALL_STATUSES,
    ARTICLE_STATUS_LABELS,
    articleStatusVariant,
    type ArticlePrivate,
  } from './validation';

  const PAGE_SIZE = 10;

  let q = $state('');
  let status = $state<'' | ArticleStatus>('');
  let page = $state(1);

  let items = $state<ArticlePrivate[]>([]);
  let total = $state(0);
  let loading = $state(false);
  let errorMessage = $state('');
  let loadedForUserId = $state('');

  let activeController: AbortController | null = null;

  const canManageArticles = $derived(
    $session.state === 'authenticated' &&
      $session.user.status === 'ACTIVA' &&
      $session.user.roles.includes('VENDEDOR'),
  );

  const hasFilters = $derived(Boolean(q.trim() || status));

  function buildQuery(targetPage: number): string {
    const params = new SvelteURLSearchParams();
    params.set('page', String(targetPage));
    params.set('pageSize', String(PAGE_SIZE));
    if (q.trim()) params.set('q', q.trim());
    if (status) params.set('status', status);
    return `/api/commercial/articles?${params.toString()}`;
  }

  async function loadArticles(targetPage = page): Promise<void> {
    if (!canManageArticles) return;
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    loading = true;
    errorMessage = '';

    try {
      const data = await api<Paginated<ArticlePrivate>>(buildQuery(targetPage), {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      items = data.items;
      total = data.total;
      page = data.page;
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof ApiError && err.code === 'ABORTED') return;
      items = [];
      total = 0;
      errorMessage =
        err instanceof ApiError
          ? err.message
          : 'No se pudieron cargar tus artículos. Inténtalo de nuevo.';
    } finally {
      if (!controller.signal.aborted) {
        loading = false;
      }
    }
  }

  $effect(() => {
    if ($session.state === 'authenticated' && canManageArticles) {
      if (loadedForUserId !== $session.user.id) {
        loadedForUserId = $session.user.id;
        void loadArticles(1);
      }
    } else {
      loadedForUserId = '';
    }
  });

  function onSearchSubmit(event: SubmitEvent): void {
    event.preventDefault();
    page = 1;
    void loadArticles(1);
  }

  function onClearFilters(): void {
    q = '';
    status = '';
    page = 1;
    void loadArticles(1);
  }

  function onPageChange(nextPage: number): void {
    page = nextPage;
    void loadArticles(nextPage);
  }

  onDestroy(() => {
    activeController?.abort();
  });
</script>

<section aria-labelledby="my-articles-title">
  <header class="pf-page-header">
    <div>
      <h1 id="my-articles-title" class="pf-title">Mis artículos</h1>
      <p class="pf-subtitle">Gestiona tus borradores, revisiones y lotes aprobados.</p>
    </div>
    {#if canManageArticles}
      <a href="/mis-articulos/nuevo" class="pf-btn">+ Nuevo artículo</a>
    {/if}
  </header>

  {#if $session.state === 'loading'}
    <Loading message="Verificando sesión…" />
  {:else if $session.state === 'anonymous'}
    <EmptyState
      title="Inicia sesión para ver tus artículos"
      message="Esta sección requiere una cuenta activa con rol de vendedor."
    >
      <a href="/iniciar-sesion" class="pf-btn">Iniciar sesión</a>
      <a href="/catalogo" class="pf-btn-secondary">Ir al catálogo</a>
    </EmptyState>
  {:else if !canManageArticles}
    <EmptyState
      title="Acceso restringido"
      message="Necesitas una cuenta activa con rol VENDEDOR para administrar artículos."
      actionLabel="Volver al panel"
      actionHref="/panel"
    />
  {:else}
    <Card class="pf-field">
      <form
        class="pf-filter-bar pf-filter-bar--compact"
        onsubmit={onSearchSubmit}
        aria-label="Filtros de mis artículos"
      >
        <Input
          label="Buscar"
          name="my-articles-q"
          placeholder="Título o descripción…"
          bind:value={q}
        />

        <div class="pf-field">
          <label for="my-articles-status" class="pf-label">Estado</label>
          <select id="my-articles-status" class="pf-input" bind:value={status}>
            <option value="">Todos los estados</option>
            {#each ARTICLE_ALL_STATUSES as st (st)}
              <option value={st}>{ARTICLE_STATUS_LABELS[st]}</option>
            {/each}
          </select>
        </div>

        <div class="pf-actions-row">
          <Button type="submit">Filtrar</Button>
          {#if hasFilters}
            <Button variant="secondary" onclick={onClearFilters}>Limpiar</Button>
          {/if}
        </div>
      </form>
    </Card>

    {#if loading}
      <Loading message="Cargando tus artículos…" />
    {:else if errorMessage}
      <ErrorState
        title="No se pudieron cargar tus artículos"
        message={errorMessage}
        onRetry={() => void loadArticles(page)}
      />
    {:else if items.length === 0}
      <EmptyState
        title="Sin artículos registrados"
        message={hasFilters
          ? 'No hay artículos que coincidan con los filtros seleccionados.'
          : 'Crea tu primer borrador para enviarlo a verificación.'}
        actionLabel={hasFilters ? 'Limpiar filtros' : 'Crear artículo'}
        actionHref={hasFilters ? undefined : '/mis-articulos/nuevo'}
        onAction={hasFilters ? onClearFilters : undefined}
      />
    {:else}
      <Table caption="Listado de mis artículos">
        <thead>
          <tr>
            <th>Título</th>
            <th>Categoría</th>
            <th>Precio inicial</th>
            <th>Estado</th>
            <th>Versión</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {#each items as article (article.id)}
            <tr>
              <td>{article.title}</td>
              <td>{article.category}</td>
              <td class="pf-price-cell">${article.initialPrice} USD</td>
              <td>
                <Badge variant={articleStatusVariant(article.status)}>
                  {ARTICLE_STATUS_LABELS[article.status]}
                </Badge>
              </td>
              <td>v{article.version}</td>
              <td>
                <a href={`/mis-articulos/${encodeURIComponent(article.id)}`}>Ver</a>
              </td>
            </tr>
          {/each}
        </tbody>
      </Table>

      <Pagination {page} {total} pageSize={PAGE_SIZE} onChange={onPageChange} />
    {/if}
  {/if}
</section>
