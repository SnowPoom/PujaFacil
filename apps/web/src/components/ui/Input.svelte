<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props extends Omit<HTMLInputAttributes, 'id' | 'name' | 'value' | 'class' | 'required' | 'disabled'> {
    label: string;
    id?: string;
    name?: string;
    value?: string;
    error?: string;
    hint?: string;
    required?: boolean;
    disabled?: boolean;
    class?: string;
  }

  const autoId = $props.id();

  let {
    label,
    id,
    name,
    type = 'text',
    value = $bindable(''),
    error,
    hint,
    required = false,
    disabled = false,
    class: className = '',
    ...rest
  }: Props = $props();

  const inputId = $derived(id ?? name ?? autoId);
  const errorId = $derived(`${inputId}-error`);
  const hintId = $derived(`${inputId}-hint`);
  const describedBy = $derived(
    [hint ? hintId : '', error ? errorId : ''].filter(Boolean).join(' ') || undefined,
  );
  const inputClass = $derived(`pf-input${error ? ' pf-input--error' : ''} ${className}`.trim());
</script>

<div class="pf-field">
  <label for={inputId} class="pf-label">
    {label}
    {#if required}<span aria-hidden="true"> *</span>{/if}
  </label>
  <input
    id={inputId}
    {name}
    {type}
    bind:value
    {required}
    {disabled}
    class={inputClass}
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={describedBy}
    {...rest}
  />
  {#if hint}
    <p id={hintId} class="pf-hint">{hint}</p>
  {/if}
  {#if error}
    <p id={errorId} class="pf-error" role="alert">{error}</p>
  {/if}
</div>
