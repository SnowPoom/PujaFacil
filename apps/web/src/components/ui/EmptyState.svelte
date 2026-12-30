<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from './Button.svelte';

  interface Props {
    title: string;
    message?: string;
    actionLabel?: string;
    actionHref?: string;
    onAction?: () => void;
    class?: string;
    children?: Snippet;
  }

  let {
    title,
    message,
    actionLabel,
    actionHref,
    onAction,
    class: className = '',
    children,
  }: Props = $props();
</script>

<section class={`pf-empty ${className}`.trim()}>
  <h2 class="pf-empty__title">{title}</h2>
  {#if message}
    <p class="pf-empty__message">{message}</p>
  {/if}
  {#if actionLabel && (actionHref || onAction)}
    <div class="pf-empty__actions">
      {#if actionHref}
        <a href={actionHref} class="pf-btn-secondary">{actionLabel}</a>
      {:else if onAction}
        <Button variant="secondary" onclick={onAction}>{actionLabel}</Button>
      {/if}
    </div>
  {:else if children}
    <div class="pf-empty__actions">
      {@render children()}
    </div>
  {/if}
</section>
