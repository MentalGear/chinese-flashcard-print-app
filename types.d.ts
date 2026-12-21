// Types for the parts of chinese-lexicon this app uses (the package has none).
declare module "chinese-lexicon/dictionary" {
    const entries: any[]
    export default entries
}
declare module "chinese-lexicon/statistics" {
    export function getStatistics(entry: any): { hskLevel: number; [key: string]: any } | undefined
}

// Functions app.ts puts on window for the onclick attributes in index.html.
interface Window {
    openCollection(name: string): void
    deleteCollection(name: string): void
    closeAddModal(): void
    closeEditModal(): void
    closeCollectionNameModal(): void
    closeConfirmModal(): void
    closeDeleteCollectionModal(): void
}
