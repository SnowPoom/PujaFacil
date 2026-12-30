<script lang="ts">
  import { tick } from 'svelte';

  interface Props {
    open: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
    busy?: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  const uid = $props.id();
  const titleId = `${uid}-title`;
  const messageId = `${uid}-message`;

  let {
    open,
    title,
    message,
    confirmLabel = 'Confirmar',
    cancelLabel = 'Cancelar',
    danger = false,
    busy = false,
    onConfirm,
    onCancel,
  }: Props = $props();

  let dialogEl = $state<HTMLDivElement | null>(null);
  let confirmBtnEl = $state<HTMLButtonElement | null>(null);
  let cancelBtnEl = $state<HTMLButtonElement | null>(null);
  let previousFocus: Element | null = null;

  $effect(() => {
    if (open) {
      previousFocus = document.activeElement;
      void tick().then(() => {
        if (danger) {
          cancelBtnEl?.focus();
        } else {
          confirmBtnEl?.focus();
        }
      });
      return () => {
        if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
          previousFocus.focus();
        }
        previousFocus = null;
      };
    }
    return undefined;
  });

  function onWindowKeydown(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) onCancel();
      return;
    }
    if (event.key === 'Tab' && dialogEl) {
      const focusables = dialogEl.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }

  function onOverlayClick(event: MouseEvent): void {
    if (!busy && event.target === event.currentTarget) {
      onCancel();
    }
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

{#if open}
  <div class="pf-overlay" role="presentation" onclick={onOverlayClick}>
    <div
      bind:this={dialogEl}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      class="pf-dialog"
    >
      <h2 id={titleId} class="pf-dialog__title">{title}</h2>
      <p id={messageId} class="pf-dialog__message">{message}</p>
      <div class="pf-dialog__actions">
        <button
          bind:this={cancelBtnEl}
          type="button"
          class="pf-btn-secondary"
          disabled={busy}
          onclick={onCancel}
        >
          {cancelLabel}
        </button>
        <button
          bind:this={confirmBtnEl}
          type="button"
          class={danger ? 'pf-btn-danger' : 'pf-btn'}
          disabled={busy}
          aria-busy={busy ? 'true' : undefined}
          onclick={onConfirm}
        >
          {#if busy}
            <span class="pf-spinner" aria-hidden="true"></span>
            Procesando…
          {:else}
            {confirmLabel}
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}
