<script lang="ts">
	import CollectionGrid from '$lib/components/CollectionGrid.svelte'
	import { data } from '$lib/store.svelte'
</script>

<section id="start-view" class="view-section">
	<h2 class="section-title">My Collections</h2>
	<CollectionGrid collections={data.collections} isArchive={false} />
</section>
