import entries from 'chinese-lexicon/dictionary';
import { getStatistics } from 'chinese-lexicon/statistics';

/**
 * Enhanced Search implementation that mimics the original chinese-lexicon search
 * but without the dependency on the buggy etymology module.
 */
function search(term: string, entries: any[], limit = 100) {
    term = term.toLowerCase();

    const isSubstringMatch = (text: string, term: string) => text && text.toLowerCase().includes(term);
    const isWholeWordMatch = (searchOnString: string, searchText: string) => {
        if (!searchOnString) return false;
        const escaped = searchText.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        return searchOnString.match(new RegExp("\\b" + escaped + "\\b", "i")) != null;
    };

    return entries
        .filter(e =>
            e.definitions.some((d: string) => isSubstringMatch(d, term)) ||
            isSubstringMatch(e.simp, term) ||
            isSubstringMatch(e.trad, term) ||
            isSubstringMatch(e.searchablePinyin, term) ||
            isSubstringMatch(e.pinyinTones, term) ||
            isSubstringMatch(e.pinyin, term)
        )
        .map(e => {
            // Basic relevance scoring
            let relevance = 1;
            if (isWholeWordMatch(e.simp, term) || isWholeWordMatch(e.trad, term)) relevance += 20;
            if (isWholeWordMatch(e.searchablePinyin, term) || isWholeWordMatch(e.pinyinTones, term)) relevance += 15;
            e.definitions.forEach((d: string, i: number) => {
                if (isWholeWordMatch(d, term)) relevance += (10 / (i + 1));
                if (isSubstringMatch(d, term)) relevance += (1 / (i + 1));
            });
            return { ...e, relevance };
        })
        .sort((a, b) => b.relevance - a.relevance)
        .slice(0, limit);
}

// Minimal state
let collections: Record<string, any[]> = { 'Default': [] };
let currentCollection = 'Default';
let currentFilterHsk = 1;
let searchTerm = '';
let printMode: 'single' | 'double' = 'single';

function getMyCards() {
    return collections[currentCollection] || [];
}

// Helpers
function esc(s: string) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g, "&#39;");
}

function cardHtml(c: {simp: string, pinyin: string, english: string, hsk?: number, topWords?: any[]}, isDictionary: boolean, index?: number, side: 'front' | 'back' | 'both' = 'both') {
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}')" title="Add">＋</button>`
        : `<button class="card-action-btn card-delete" onclick="window.removeCard(${index})" title="Remove">✕</button>`;

    const charCount = c.simp.length;
    let fontSize = "7rem";
    if (charCount > 2) fontSize = "5rem";
    if (charCount > 4) fontSize = "3rem";

    const frontContent = `
        <div class="flashcard-front">
            <div class="hsk-badge">HSK ${c.hsk || '?'}</div>
            <div class="big-char" style="font-size: ${fontSize}">${esc(c.simp)}</div>
        </div>
    `;

    const backContent = `
        <div class="flashcard-back">
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                <div class="card-field-value pinyin-value">${esc(c.pinyin)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="card-field-value english-value">${esc(c.english)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field usage-examples" style="flex:1">
                <div class="card-field-label">Usage / Compounds</div>
                <div class="card-field-value" style="font-size: 0.75rem; font-weight: 400;">
                    ${c.topWords && c.topWords.length > 0
                        ? c.topWords.slice(0, 3).map(tw => `<div style="margin-bottom:4px"><strong>${esc(tw.word)}</strong> ${esc(tw.gloss || tw.word)}</div>`).join('')
                        : '<div style="color:#999">No examples available</div>'}
                </div>
            </div>
            <div class="card-rule" ${side === 'both' ? 'style="display:none"' : ''}></div>
            <div class="card-sigs" ${side === 'both' ? 'style="display:none"' : ''}>
                <div class="card-sig">
                    <div class="card-sig-label">Practice</div>
                    <div class="card-sig-line"></div>
                </div>
                <div class="card-sig">
                    <div class="card-sig-label">Notes</div>
                    <div class="card-sig-line"></div>
                </div>
            </div>
        </div>
    `;

    if (side === 'front' || side === 'back') {
        const content = side === 'front' ? frontContent : backContent;
        return `
        <div class="card-wrapper mode-${side}">
            <div class="card">${content}</div>
            ${isDictionary ? actionButton : (side === 'front' ? actionButton : '')}
        </div>`;
    } else {
        return `
        <div class="card-wrapper mode-both">
            <div class="card-row-inner">
                <div class="card-outer-ui"><div class="card">${frontContent}</div></div>
                <div class="card-outer-ui"><div class="card">${backContent}</div></div>
            </div>
            ${actionButton}
        </div>`;
    }
}

