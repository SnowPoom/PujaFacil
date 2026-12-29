<script lang="ts">
  import PendingNotice from '../../components/PendingNotice.svelte';

  let { id }: { id: string } = $props();
</script>

<PendingNotice title="Detalle de mi artículo" owner="Leonel" milestone="L2" reference={id} />
