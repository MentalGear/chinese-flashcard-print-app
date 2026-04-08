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
let currentView: 'start' | 'collection' = 'start';
let stagedCards: any[] = [];

function getMyCards() {
    return currentCollection ? (collections[currentCollection] || []) : [];
}

// Helpers
function esc(s: string) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g, "&#39;");
}

function cardHtml(c: any, isDictionary: boolean, index?: number, side: 'front' | 'back' | 'both' = 'both') {
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}')" title="Add">＋</button>`
        : `<button class="card-action-btn card-delete" onclick="window.removeCard(${index})" title="Remove">✕</button>`;

    const editButton = (!isDictionary && (side === 'both' || side === 'front'))
        ? `<button class="card-edit-btn" onclick="window.openEditModal(${index})" title="Edit">✎</button>`
        : '';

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

    const pinyinToShow = c.customPinyin || c.pinyin;
    const englishToShow = c.customEnglish || c.english;
    const hasNotes = !!c.notes;

    const backContent = `
        <div class="flashcard-back">
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                <div class="card-field-value pinyin-value" style="font-size: 1.6rem">${esc(pinyinToShow)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="card-field-value english-value" style="font-size: 1.3rem">${esc(englishToShow)}</div>
            </div>
            <div class="card-rule" ${side === 'both' ? 'style="display:none"' : ''}></div>
            <div class="card-sigs" ${side === 'both' ? 'style="display:none"' : ''}>
                <div class="card-sig">
                    <div class="card-sig-label">Practice</div>
                    <div class="card-sig-line"></div>
                </div>
                <div class="card-sig">
                    <div class="card-sig-label">Notes</div>
                    <div class="card-sig-value" style="font-size: 0.85rem; font-style: italic; min-height: 40px; margin-top: 4px;">${esc(c.notes || '')}</div>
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
            ${isDictionary ? actionButton : (side === 'front' ? actionButton + editButton : '')}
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
                    <div class="card-field-value" style="font-size: 1.4rem; color: var(--primary)">${esc(pinyinToShow)}</div>
                </div>
                <div class="card-field">
                    <div class="card-field-label">English</div>
                    <div class="card-field-value" style="font-size: 1.2rem; font-style: italic">${esc(englishToShow)}</div>
                </div>
                ${hasNotes ? `<div class="card-field" style="margin-top:5px"><div class="card-field-label">Note</div><div class="card-field-value" style="font-size: 0.85rem; font-weight: normal; opacity: 0.8;">${esc(c.notes)}</div></div>` : ''}
                ${actionButton}
                ${editButton}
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
            const stats = getStatistics(e);
            if (!stats || stats.hskLevel > 6) return false;
            if (currentFilterHsk === 'all') return true;
            return stats.hskLevel === currentFilterHsk;
        });
        if (banner) banner.innerHTML = `<div class="search-banner">${filtered.length} Search Results found for "${esc(searchTerm)}" in HSK ${currentFilterHsk}</div>`;
    } else {
        if (banner) banner.innerHTML = '';
        list.innerHTML = `
            <div style="padding: 60px 20px; text-align: center; color: var(--label); opacity: 0.8;">
                <div style="font-size: 3.5rem; margin-bottom: 15px;">🔍</div>
                <div style="font-family: var(--font-head); font-size: 1.2rem; font-weight: 600; margin-bottom: 8px;">Find Characters</div>
                <p style="font-size: 0.9rem;">Type in the search box above to find HSK characters and add them to your collection.</p>
            </div>
        `;
        return;
    }

    if (scrollContainer) scrollContainer.scrollTop = 0;
    
    list.innerHTML = filtered.map(e => {
        const stats = getStatistics(e);
        const inCollection = stagedCards.some(x => x.simp === e.simp && x.pinyin === e.pinyin);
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
            <div class="collection-card-actions">
                <button class="collection-action-btn" onclick="event.stopPropagation(); window.renameCollection('${esc(k)}')" title="Rename">✎</button>
                <button class="collection-action-btn delete" onclick="event.stopPropagation(); window.deleteCollection('${esc(k)}')" title="Delete">✕</button>
            </div>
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
    // Each sheet has 4 cards. We need front sheet then back sheet for each set of 4.
    const numSheets = Math.ceil(padded.length / 4);
    while (padded.length < numSheets * 4) padded.push(null);

    let html = '';
    for (let s = 0; s < numSheets; s++) {
        const startIdx = s * 4;

        // Front sheet
        html += '<div class="print-sheet print-front">';
        for (let j = 0; j < 4; j++) {
            const c = padded[startIdx + j];
            html += c ? `<div class="print-card-outer">${cardHtml(c, false, startIdx + j, 'front')}</div>` : `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
        }
        html += '</div>';

        // Back sheet (mirrored)
        html += '<div class="print-sheet print-back">';
        // Mirroring: 0 <-> 1, 2 <-> 3
        const mirroredOffsets = [1, 0, 3, 2];
        for (const offset of mirroredOffsets) {
            const c = padded[startIdx + offset];
            html += c ? `<div class="print-card-outer">${cardHtml(c, false, startIdx + offset, 'back')}</div>` : `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
        }
        html += '</div>';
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

}

(window as any).toggleCard = (simp: string, el?: HTMLElement) => {
    // We use a combined key of simp + pinyin because '水' has two entries (surname vs water)
    // Find the entry that matches what was clicked
    let clickedEntry: any;
    if (el) {
        const pinyin = el.querySelector('.dict-item-pinyin')?.textContent;
        clickedEntry = entries.find(x => x.simp === simp && x.pinyin === pinyin);
    }
    if (!clickedEntry) clickedEntry = entries.find(x => x.simp === simp);

    const idx = stagedCards.findIndex(x => x.simp === clickedEntry.simp && x.pinyin === clickedEntry.pinyin);

    if (idx !== -1) {
        // Remove
        stagedCards.splice(idx, 1);
        if (el) {
            el.classList.remove('in-collection');
            const addIcon = el.querySelector('.dict-item-add');
            if (addIcon) addIcon.textContent = '＋';
        }
    } else {
        // Add
        const e = clickedEntry;
        if (e) {
            const stats = getStatistics(e);
            stagedCards.push({
                simp: e.simp,
                pinyin: e.pinyin,
                english: e.definitions[0] + (e.definitions.length > 1 ? ' (...)' : ''),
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
};

(window as any).addCard = (simp: string) => (window as any).toggleCard(simp);

let cardToDeleteIndex: number | null = null;

(window as any).removeCard = (idx: number) => {
    const myCards = getMyCards();
    const card = myCards[idx];
    cardToDeleteIndex = idx;

    const modal = document.getElementById('delete-confirm-modal');
    const nameLabel = document.getElementById('delete-card-name');
    if (nameLabel) nameLabel.textContent = card.simp;
    modal?.classList.add('open');
};

(window as any).closeDeleteModal = () => {
    document.getElementById('delete-confirm-modal')?.classList.remove('open');
    cardToDeleteIndex = null;
};

document.getElementById('btn-confirm-delete')?.addEventListener('click', () => {
    if (cardToDeleteIndex !== null) {
        const myCards = getMyCards();
        myCards.splice(cardToDeleteIndex, 1);
        saveState();
        renderMyCards();
        window.closeDeleteModal();
    }
});

let collectionToRename: string | null = null;
let isRenameMode = false;

(window as any).newCollection = () => {
    collectionToRename = null;
    isRenameMode = false;
    const title = document.getElementById('col-modal-title');
    if (title) title.textContent = "New Collection";
    (document.getElementById('col-name-input') as HTMLInputElement).value = "";
    document.getElementById('collection-name-modal')?.classList.add('open');
};

(window as any).renameCollection = (oldName: string) => {
    collectionToRename = oldName;
    isRenameMode = true;
    const title = document.getElementById('col-modal-title');
    if (title) title.textContent = "Rename Collection";
    (document.getElementById('col-name-input') as HTMLInputElement).value = oldName;
    document.getElementById('collection-name-modal')?.classList.add('open');
};

(window as any).closeCollectionNameModal = () => {
    document.getElementById('collection-name-modal')?.classList.remove('open');
};

document.getElementById('btn-save-collection')?.addEventListener('click', () => {
    const input = document.getElementById('col-name-input') as HTMLInputElement;
    const name = input.value.trim();
    if (!name) return;

    if (isRenameMode && collectionToRename) {
        if (name !== collectionToRename) {
            if (collections[name]) {
                alert("A collection with that name already exists.");
                return;
            }
            collections[name] = collections[collectionToRename];
            delete collections[collectionToRename];
            if (currentCollection === collectionToRename) currentCollection = name;
            saveState();
            renderCollections();
            if (currentView === 'collection') renderMyCards();
        }
    } else {
        if (!collections[name]) {
            collections[name] = [];
            saveState();
            window.openCollection(name);
        } else {
            window.openCollection(name);
        }
    }
    window.closeCollectionNameModal();
});

let collectionToDelete: string | null = null;

(window as any).deleteCollection = (name: string) => {
    collectionToDelete = name;
    const label = document.getElementById('delete-col-name');
    if (label) label.textContent = name;
    document.getElementById('delete-collection-modal')?.classList.add('open');
};

(window as any).closeDeleteCollectionModal = () => {
    document.getElementById('delete-collection-modal')?.classList.remove('open');
};

document.getElementById('btn-confirm-delete-col')?.addEventListener('click', () => {
    if (collectionToDelete) {
        delete collections[collectionToDelete];
        if (currentCollection === collectionToDelete) {
            currentCollection = "";
            window.showStartView();
        }
        saveState();
        renderCollections();
        window.closeDeleteCollectionModal();
    }
});

(window as any).showStartView = () => showView('start');

(window as any).openCollection = (name: string) => {
    currentCollection = name;
    showView('collection');
};

(window as any).openAddModal = () => {
    stagedCards = JSON.parse(JSON.stringify(getMyCards()));
    document.getElementById('add-card-modal')?.classList.add('open');
    renderDictionary();
};

(window as any).commitAddModal = () => {
    if (currentCollection) {
        collections[currentCollection] = stagedCards;
        saveState();
        renderMyCards();
    }
    window.closeAddModal();
};

(window as any).closeAddModal = () => {
    document.getElementById('add-card-modal')?.classList.remove('open');
    searchTerm = '';
    const si = document.getElementById('search-input-modal') as HTMLInputElement;
    if (si) si.value = '';
    const hsk = document.getElementById('hsk-filter-modal') as HTMLSelectElement;
    if (hsk) hsk.value = 'all';
    currentFilterHsk = 'all';
};

let currentEditingCardIndex: number | null = null;

(window as any).openEditModal = (idx: number) => {
    currentEditingCardIndex = idx;
    const card = getMyCards()[idx];
    const entry = entries.find(x => x.simp === card.simp && x.pinyin === card.pinyin);

    (document.getElementById('edit-pinyin') as HTMLInputElement).value = card.customPinyin || '';
    (document.getElementById('edit-english') as HTMLInputElement).value = card.customEnglish || '';
    (document.getElementById('edit-notes') as HTMLTextAreaElement).value = card.notes || '';

    const list = document.getElementById('edit-definitions-list');
    if (list && entry) {
        list.innerHTML = entry.definitions.map((d: string, i: number) => {
            const checked = card.selectedDefs ? card.selectedDefs.includes(i) : (i === 0);
            return `
            <label style="display: flex; gap: 10px; align-items: flex-start; cursor: pointer; font-size: 0.9rem;">
                <input type="checkbox" class="def-checkbox" value="${i}" ${checked ? 'checked' : ''} style="margin-top: 3px;">
                <span>${esc(d)}</span>
            </label>`;
        }).join('');
    }

    document.getElementById('edit-card-modal')?.classList.add('open');
};

(window as any).closeEditModal = () => {
    document.getElementById('edit-card-modal')?.classList.remove('open');
    currentEditingCardIndex = null;
};

document.getElementById('btn-save-card-edit')?.addEventListener('click', () => {
    if (currentEditingCardIndex !== null && currentCollection) {
        const card = collections[currentCollection][currentEditingCardIndex];
        const entry = entries.find(x => x.simp === card.simp && x.pinyin === card.pinyin);

        card.customPinyin = (document.getElementById('edit-pinyin') as HTMLInputElement).value.trim();
        card.customEnglish = (document.getElementById('edit-english') as HTMLInputElement).value.trim();
        card.notes = (document.getElementById('edit-notes') as HTMLTextAreaElement).value.trim();

        const checkboxes = document.querySelectorAll('.def-checkbox:checked') as NodeListOf<HTMLInputElement>;
        card.selectedDefs = Array.from(checkboxes).map(cb => parseInt(cb.value, 10));

        // If no custom English but multiple defs selected, join them
        if (!card.customEnglish && card.selectedDefs.length > 0 && entry) {
            card.english = card.selectedDefs.map(i => entry.definitions[i]).join('; ');
            if (entry.definitions.length > card.selectedDefs.length) {
                card.english += ' (...)';
            }
        } else if (!card.customEnglish && entry) {
            card.english = entry.definitions[0];
            if (entry.definitions.length > 1) card.english += ' (...)';
        }

        saveState();
        renderMyCards();
        window.closeEditModal();
    }
});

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
