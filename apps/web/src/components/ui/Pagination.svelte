<script lang="ts">
  interface Props {
    page: number;
    total: number;
    pageSize: number;
    onChange: (nextPage: number) => void;
  }

  let { page, total, pageSize, onChange }: Props = $props();

  const totalPages = $derived(pageSize > 0 ? Math.max(1, Math.ceil(total / pageSize)) : 1);
</script>

{#if totalPages > 1}
  <nav class="pf-pagination" aria-label="Paginación">
    <button
      type="button"
      class="pf-btn-secondary"
      disabled={page <= 1}
      onclick={() => onChange(page - 1)}
      aria-label="Página anterior"
    >
      ← Anterior
    </button>

    <span class="pf-pagination__info" aria-live="polite">
      {page} / {totalPages}
    </span>

    <button
      type="button"
      class="pf-btn-secondary"
      disabled={page >= totalPages}
      onclick={() => onChange(page + 1)}
      aria-label="Página siguiente"
    >
      Siguiente →
    </button>
  </nav>
{/if}
