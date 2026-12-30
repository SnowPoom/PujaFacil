<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    caption?: string;
    class?: string;
    children: Snippet;
  }

  let { caption, class: className = '', children }: Props = $props();
</script>

<div class="pf-table-wrap">
  <table class={`pf-table ${className}`.trim()}>
    {#if caption}
      <caption class="pf-sr-only">{caption}</caption>
    {/if}
    {@render children()}
  </table>
</div>