// Logic
function renderDictionary() {
    const grid = document.getElementById('dictionary-grid');
    const title = grid?.previousElementSibling as HTMLElement;
    if (!grid) return;
    
    const latinRegex = /[a-zA-Z]/;
    let filtered: any[] = [];

    if (searchTerm.trim()) {
        if (title) title.textContent = `Search Results: "${searchTerm}"`;
        filtered = search(searchTerm, entries, 100).filter(e => !latinRegex.test(e.simp));
    } else {
        if (title) title.textContent = `Dictionary (HSK ${currentFilterHsk})`;
        filtered = entries.filter(e => {
            const stats = getStatistics(e);
            return stats && stats.hskLevel === currentFilterHsk && !latinRegex.test(e.simp);
        }).slice(0, 50);
    }
    
    grid.innerHTML = filtered.map(e => {
        const stats = getStatistics(e);
        const topWords = (stats?.topWords || []).slice(0, 5).map(tw => {
            const entry = entries.find(x => x.simp === tw.word);
            return {
                word: tw.word,
                gloss: entry?.definitions[0] || ''
            };
        }).filter(tw => tw.word !== e.simp);

        return cardHtml({
            simp: e.simp,
            pinyin: e.pinyin,
            english: e.definitions[0] || '',
            hsk: stats?.hskLevel,
            topWords
        }, true);
    }).join('');
}

function hydrateTopWords(c: any) {
    if (c.topWords && c.topWords.length > 0 && !c.topWords[0].gloss) {
        c.topWords = c.topWords.map((tw: any) => {
            const entry = entries.find(x => x.simp === tw.word);
            return {
                word: tw.word,
                gloss: entry?.definitions[0] || ''
            };
        }).filter((tw: any) => tw.word !== c.simp);
        return true;
    }
    return false;
}

function renderMyCards() {
    const grid = document.getElementById('my-cards-grid');
    const count = document.getElementById('card-count');
    const title = grid?.previousElementSibling as HTMLElement;
    const myCards = getMyCards();

    let needsSave = false;
    myCards.forEach(c => { if (hydrateTopWords(c)) needsSave = true; });
    if (needsSave) saveState();

    if (title) title.textContent = `My Flashcards (${currentCollection})`;
    if (count) count.textContent = `${myCards.length} card${myCards.length !== 1 ? 's' : ''}`;

    updatePrintArea();
    if (!grid) return;
    
    if (myCards.length === 0) {
        grid.innerHTML = `<div class="empty-state"><h2>No flashcards added</h2><p>Click the "＋" button on a dictionary card to add it to your list.</p></div>`;
        return;
    }

    grid.innerHTML = myCards.map((c, idx) => cardHtml(c, false, idx)).join('');

    const sel = document.getElementById('collection-select') as HTMLSelectElement;
    if (sel) {
        const options = Object.keys(collections).sort().map(k => `<option value="${esc(k)}" ${k === currentCollection ? 'selected' : ''}>${esc(k)}</option>`).join('');
        if (sel.innerHTML !== options) sel.innerHTML = options;
    }
}

