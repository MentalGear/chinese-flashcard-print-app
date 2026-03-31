import { allEntries, search } from 'chinese-lexicon';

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

function renderDictionary() {
    const grid = document.getElementById('dictionary-grid');
    if (!grid) return;
    
    // Filter by HSK
    const filtered = allEntries.filter(e => e.statistics && e.statistics.hskLevel === currentFilterHsk).slice(0, 100); // Limit to 100 for perf in view
    
    grid.innerHTML = filtered.map(c => `
        <div class="dict-item">
            <div class="dict-sign">${c.simp}</div>
            <div class="dict-pinyin">${c.pinyin}</div>
            <div class="dict-english">${c.definitions[0]}</div>
            <button onclick="window.addCard('${c.simp}', '${c.pinyin}', '${c.definitions[0]}')">Add</button>
        </div>
    `).join('');
}

function renderMyCards() {
    const grid = document.getElementById('my-cards-grid');
    if (!grid) return;
    
    grid.innerHTML = myCards.map((c, idx) => `
        <div class="card">
            <div class="card-sign">${c.simp}</div>
            <div class="card-pinyin">${c.pinyin}</div>
            <div class="card-english">${c.english}</div>
            <button onclick="window.removeCard(${idx})">Remove</button>
        </div>
    `).join('');
}

// Attach to window so HTML inline handlers can call them
(window as any).addCard = (simp: string, pinyin: string, english: string) => {
    myCards.push({ simp, pinyin, english });
    saveCards();
    renderMyCards();
    alert(`Added ${simp} to your list!`);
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
