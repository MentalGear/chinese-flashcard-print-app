import { allEntries } from 'chinese-lexicon';
// Look for entries that might have more data
const withMore = allEntries.filter(e => e.simp.length > 1 && e.statistics?.hskLevel > 0).slice(0, 10);
console.log(JSON.stringify(withMore, null, 2));
