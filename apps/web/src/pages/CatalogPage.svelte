<script lang="ts">
  import type { ArticleStatus, Paginated } from '@pf/contracts';
  import { onDestroy, onMount } from 'svelte';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import Badge from '../components/ui/Badge.svelte';
  import Button from '../components/ui/Button.svelte';
  import Card from '../components/ui/Card.svelte';
  import EmptyState from '../components/ui/EmptyState.svelte';
  import ErrorState from '../components/ui/ErrorState.svelte';
  import Input from '../components/ui/Input.svelte';
  import Loading from '../components/ui/Loading.svelte';
  import Pagination from '../components/ui/Pagination.svelte';
  import {
    ARTICLE_PUBLIC_STATUSES,
    ARTICLE_STATUS_LABELS,
    articleStatusVariant,
    type ArticlePublic,
  } from '../features/articles/validation';
  import { api, ApiError } from '../lib/api';

  const PAGE_SIZE = 12;

  let q = $state('');
  let category = $state('');
  let status = $state<'' | ArticleStatus>('');
  let page = $state(1);

  let items = $state<ArticlePublic[]>([]);
  let total = $state(0);
  let loading = $state(true);
  let errorMessage = $state('');

  let activeController: AbortController | null = null;

  const hasFilters = $derived(Boolean(q.trim() || category.trim() || status));

  function buildQuery(targetPage: number): string {
    const params = new SvelteURLSearchParams();
    params.set('page', String(targetPage));
    params.set('pageSize', String(PAGE_SIZE));
    if (q.trim()) params.set('q', q.trim());
    if (category.trim()) params.set('category', category.trim());
    if (status) params.set('status', status);
    return `/api/commercial/public/articles?${params.toString()}`;
  }

  async function loadCatalog(targetPage = page): Promise<void> {
    activeController?.abort();
    const controller = new AbortController();
    activeController = controller;

    loading = true;
    errorMessage = '';

    try {
      const data = await api<Paginated<ArticlePublic>>(buildQuery(targetPage), {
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
          : 'No se pudo cargar el catálogo. Inténtalo de nuevo.';
    } finally {
      if (!controller.signal.aborted) {
        loading = false;
      }
    }
  }

  function onSearchSubmit(event: SubmitEvent): void {
    event.preventDefault();
    page = 1;
    void loadCatalog(1);
  }

  function onClearFilters(): void {
    q = '';
    category = '';
    status = '';
    page = 1;
    void loadCatalog(1);
  }

  function onPageChange(nextPage: number): void {
    page = nextPage;
    void loadCatalog(nextPage);
  }

  onMount(() => {
    void loadCatalog(1);
  });

  onDestroy(() => {
    activeController?.abort();
  });
</script>

<section aria-labelledby="catalog-title">
  <header class="pf-page-header">
    <div>
      <h1 id="catalog-title" class="pf-title">Catálogo de artículos</h1>
      <p class="pf-subtitle">
        Explora los lotes aprobados y en subasta de Casa de Subastas Áurea.
      </p>
    </div>
  </header>

  <Card class="pf-field">
    <form class="pf-filter-bar" onsubmit={onSearchSubmit} aria-label="Filtros del catálogo">
      <Input
        label="Buscar"
        name="catalog-q"
        placeholder="Título, descripción o procedencia…"
        bind:value={q}
      />

      <Input
        label="Categoría"
        name="catalog-category"
        placeholder="Ej. Relojería"
        bind:value={category}
      />

      <div class="pf-field">
        <label for="catalog-status" class="pf-label">Estado</label>
        <select id="catalog-status" class="pf-input" bind:value={status}>
          <option value="">Todos los públicos</option>
          {#each ARTICLE_PUBLIC_STATUSES as st (st)}
            <option value={st}>{ARTICLE_STATUS_LABELS[st]}</option>
          {/each}
        </select>
      </div>

      <div class="pf-actions-row">
        <Button type="submit">Buscar</Button>
        {#if hasFilters}
          <Button variant="secondary" onclick={onClearFilters}>Limpiar</Button>
        {/if}
      </div>
    </form>
  </Card>

  {#if loading}
    <Loading message="Cargando catálogo…" />
  {:else if errorMessage}
    <ErrorState
      title="No se pudo cargar el catálogo"
      message={errorMessage}
      onRetry={() => void loadCatalog(page)}
    />
  {:else if items.length === 0}
    <EmptyState
      title="No hay artículos disponibles"
      message={hasFilters
        ? 'No se encontraron lotes que coincidan con los filtros aplicados.'
        : 'Todavía no hay lotes publicados en el catálogo.'}
      actionLabel={hasFilters ? 'Limpiar filtros' : undefined}
      onAction={hasFilters ? onClearFilters : undefined}
    />
  {:else}
    <p class="pf-muted" aria-live="polite">
      {total === 1 ? '1 artículo encontrado' : `${total} artículos encontrados`}
    </p>

    <div class="pf-grid">
      {#each items as article (article.id)}
        <article class="pf-card pf-article-card">
          <div class="pf-article-card__media">
            {#if article.photos[0]?.url}
              <img
                src={article.photos[0].url}
                alt={article.title}
                loading="lazy"
                class="pf-article-card__img"
              />
            {:else}
              <div
                class="pf-article-card__placeholder"
                role="img"
                aria-label={`Sin fotografía disponible para ${article.title}`}
              >
                Sin fotografía
              </div>
            {/if}
          </div>

          <div>
            <Badge variant={articleStatusVariant(article.status)}>
              {ARTICLE_STATUS_LABELS[article.status]}
            </Badge>
          </div>

          <h2 class="pf-article-card__title">{article.title}</h2>
          <p class="pf-article-card__meta">
            {article.category} · {article.condition}
          </p>
          <p class="pf-article-card__price">${article.initialPrice} USD</p>

          <div class="pf-article-card__footer">
            <a
              href={`/articulos/${encodeURIComponent(article.id)}`}
              class="pf-btn-secondary"
            >
              Ver detalle
            </a>
          </div>
        </article>
      {/each}
    </div>

    <Pagination {page} {total} pageSize={PAGE_SIZE} onChange={onPageChange} />
  {/if}
</section>
