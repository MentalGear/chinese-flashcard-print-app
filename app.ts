import { allEntries } from 'chinese-lexicon';

// State
let myCards: any[] = [];
let currentFilterHsk = 1;
let printMode: 'single' | 'double' = 'single';

// Initialize
function init() {
    loadCards();
    renderDictionary();
    renderMyCards();
    setupEventListeners();
}

function loadCards() {
    try {
        const saved = localStorage.getItem('chinese-flashcards');
        if (saved) {
            myCards = JSON.parse(saved);
        }
    } catch (e) {
        console.error('Error loading cards', e);
    }
}

function saveCards() {
    localStorage.setItem('chinese-flashcards', JSON.stringify(myCards));
}

function esc(s: string) {
    return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g, "&#39;");
}

function cardHtml(c: {simp: string, pinyin: string, english: string, hsk?: number}, isDictionary: boolean, index?: number, side: 'front' | 'back' | 'both' = 'both') {
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}', '${esc(c.pinyin)}', '${esc(c.english)}', ${c.hsk})" title="Add">＋</button>`
        : `<button class="card-action-btn card-delete" onclick="window.removeCard(${index})" title="Remove">✕</button>`;

    // Font size scaling for the big character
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
            <div class="card">
                ${content}
            </div>
            ${isDictionary ? actionButton : (side === 'front' ? actionButton : '')}
        </div>`;
    } else {
        // UI Layout: Row-based with side-by-side front and back as distinct cards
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

function renderDictionary() {
    const grid = document.getElementById('dictionary-grid');
    if (!grid) return;
    
    // Filter by HSK and ensure no Latin characters in the simplified version
    const latinRegex = /[a-zA-Z]/;
    const filtered = allEntries.filter(e =>
        e.statistics &&
        e.statistics.hskLevel === currentFilterHsk &&
        !latinRegex.test(e.simp)
    ).slice(0, 50);
    
    grid.innerHTML = filtered.map(c => cardHtml({
        simp: c.simp,
        pinyin: c.pinyin,
        english: c.definitions[0] || '',
        hsk: c.statistics?.hskLevel
    }, true)).join('');
}

function renderMyCards() {
    const grid = document.getElementById('my-cards-grid');
    const count = document.getElementById('card-count');
    if (count) count.textContent = `${myCards.length} card${myCards.length !== 1 ? 's' : ''}`;

    // Always update print area (to clear it if needed)
    updatePrintArea();

    if (!grid) return;
    
    if (myCards.length === 0) {
        grid.innerHTML = `
          <div class="empty-state">
            <h2>No flashcards added</h2>
            <p>Click the "＋" button on a dictionary card to add it to your list.</p>
          </div>`;
        return;
    }

    grid.innerHTML = myCards.map((c, idx) => cardHtml(c, false, idx)).join('');
}

function updatePrintArea() {
    const printArea = document.getElementById('print-area');
    if (!printArea) return;

    if (myCards.length === 0) {
        printArea.innerHTML = "";
        return;
    }

    const padded = [...myCards];
    while (padded.length % 4 !== 0) padded.push(null);

    let html = '';
    if (printMode === 'single') {
        // Front & Back on same side, alternating.
        // Each word takes 2 slots (Front, then Back).
        // 4 slots per page means 2 words per page.
        for (let i = 0; i < myCards.length; i += 2) {
            if (!myCards[i]) continue;
            html += '<div class="print-sheet">';
            for (let j = 0; j < 2; j++) {
                const c = myCards[i + j];
                if (c) {
                    html += `<div class="print-card-outer">${cardHtml(c, false, i+j, 'front')}</div>`;
                    html += `<div class="print-card-outer">${cardHtml(c, false, i+j, 'back')}</div>`;
                } else {
                    html += `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
                    html += `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
                }
            }
            html += '</div>';
        }
    } else {
        for (let i = 0; i < padded.length; i += 4) {
            // Front sheet (Chinese Only)
            html += '<div class="print-sheet print-front">';
            for (let j = 0; j < 4; j++) {
                const c = padded[i + j];
                html += c ? `<div class="print-card-outer">${cardHtml(c, false, i+j, 'front')}</div>` : `<div class="print-card-outer empty" style="visibility:hidden"></div>`;
            }
            html += '</div>';

            // Back sheet (Pinyin/English) - Horizontally Mirrored for alignment
            html += '<div class="print-sheet print-back">';
            // Reorder for horizontal mirroring: 0,1,2,3 -> 1,0,3,2 (if 2 columns)
            // But if it's 2x2 grid:
            // Top-left (0) becomes Top-right (1)
            // Top-right (1) becomes Top-left (0)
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

// Attach to window
(window as any).addCard = (simp: string, pinyin: string, english: string, hsk: number) => {
    myCards.push({ simp, pinyin, english, hsk });
    saveCards();
    renderMyCards();
};

(window as any).removeCard = (idx: number) => {
    myCards.splice(idx, 1);
    saveCards();
    renderMyCards();
};

function setupEventListeners() {
    const hskSelect = document.getElementById('hsk-filter') as HTMLSelectElement;
    if (hskSelect) {
        hskSelect.addEventListener('change', (e) => {
            currentFilterHsk = parseInt((e.target as HTMLSelectElement).value, 10);
            renderDictionary();
        });
    }

    const modeSelect = document.getElementById('print-mode') as HTMLSelectElement;
    if (modeSelect) {
        modeSelect.addEventListener('change', (e) => {
            printMode = (e.target as HTMLSelectElement).value as 'single' | 'double';
            updatePrintArea();
        });
    }
}

document.addEventListener('DOMContentLoaded', init);
