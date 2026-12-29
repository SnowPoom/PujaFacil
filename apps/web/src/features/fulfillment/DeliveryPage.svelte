<script lang="ts">
  import PendingNotice from '../../components/PendingNotice.svelte';

  let { id }: { id: string } = $props();
</script>

<PendingNotice title="Entrega" owner="Antony" milestone="A6" reference={id} />
