<script lang="ts">
  import type { Snippet } from 'svelte';

  export type BadgeVariant = 'neutral' | 'success' | 'error' | 'accent' | 'warning' | 'info';

  interface Props {
    variant?: BadgeVariant;
    class?: string;
    children: Snippet;
  }

  let { variant = 'neutral', class: className = '', children }: Props = $props();

  const variantClass: Record<BadgeVariant, string> = {
    neutral: 'pf-badge pf-badge--neutral',
    success: 'pf-badge pf-badge--success',
    error: 'pf-badge pf-badge--error',
    accent: 'pf-badge pf-badge--accent',
    warning: 'pf-badge pf-badge--warning',
    info: 'pf-badge pf-badge--info',
  };
</script>

<span class={`${variantClass[variant]} ${className}`.trim()}>
  {@render children()}
</span>
