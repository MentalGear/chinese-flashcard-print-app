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

    const results = entries
        .filter(e =>
            e.definitions.some((d: string) => isSubstringMatch(d, term)) ||
            isSubstringMatch(e.simp, term) ||
            isSubstringMatch(e.trad, term) ||
            isSubstringMatch(e.searchablePinyin, term) ||
            isSubstringMatch(e.pinyinTones, term) ||
            isSubstringMatch(e.pinyin, term)
        )
        .map(e => {
            // Search Relevance
            let relevance = 0;
            if (e.simp.toLowerCase() === term || e.trad.toLowerCase() === term) relevance += 500;
            if (isWholeWordMatch(e.simp, term) || isWholeWordMatch(e.trad, term)) relevance += 200;
            if (isWholeWordMatch(e.searchablePinyin, term) || isWholeWordMatch(e.pinyinTones, term)) relevance += 100;

            e.definitions.forEach((d: string, i: number) => {
                const dLow = d.toLowerCase();
                if (dLow === term) relevance += 300 / (i + 1);
                else if (isWholeWordMatch(d, term)) relevance += 50 / (i + 1);
                else if (isSubstringMatch(d, term)) relevance += 10 / (i + 1);
            });

            // Boost for commonality (statistics)
            const stats = getStatistics(e);
            const commonality = (7 - (stats?.hskLevel || 7)) * 10 + Math.log10((stats?.movieWordCount || 0) + 1) * 5;

            // Penalty for length (prefer shorter words)
            const lengthPenalty = e.simp.length * 15;

            return { ...e, score: (relevance + commonality) - lengthPenalty };
        })
        .sort((a, b) => b.score - a.score);

    return results.slice(0, limit);
}

// Minimal state
let collections: Record<string, any[]> = {};
let currentCollection = '';
let currentFilterHsk: number | 'all' = 'all';
let searchTerm = '';
let printMode: 'single' | 'double' = 'single';
let currentView: 'start' | 'collection' = 'start';

function getMyCards() {
    return currentCollection ? (collections[currentCollection] || []) : [];
}

// Helpers
function esc(s: string) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g, "&#39;");
}

function cardHtml(c: {simp: string, pinyin: string, english: string, hsk?: number}, isDictionary: boolean, index?: number, side: 'front' | 'back' | 'both' = 'both') {
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}')" title="Add">＋</button>`
        : `<button class="card-action-btn card-delete" onclick="window.removeCard(${index})" title="Remove">✕</button>`;

    const charCount = c.simp.length;
    let fontSize = "7.5rem";
    if (charCount > 2) fontSize = "5.5rem";
    if (charCount > 4) fontSize = "3.5rem";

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
                <div class="card-field-value pinyin-value" style="font-size: 1.6rem">${esc(c.pinyin)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="card-field-value english-value" style="font-size: 1.3rem">${esc(c.english)}</div>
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
        // UI Single Card Combined View
        return `
        <div class="card-wrapper mode-both">
            <div class="card ui-card-combined">
                <div class="hsk-badge">HSK ${c.hsk || '?'}</div>
                <div class="big-char-ui" style="font-size: calc(${fontSize} * 0.8)">${esc(c.simp)}</div>
                <div class="card-rule"></div>
                <div class="card-field">
                    <div class="card-field-label">Pinyin</div>
                    <div class="card-field-value" style="font-size: 1.4rem; color: var(--primary)">${esc(c.pinyin)}</div>
                </div>
                <div class="card-field">
                    <div class="card-field-label">English</div>
                    <div class="card-field-value" style="font-size: 1.2rem; font-style: italic">${esc(c.english)}</div>
                </div>
                ${actionButton}
            </div>
        </div>`;
    }
}

