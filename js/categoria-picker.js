/* ==========================================================================
   SELECTOR DE CATEGORÍAS (hoja inferior)
   Sustituye al desplegable: muestra el icono y el color de cada categoría,
   buscador, categorías usadas hace poco y un toque para elegir.
   ========================================================================== */

const RECENT_CATS_KEY = 'finanzas_recent_cats';

function recentCats() {
    try {
        const v = JSON.parse(localStorage.getItem(RECENT_CATS_KEY) || '[]');
        return Array.isArray(v) ? v.filter(c => CATEGORIES.includes(c)) : [];
    } catch (e) { return []; }
}

function rememberCat(c) {
    if (!c || c === 'Sin clasificar') return;
    try {
        const list = [c, ...recentCats().filter(x => x !== c)].slice(0, 8);
        localStorage.setItem(RECENT_CATS_KEY, JSON.stringify(list));
    } catch (e) { /* sin almacenamiento */ }
}

// Botón que enseña la categoría elegida (icono de color + nombre) y abre el selector
function catButtonHtml(cat) {
    if (!cat) return `<span class="muted">Elegir categoría…</span><i class="ic ic-chevron-right row-chevron"></i>`;
    const group = catGroup(cat);
    const sub = group !== cat ? group : '';
    return `${catIcon(cat)}
        <span class="row-main">
            <span class="row-title" style="display:block;white-space:nowrap">${esc(catLabel(cat))}</span>
            ${sub ? `<span class="row-sub" style="display:block;white-space:nowrap">${esc(sub)}</span>` : ''}
        </span>
        <i class="ic ic-chevron-right row-chevron"></i>`;
}

function paintCatButton(btn, cat) {
    if (btn) btn.innerHTML = catButtonHtml(cat);
}

/**
 * Abre el selector. Devuelve una promesa con la categoría elegida o null si se cancela.
 * opts: { selected, scope: 'all' | 'income' | 'expense', noUnclassified, title }
 */
