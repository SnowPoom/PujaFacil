<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';

  export type ButtonVariant = 'primary' | 'secondary' | 'danger';

  interface Props extends Omit<HTMLButtonAttributes, 'type' | 'disabled' | 'class' | 'children'> {
    variant?: ButtonVariant;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
    loading?: boolean;
    class?: string;
    children: Snippet;
  }

  let {
    variant = 'primary',
    type = 'button',
    disabled = false,
    loading = false,
    class: className = '',
    children,
    ...rest
  }: Props = $props();

  const variantClass: Record<ButtonVariant, string> = {
    primary: 'pf-btn',
    secondary: 'pf-btn-secondary',
    danger: 'pf-btn-danger',
  };

  const buttonClass = $derived(`${variantClass[variant]} ${className}`.trim());
  const isDisabled = $derived(disabled || loading);
</script>

<button
  {type}
  disabled={isDisabled}
  aria-busy={loading ? 'true' : undefined}
  class={buttonClass}
  {...rest}
>
  {#if loading}
    <span class="pf-spinner" aria-hidden="true"></span>
  {/if}
  {@render children()}
</button>
