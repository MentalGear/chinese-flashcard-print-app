import { allEntries } from 'chinese-lexicon';

// State
let myCards: any[] = [];
let currentFilterHsk = 1;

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

function cardHtml(c: {simp: string, pinyin: string, english: string, hsk?: number}, isDictionary: boolean, index?: number) {
    const actionButton = isDictionary
        ? `<button class="card-action-btn card-add" onclick="window.addCard('${esc(c.simp)}', '${esc(c.pinyin)}', '${esc(c.english)}', ${c.hsk})" title="Add">＋</button>`
        : `<button class="card-action-btn card-delete" onclick="window.removeCard(${index})" title="Remove">✕</button>`;

    return `
    <div class="card-wrapper">
        <div class="card">
            <div class="card-header">
                <div class="card-icon">${esc(c.simp)}</div>
                <div class="card-title-block">
                    <div class="card-title">Chinese Flashcard</div>
                    <div class="card-subtitle">HSK Level ${c.hsk || '?'}</div>
                </div>
            </div>
            <div class="card-field">
                <div class="card-field-label">Simplified</div>
                <div class="card-field-value large">${esc(c.simp)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">Pinyin</div>
                <div class="card-field-value">${esc(c.pinyin)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-field">
                <div class="card-field-label">English</div>
                <div class="card-field-value">${esc(c.english)}</div>
            </div>
            <div class="card-rule"></div>
            <div class="card-sigs">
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
        ${actionButton}
    </div>`;
}

function renderDictionary() {
    const grid = document.getElementById('dictionary-grid');
    if (!grid) return;
    
    // Filter by HSK
    const filtered = allEntries.filter(e => e.statistics && e.statistics.hskLevel === currentFilterHsk).slice(0, 50);
    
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

    const padded = [...myCards];
    while (padded.length % 4 !== 0 && padded.length > 0) padded.push(null);

    let html = '';
    for (let i = 0; i < padded.length; i += 4) {
        html += '<div class="print-sheet">';
        for (let j = 0; j < 4; j++) {
            const c = padded[i + j];
            if (c) {
                // Remove buttons for print
                const tempDiv = document.createElement('div');
                tempDiv.innerHTML = cardHtml(c, false, i+j);
                const btn = tempDiv.querySelector('.card-action-btn');
                if (btn) btn.remove();
                html += `<div class="print-card-outer" style="padding: 10px;">${tempDiv.innerHTML}</div>`;
            } else {
                html += `<div class="print-card" style="visibility:hidden"></div>`;
            }
        }
        html += '</div>';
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
}

document.addEventListener('DOMContentLoaded', init);