function pickCategory(opts = {}) {
    return new Promise(resolve => {
        let modal = document.getElementById('catpick-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'catpick-modal';
            modal.className = 'hidden';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.setAttribute('aria-label', 'Elegir categoría');
            modal.innerHTML = `
                <div class="catpick">
                    <div class="catpick-head">
                        <button type="button" class="catpick-cancel">Cancelar</button>
                        <span class="catpick-title"></span>
                        <span class="catpick-spacer"></span>
                    </div>
                    <div class="search catpick-search">
                        <i class="ic ic-search"></i>
                        <input type="search" class="field" placeholder="Buscar categoría" autocomplete="off" aria-label="Buscar categoría">
                    </div>
                    <div class="catpick-body"></div>
                </div>`;
            document.body.appendChild(modal);
        }

        const scope = opts.scope || 'all';
        const selected = opts.selected || '';
        const inScope = c => {
            if (opts.noUnclassified && c === 'Sin clasificar') return false;
            if (scope === 'income') return catGroup(c) === 'Ingreso';
            if (scope === 'expense') return catGroup(c) !== 'Ingreso';
            return true;
        };

        const titleEl = modal.querySelector('.catpick-title');
        const searchEl = modal.querySelector('input[type=search]');
        const bodyEl = modal.querySelector('.catpick-body');
        const cancelBtn = modal.querySelector('.catpick-cancel');
        titleEl.textContent = opts.title || 'Categoría';
        searchEl.value = '';

        const rowBtn = (cat, label, extra = '') => `
            <button type="button" class="catpick-row${cat === selected ? ' on' : ''}" data-c="${esc(cat)}" ${extra}>
                ${catIcon(cat)}
                <span class="catpick-name">${esc(label)}</span>
                ${cat === selected ? '<i class="ic ic-check catpick-check"></i>' : ''}
            </button>`;

        const paint = () => {
            const q = norm(searchEl.value);
            const hit = (...txt) => !q || txt.some(t => norm(t).includes(q));
            let html = '';

            if (!q) {
                const rec = recentCats().filter(inScope).slice(0, 6);
                if (rec.length) {
                    html += `<h4 class="catpick-h">Recientes</h4>
                        <div class="catpick-recent">${rec.map(c => `
                            <button type="button" class="catpick-chip${c === selected ? ' on' : ''}" data-c="${esc(c)}">
                                ${catIcon(c)}<span>${esc(catLabel(c))}</span>
                            </button>`).join('')}</div>`;
                }
            }

            CAT_TREE.forEach(m => {
                const items = [m.n, ...m.subs.map(s => m.n + CAT_SEP + s[0])]
                    .filter(c => CATEGORIES.includes(c) && inScope(c))
                    .filter(c => hit(c));
                if (!items.length) return;
                html += `<h4 class="catpick-h"><span class="catpick-dot" style="background:var(${m.col})"></span>${esc(m.n)}</h4>
                    <div class="group">${items.map(c => rowBtn(c, c === m.n ? 'General' : catLabel(c))).join('')}</div>`;
            });

            const others = CATEGORIES.filter(c => !BASE_CATEGORIES.includes(c) || SPECIAL_CATS.includes(c) || c === 'Otros' || c === 'Sin clasificar')
                .filter(c => inScope(c) && hit(c));
            if (others.length) {
                html += `<h4 class="catpick-h">Otras</h4><div class="group">${others.map(c => rowBtn(c, c)).join('')}</div>`;
            }

            if (!html) html = `<div class="center muted" style="padding:28px 16px">No hay categorías con ese nombre.</div>`;

            html += `<div class="group" style="margin-top:14px">
                <button type="button" class="catpick-row catpick-new" data-new="1">
                    <span class="icon-tile round" style="background:var(--blue)"><i class="ic ic-plus"></i></span>
                    <span class="catpick-name" style="color:var(--blue)">Nueva categoría…</span>
                </button></div>`;

            bodyEl.innerHTML = html;
        };

        const done = value => {
            modal.classList.add('hidden');
            document.body.classList.remove('catpick-open');
            modal.onclick = modal.onkeydown = bodyEl.onclick = cancelBtn.onclick = searchEl.oninput = null;
            if (value) rememberCat(value);
            resolve(value);
        };

        bodyEl.onclick = async e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.new) {
                const created = await promptNewCategory();
                if (created) done(created);
                return;
            }
            if (b.dataset.c) done(b.dataset.c);
        };
        cancelBtn.onclick = () => done(null);
        modal.onclick = e => { if (e.target === modal) done(null); };
        modal.onkeydown = e => { if (e.key === 'Escape') done(null); };
        searchEl.oninput = paint;

        paint();
        document.body.classList.add('catpick-open');
        modal.classList.remove('hidden');
        const on = bodyEl.querySelector('.catpick-row.on');
        if (on) on.scrollIntoView({ block: 'center' });
        // En el móvil no se abre el teclado solo: taparía la lista
        if (window.matchMedia && window.matchMedia('(pointer:fine)').matches) searchEl.focus();
    });
}

/* ---------- Uso en cada pantalla ---------- */

// Categoría de un movimiento (Movimientos)
async function chooseRowCategory(encKey) {
    const key = decodeURIComponent(encKey);
    const row = AppState.rows.find(r => r.k === key);
    if (!row) return;
    const picked = await pickCategory({ selected: row.cat, title: 'Categoría' });
    if (picked && picked !== row.cat) updateRowCategory(encKey, picked);
}

// Categoría de una regla nueva (Ajustes)
async function chooseRuleCategory() {
    const sel = document.getElementById('rule-category');
    const picked = await pickCategory({ selected: sel.value, noUnclassified: true, title: 'Categoría de la regla' });
    if (!picked) return;
    populateCategorySelects();
    sel.value = picked;
    paintCatButton(document.getElementById('rule-category-btn'), picked);
}
