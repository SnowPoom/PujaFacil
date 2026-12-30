<script lang="ts">
  import type { ArticleStatus } from '@pf/contracts';
  import { onMount } from 'svelte';
  import Badge from '../../components/ui/Badge.svelte';
  import Button from '../../components/ui/Button.svelte';
  import Card from '../../components/ui/Card.svelte';
  import ErrorState from '../../components/ui/ErrorState.svelte';
  import Input from '../../components/ui/Input.svelte';
  import Loading from '../../components/ui/Loading.svelte';
  import { api, ApiError } from '../../lib/api';
  import {
    ARTICLE_STATUS_LABELS,
    articleStatusVariant,
    hasArticleFormErrors,
    isArticleEditable,
    trimArticleForm,
    validateArticleForm,
    type ArticleFormErrors,
    type ArticlePrivate,
  } from './validation';

  interface Props {
    id?: string;
  }

  let { id = '' }: Props = $props();

  const isEditMode = $derived(Boolean(id));

  let title = $state('');
  let description = $state('');
  let category = $state('');
  let condition = $state('');
  let provenance = $state('');
  let initialPrice = $state('');

  let version = $state<number | null>(null);
  let currentStatus = $state<ArticleStatus | null>(null);
  let savedArticleId = $state('');

  let loadingArticle = $state(false);
  let loadError = $state('');
  let submitting = $state(false);
  let submitError = $state('');
  let successMessage = $state('');
  let errors = $state<ArticleFormErrors>({});

  const editingBlocked = $derived(
    isEditMode && currentStatus !== null && !isArticleEditable(currentStatus),
  );

  function errorMessageFor(err: unknown): string {
    if (err instanceof ApiError) {
      if (err.status === 409) {
        return 'El artículo fue modificado por otra operación. Actualiza y vuelve a intentar.';
      }
      return err.message;
    }
    return 'No se pudo guardar el artículo. Inténtalo de nuevo.';
  }

  async function loadArticle(): Promise<void> {
    if (!id) return;
    loadingArticle = true;
    loadError = '';
    try {
      const article = await api<ArticlePrivate>(
        `/api/commercial/articles/${encodeURIComponent(id)}`,
      );
      title = article.title;
      description = article.description;
      category = article.category;
      condition = article.condition;
      provenance = article.provenance;
      initialPrice = article.initialPrice;
      version = article.version;
      currentStatus = article.status;
      savedArticleId = article.id;
    } catch (err) {
      loadError =
        err instanceof ApiError
          ? err.message
          : 'No se pudo cargar el artículo para editar.';
    } finally {
      loadingArticle = false;
    }
  }

  async function handleSubmit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (submitting || editingBlocked) return;

    submitError = '';
    successMessage = '';

    const rawValues = { title, description, category, condition, provenance, initialPrice };
    const nextErrors = validateArticleForm(rawValues);
    errors = nextErrors;
    if (hasArticleFormErrors(nextErrors)) {
      return;
    }

    const clean = trimArticleForm(rawValues);
    submitting = true;

    try {
      if (isEditMode) {
        const updated = await api<ArticlePrivate>(
          `/api/commercial/articles/${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            body: { ...clean, version: version ?? 1 },
          },
        );
        version = updated.version;
        currentStatus = updated.status;
        savedArticleId = updated.id;
        successMessage = 'Cambios guardados correctamente.';
      } else {
        const created = await api<ArticlePrivate>('/api/commercial/articles', {
          method: 'POST',
          body: clean,
        });
        savedArticleId = created.id;
        currentStatus = created.status;
        version = created.version;
        successMessage =
          'Borrador creado correctamente. Ya puedes abrir el detalle para adjuntar fotografías y certificado.';
      }
    } catch (err) {
      submitError = errorMessageFor(err);
    } finally {
      submitting = false;
    }
  }

  onMount(() => {
    if (id) {
      void loadArticle();
    }
  });
</script>

<section aria-labelledby="article-form-title">
  <header class="pf-page-header">
    <div>
      <h1 id="article-form-title" class="pf-title">
        {isEditMode ? 'Editar artículo' : 'Nuevo artículo'}
      </h1>
      <p class="pf-subtitle">
        Completa la ficha del lote antes de enviarlo a verificación.
      </p>
    </div>
    <div class="pf-actions-row">
      {#if currentStatus}
        <Badge variant={articleStatusVariant(currentStatus)}>
          {ARTICLE_STATUS_LABELS[currentStatus]}
        </Badge>
      {/if}
      <a href="/mis-articulos" class="pf-btn-secondary">Volver a mis artículos</a>
    </div>
  </header>

  {#if loadingArticle}
    <Loading message="Cargando artículo…" />
  {:else if loadError}
    <ErrorState
      title="No se pudo cargar el artículo"
      message={loadError}
      onRetry={() => void loadArticle()}
    />
  {:else}
    <div class="pf-stack pf-stack--lg">
      {#if editingBlocked && currentStatus}
        <div class="pf-alert pf-alert--warning" role="status">
          Este artículo se encuentra en estado <strong>{ARTICLE_STATUS_LABELS[currentStatus]}</strong>.
          Solo se pueden editar artículos en estado Borrador o Requiere correcciones.
        </div>
      {/if}

      {#if submitError}
        <div class="pf-alert pf-alert--error" role="alert">{submitError}</div>
      {/if}

      {#if successMessage}
        <div class="pf-alert pf-alert--success" role="status">
          <p>{successMessage}</p>
          <div class="pf-actions-row">
            {#if savedArticleId}
              <a href={`/mis-articulos/${encodeURIComponent(savedArticleId)}`} class="pf-btn-secondary">
                Ver artículo
              </a>
            {/if}
            <a href="/mis-articulos" class="pf-btn-secondary">Ir a mis artículos</a>
          </div>
        </div>
      {/if}

      <Card>
        <form class="pf-stack" onsubmit={(event) => void handleSubmit(event)} novalidate>
          <Input
            label="Título"
            name="title"
            required
            disabled={submitting || editingBlocked}
            hint="Entre 5 y 100 caracteres."
            error={errors.title}
            bind:value={title}
          />

          <div class="pf-field">
            <label for="article-description" class="pf-label">
              Descripción <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="article-description"
              name="description"
              rows="5"
              required
              disabled={submitting || editingBlocked}
              class={['pf-input pf-textarea', errors.description && 'pf-input--error']}
              aria-invalid={errors.description ? 'true' : undefined}
              aria-describedby={errors.description ? 'article-description-error' : 'article-description-hint'}
              bind:value={description}
            ></textarea>
            <p id="article-description-hint" class="pf-hint">Entre 20 y 2000 caracteres.</p>
            {#if errors.description}
              <p id="article-description-error" class="pf-error" role="alert">
                {errors.description}
              </p>
            {/if}
          </div>

          <div class="pf-form-grid">
            <Input
              label="Categoría"
              name="category"
              required
              disabled={submitting || editingBlocked}
              hint="Entre 2 y 60 caracteres."
              error={errors.category}
              bind:value={category}
            />

            <Input
              label="Condición"
              name="condition"
              required
              disabled={submitting || editingBlocked}
              hint="Entre 3 y 80 caracteres."
              error={errors.condition}
              bind:value={condition}
            />
          </div>

          <div class="pf-field">
            <label for="article-provenance" class="pf-label">
              Procedencia <span aria-hidden="true">*</span>
            </label>
            <textarea
              id="article-provenance"
              name="provenance"
              rows="3"
              required
              disabled={submitting || editingBlocked}
              class={['pf-input pf-textarea', errors.provenance && 'pf-input--error']}
              aria-invalid={errors.provenance ? 'true' : undefined}
              aria-describedby={errors.provenance ? 'article-provenance-error' : 'article-provenance-hint'}
              bind:value={provenance}
            ></textarea>
            <p id="article-provenance-hint" class="pf-hint">Entre 10 y 1000 caracteres.</p>
            {#if errors.provenance}
              <p id="article-provenance-error" class="pf-error" role="alert">
                {errors.provenance}
              </p>
            {/if}
          </div>

          <Input
            label="Precio inicial (USD)"
            name="initialPrice"
            inputmode="decimal"
            placeholder="150.00"
            required
            disabled={submitting || editingBlocked}
            hint="Importe positivo con exactamente dos decimales (ej. 150.00)."
            error={errors.initialPrice}
            bind:value={initialPrice}
          />

          <div class="pf-actions-row">
            <Button type="submit" loading={submitting} disabled={editingBlocked}>
              {isEditMode ? 'Guardar cambios' : 'Guardar borrador'}
            </Button>
            <a href="/mis-articulos" class="pf-btn-secondary">Cancelar</a>
          </div>
        </form>
      </Card>

      <Card>
        <h2 class="pf-panel-card__title">Fotografías y certificado</h2>
        <p class="pf-muted">
          Formatos admitidos: fotografías JPEG, PNG o WebP (hasta 10 MiB cada una) y certificado PDF
          opcional (hasta 20 MiB).
        </p>
        {#if !isEditMode}
          <div class="pf-alert pf-alert--info" role="note">
            Primero guarda el borrador del artículo. Una vez creado, podrás adjuntar las fotografías
            y el certificado desde la vista de detalle.
          </div>
        {:else}
          <p class="pf-muted">
            Administra los archivos adjuntos de este lote en su ficha de detalle.
          </p>
          <a href={`/mis-articulos/${encodeURIComponent(id)}`} class="pf-btn-secondary">
            Ir al detalle del artículo
          </a>
        {/if}
      </Card>
    </div>
  {/if}
</section>