// Logic
function renderDictionary() {
    const list = document.getElementById('dictionary-list');
    const banner = document.getElementById('search-banner-container');
    const scrollContainer = document.getElementById('modal-body-scroll');
    if (!list) return;
    
    const latinRegex = /[a-zA-Z]/;
    let filtered: any[] = [];

    if (searchTerm.trim()) {
        filtered = search(searchTerm, entries, 100).filter(e => {
            if (latinRegex.test(e.simp)) return false;
            if (currentFilterHsk === 'all') return true;
            const stats = getStatistics(e);
            return stats && stats.hskLevel === currentFilterHsk;
        });
        if (banner) banner.innerHTML = `<div class="search-banner">${filtered.length} Search Results found for "${esc(searchTerm)}"</div>`;
    } else {
        filtered = entries.filter(e => {
            if (currentFilterHsk === 'all') return !latinRegex.test(e.simp);
            const stats = getStatistics(e);
            return stats && stats.hskLevel === currentFilterHsk && !latinRegex.test(e.simp);
        }).slice(0, 100);
        if (banner) banner.innerHTML = '';
    }

    if (scrollContainer) scrollContainer.scrollTop = 0;
    
    const myCards = getMyCards();
    list.innerHTML = filtered.map(e => {
        const stats = getStatistics(e);
        const inCollection = myCards.some(x => x.simp === e.simp);
        return `
        <div class="dict-item ${inCollection ? 'in-collection' : ''}" onclick="window.toggleCard('${esc(e.simp)}', this)">
            <div class="dict-item-char">${esc(e.simp)}</div>
            <div class="dict-item-details">
                <div class="dict-item-pinyin">${esc(e.pinyin)}</div>
                <div class="dict-item-english">${esc(e.definitions[0])}</div>
            </div>
            <div class="dict-item-hsk">HSK ${stats?.hskLevel || '?'}</div>
            <div class="dict-item-add">${inCollection ? '－' : '＋'}</div>
        </div>`;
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

function renderCollections() {
    const grid = document.getElementById('collections-grid');
    if (!grid) return;

    const keys = Object.keys(collections).sort();
    let html = keys.map(k => `
        <div class="collection-card" onclick="window.openCollection('${esc(k)}')">
            <div class="collection-card-title">${esc(k)}</div>
            <div class="collection-card-count">${collections[k].length} cards</div>
        </div>
    `).join('');

    html += `
        <div class="collection-card dashed" onclick="window.newCollection()">
            <div class="collection-card-title">＋ New Collection</div>
        </div>
    `;

    grid.innerHTML = html;
}

function renderMyCards() {
    const grid = document.getElementById('my-cards-grid');
    const count = document.getElementById('card-count');
    const nameLabel = document.getElementById('active-collection-name');
    const myCards = getMyCards();

    if (nameLabel) nameLabel.textContent = currentCollection;
    if (count) count.textContent = `${myCards.length} card${myCards.length !== 1 ? 's' : ''}`;

    updatePrintArea();
    if (!grid) return;
    
    const addBoxHtml = `
        <div class="card-wrapper mode-both">
            <div class="card dashed-add-card" onclick="window.openAddModal()">
                <div class="big-plus">＋</div>
                <div class="add-text">Add Card</div>
            </div>
        </div>
    `;

    if (myCards.length === 0) {
        grid.innerHTML = addBoxHtml;
        return;
    }

    grid.innerHTML = myCards.map((c, idx) => cardHtml(c, false, idx)).join('') + addBoxHtml;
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
            // We don't automatically open currentCollection on reload, we go to start
        } catch(e) {}
    } else {
        const old = localStorage.getItem('chinese-flashcards');
        if (old) { try { collections['Default'] = JSON.parse(old); } catch(e) {} }
    }

    if (Object.keys(collections).length === 0) {
        // No collections yet, keep view as start but it'll show the dashed box
    }

    showView('start');
    setupEventListeners();
}

function saveState() {
    localStorage.setItem('chinese-flashcards-v2', JSON.stringify({
        collections,
        currentCollection
    }));
}

function setupEventListeners() {
    const si = document.getElementById('search-input-modal') as HTMLInputElement;
    if (si) {
        let db: any;
        si.addEventListener('input', (e) => {
            clearTimeout(db);
            db = setTimeout(() => { searchTerm = (e.target as HTMLInputElement).value; renderDictionary(); }, 300);
        });
    }

    const hsk = document.getElementById('hsk-filter-modal') as HTMLSelectElement;
    if (hsk) {
        hsk.addEventListener('change', (e) => {
            const val = (e.target as HTMLSelectElement).value;
            currentFilterHsk = val === 'all' ? 'all' : parseInt(val, 10);
            renderDictionary();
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

(window as any).toggleCard = (simp: string, el?: HTMLElement) => {
    const myCards = getMyCards();
    const idx = myCards.findIndex(x => x.simp === simp);

    if (idx !== -1) {
        // Remove
        myCards.splice(idx, 1);
        if (el) {
            el.classList.remove('in-collection');
            const addIcon = el.querySelector('.dict-item-add');
            if (addIcon) addIcon.textContent = '＋';
        }
    } else {
        // Add
        const e = entries.find(x => x.simp === simp);
        if (e) {
            const stats = getStatistics(e);
            if (!collections[currentCollection]) collections[currentCollection] = [];

            collections[currentCollection].push({
                simp: e.simp,
                pinyin: e.pinyin,
                english: e.definitions[0] || '',
                hsk: stats?.hskLevel
            });

            if (el) {
                el.classList.add('in-collection');
                el.classList.add('animate-pop');
                setTimeout(() => el.classList.remove('animate-pop'), 300);
                const addIcon = el.querySelector('.dict-item-add');
                if (addIcon) addIcon.textContent = '－';
            }
        }
    }
    saveState();
    renderMyCards();
};

(window as any).addCard = (simp: string) => (window as any).toggleCard(simp);

(window as any).removeCard = (idx: number) => {
    const myCards = getMyCards();
    const card = myCards[idx];
    if (confirm(`Remove "${card.simp}" from this collection?`)) {
        myCards.splice(idx, 1);
        saveState();
        renderMyCards();
    }
};

(window as any).newCollection = () => {
    const name = prompt("Enter name for new collection:");
    if (name && name.trim()) {
        const trimmed = name.trim();
        if (!collections[trimmed]) {
            collections[trimmed] = [];
            saveState();
            window.openCollection(trimmed);
        } else {
            window.openCollection(trimmed);
        }
    }
};

(window as any).showStartView = () => showView('start');

(window as any).openCollection = (name: string) => {
    currentCollection = name;
    showView('collection');
};

(window as any).openAddModal = () => {
    document.getElementById('add-card-modal')?.classList.add('open');
    renderDictionary();
};

(window as any).closeAddModal = () => {
    document.getElementById('add-card-modal')?.classList.remove('open');
};

function showView(view: 'start' | 'collection') {
    currentView = view;
    document.getElementById('start-view')!.style.display = view === 'start' ? 'block' : 'none';
    document.getElementById('collection-view')!.style.display = view === 'collection' ? 'block' : 'none';
    document.getElementById('topbar-collection-controls')!.style.display = view === 'collection' ? 'flex' : 'none';
    document.getElementById('btn-back-to-start')!.style.display = view === 'collection' ? 'block' : 'none';
    document.getElementById('bottombar')!.style.display = view === 'collection' ? 'flex' : 'none';

    if (view === 'start') renderCollections();
    else renderMyCards();
}

document.addEventListener('DOMContentLoaded', init);
