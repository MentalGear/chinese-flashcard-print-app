<script lang="ts">
	import CollectionGrid from '$lib/components/CollectionGrid.svelte'
	import { data } from '$lib/store.svelte'
</script>

<section id="archive-view" class="view-section">
	<h2 class="section-title">Archived Collections</h2>
	<CollectionGrid collections={data.archivedCollections} isArchive={true} />
</section>