function updatePrintArea() {
    const printArea = document.getElementById('print-area');
    if (!printArea) return;
    const myCards = getMyCards();
    if (myCards.length === 0) { printArea.innerHTML = ""; return; }

    const padded = [...myCards];
    while (padded.length % 4 !== 0) padded.push(null);

    let html = '';
    if (printMode === 'single') {
        for (let i = 0; i < myCards.length; i += 2) {
            if (!myCards[i]) continue;
            html += '<div class="print-sheet">';
            for (let j = 0; j < 2; j++) {
                const c = myCards[i + j];
                if (c) {
                    html += `<div class="print-card-outer">${cardHtml(c, false, i+j, 'front')}</div>`;
                    html += `<div class="print-card-outer">${cardHtml(c, false, i+j, 'back')}</div>`;
                } else {
                    html += `<div class="print-card-outer empty" style="visibility:hidden"></div><div class="print-card-outer empty" style="visibility:hidden"></div>`;
                }
            }
            html += '</div>';
        }
    } else {
        for (let i = 0; i < padded.length; i += 4) {
            html += '<div class="print-sheet print-front">';
            for (let j = 0; j < 4; j++) {
                const c = padded[i + j];
                html += c ? `<div class="print-card-outer">${cardHtml(c, false, i+j, 'front')}</div>` : `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
            }
            html += '</div><div class="print-sheet print-back">';
            const mirroredIndices = [1, 0, 3, 2];
            for (const idxOffset of mirroredIndices) {
                const c = padded[i + idxOffset];
                html += c ? `<div class="print-card-outer">${cardHtml(c, false, i+idxOffset, 'back')}</div>` : `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
            }
            html += '</div>';
        }
    }
    printArea.innerHTML = html;
}

// App lifecycle
function init() {
    const saved = localStorage.getItem('chinese-flashcards-v2');
    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (parsed.collections) collections = parsed.collections;
            if (parsed.currentCollection) currentCollection = parsed.currentCollection;
        } catch(e) {}
    } else {
        // Migration from v1
        const old = localStorage.getItem('chinese-flashcards');
        if (old) {
            try {
                collections['Default'] = JSON.parse(old);
            } catch(e) {}
        }
    }
    renderDictionary();
    renderMyCards();
    setupEventListeners();
}

function saveState() {
    localStorage.setItem('chinese-flashcards-v2', JSON.stringify({
        collections,
        currentCollection
    }));
}

function setupEventListeners() {
    const si = document.getElementById('search-input') as HTMLInputElement;
    if (si) {
        let db: any;
        si.addEventListener('input', (e) => {
            clearTimeout(db);
            db = setTimeout(() => { searchTerm = (e.target as HTMLInputElement).value; renderDictionary(); }, 300);
        });
    }

    const hsk = document.getElementById('hsk-filter') as HTMLSelectElement;
    if (hsk) {
        hsk.addEventListener('change', (e) => {
            currentFilterHsk = parseInt((e.target as HTMLSelectElement).value, 10);
            searchTerm = '';
            if (si) si.value = '';
            renderDictionary();
        });
    }

    const col = document.getElementById('collection-select') as HTMLSelectElement;
    if (col) {
        col.addEventListener('change', (e) => {
            currentCollection = (e.target as HTMLSelectElement).value;
            saveState();
            renderMyCards();
        });
    }

    const mode = document.getElementById('print-mode') as HTMLSelectElement;
    if (mode) {
        mode.addEventListener('change', (e) => {
            printMode = (e.target as HTMLSelectElement).value as 'single' | 'double';
            updatePrintArea();
        });
    }

}

(window as any).addCard = (simp: string) => {
    const e = entries.find(x => x.simp === simp);
    if (e) {
        const stats = getStatistics(e);
        const topWords = (stats?.topWords || []).slice(0, 5).map(tw => {
            const entry = entries.find(x => x.simp === tw.word);
            return {
                word: tw.word,
                gloss: entry?.definitions[0] || ''
            };
        }).filter(tw => tw.word !== simp);

        if (!collections[currentCollection]) collections[currentCollection] = [];
        collections[currentCollection].push({
            simp: e.simp,
            pinyin: e.pinyin,
            english: e.definitions[0] || '',
            hsk: stats?.hskLevel,
            topWords
        });
        saveState();
        renderMyCards();
    }
};

(window as any).removeCard = (idx: number) => {
    const myCards = getMyCards();
    myCards.splice(idx, 1);
    saveState();
    renderMyCards();
};

(window as any).newCollection = () => {
    const name = prompt("Enter name for new collection:");
    if (name && name.trim()) {
        const trimmed = name.trim();
        if (!collections[trimmed]) {
            collections[trimmed] = [];
            currentCollection = trimmed;
            saveState();
            renderMyCards();
        } else {
            alert("Collection already exists.");
            currentCollection = trimmed;
            renderMyCards();
        }
    }
};

document.addEventListener('DOMContentLoaded', init);
