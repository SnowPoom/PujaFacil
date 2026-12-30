<script lang="ts">
  interface Props {
    message?: string;
    class?: string;
  }

  let { message = 'Cargando…', class: className = '' }: Props = $props();
</script>

<div class={`pf-loading ${className}`.trim()} role="status" aria-live="polite">
  <span class="pf-spinner" aria-hidden="true"></span>
  <span>{message}</span>
</div>
