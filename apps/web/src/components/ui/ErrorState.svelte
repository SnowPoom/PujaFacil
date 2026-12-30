<script lang="ts">
  import Button from './Button.svelte';

  interface Props {
    title?: string;
    message: string;
    retryLabel?: string;
    onRetry?: () => void;
    class?: string;
  }

  let {
    title = 'No se pudo completar la operación',
    message,
    retryLabel = 'Reintentar',
    onRetry,
    class: className = '',
  }: Props = $props();
</script>

<div class={`pf-error-state ${className}`.trim()} role="alert">
  <p class="pf-error-state__title">{title}</p>
  <p class="pf-error-state__message">{message}</p>
  {#if onRetry}
    <Button variant="secondary" onclick={onRetry}>{retryLabel}</Button>
  {/if}
</div>
