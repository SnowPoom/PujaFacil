<script lang="ts">
  /** Aviso visible mientras el propietario implementa la página. No simula datos. */
  let {
    title,
    owner,
    milestone,
    reference = '',
  }: { title: string; owner: string; milestone: string; reference?: string } = $props();
</script>

<section class="pf-card" aria-labelledby="pending-title">
  <h1 id="pending-title" class="pf-title">{title}</h1>
  <p><span class="pf-badge">Pendiente · {milestone}</span></p>
  <p>Esta pantalla la implementa {owner} en el hito {milestone}.</p>
  {#if reference}
    <p>Referencia: {reference}</p>
  {/if}
  <a href="/">Volver al catálogo</a>
</section>
