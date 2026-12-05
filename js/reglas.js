/* ==========================================================================
    12. REGLAS
    ========================================================================== */
    function renderReglas() {
        const q = norm((document.getElementById('rule-search') || {}).value || '');
        const list = AppState.rules.map((rule, idx) => ({ rule, idx }))
            .filter(({ rule }) => !q || norm(rule.p).includes(q) || norm(rule.c).includes(q));
        document.getElementById('rules-count').textContent = q ? `${list.length} de ${AppState.rules.length}` : AppState.rules.length;
        const tb = document.getElementById('rules-table-body');
        if (!list.length) { tb.innerHTML = `<div class="row"><span class="muted small">${q ? 'Ninguna regla coincide.' : 'No hay reglas.'}</span></div>`; return; }
        tb.innerHTML = list.map(({ rule, idx }) => `
            <div class="row with-icon">
                ${catIcon(rule.c, false)}
                <div class="row-main" role="button" tabindex="0" style="cursor:pointer" onclick="editRule(${idx})" onkeydown="if(event.key==='Enter')editRule(${idx})">
                    <div class="row-title truncate">${esc(rule.p)}</div>
                    <div class="row-sub">${esc(rule.c)}</div>
                </div>
                <button onclick="editRule(${idx})" class="btn xs gray" aria-label="Editar regla ${esc(rule.p)}"><i class="ic ic-pencil"></i></button>
                <button onclick="deleteRule(${idx})" class="btn xs danger" aria-label="Eliminar regla ${esc(rule.p)}"><i class="ic ic-trash-2"></i></button>
            </div>`).join('');
    }
    function addRuleFromInput() {
        const p = document.getElementById('rule-pattern').value.trim();
        const c = document.getElementById('rule-category').value;
        if (!p) { showToast('Escribe un texto o palabra clave', 'error'); return; }
        AppState.rules.unshift({ p, c });
        allRows().forEach(r => { if (!r.man) r.cat = classifyConcept(r.c, AppState.rules); });
        saveState(); renderAllViews();
        document.getElementById('rule-pattern').value = '';
        showToast('Nueva regla añadida y aplicada');
    }
    function deleteRule(idx) { AppState.rules.splice(idx, 1); saveState(); renderAllViews(); showToast('Regla eliminada'); }

    // Editar una regla ya creada: cambia el texto y/o la categoría y reaplica la regla a los movimientos
    function editRule(idx) {
        const rule = AppState.rules[idx];
        if (!rule) return;
        let modal = document.getElementById('rule-edit-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'rule-edit-modal';
            modal.className = 'hidden';
            modal.setAttribute('role', 'dialog');
            modal.setAttribute('aria-modal', 'true');
            modal.innerHTML = `
                <div class="alert cat-new">
                    <p style="padding-bottom:10px;font-weight:600;font-size:17px">Editar regla</p>
                    <div class="cat-new-body">
                        <label class="small" style="display:grid;gap:6px">Texto del concepto
                            <input id="rule-edit-pattern" class="field" type="text" maxlength="80" autocomplete="off">
                        </label>
                        <div class="small" style="display:grid;gap:6px">Categoría
                            <button type="button" id="rule-edit-cat" class="cat-btn"></button>
                        </div>
                        <div id="rule-edit-error" class="xsmall" style="color:var(--red);min-height:16px"></div>
                    </div>
                    <div class="alert-actions">
                        <button id="rule-edit-cancel" type="button">Cancelar</button>
                        <button id="rule-edit-ok" type="button">Guardar</button>
                    </div>
                </div>`;
            document.body.appendChild(modal);
        }
        const patEl = document.getElementById('rule-edit-pattern');
        const catBtn = document.getElementById('rule-edit-cat');
        const errEl = document.getElementById('rule-edit-error');
        const okBtn = document.getElementById('rule-edit-ok');
        const cancelBtn = document.getElementById('rule-edit-cancel');
        let cat = rule.c;

        patEl.value = rule.p;
        errEl.textContent = '';
        paintCatButton(catBtn, cat);

        const close = () => {
            modal.classList.add('hidden');
            okBtn.onclick = cancelBtn.onclick = catBtn.onclick = modal.onclick = modal.onkeydown = null;
        };

        catBtn.onclick = async () => {
            const picked = await pickCategory({ selected: cat, noUnclassified: true, title: 'Categoría de la regla' });
            if (picked) { cat = picked; paintCatButton(catBtn, cat); }
        };

        const save = async () => {
            const p = patEl.value.trim().replace(/\s+/g, ' ');
            if (!p) { errEl.textContent = 'Escribe un texto o palabra clave.'; patEl.focus(); return; }
            if (AppState.rules.some((x, i) => i !== idx && norm(x.p) === norm(p))) {
                errEl.textContent = 'Ya existe otra regla con ese texto.'; return;
            }
            if (p === rule.p && cat === rule.c) { close(); return; }
            okBtn.disabled = true;

            rule.p = p;
            rule.c = cat;

            // Reaplicar las reglas: los movimientos con el texto nuevo cambian de categoría y
            // los que ya no encajan pasan a la que les corresponda (los clasificados a mano no se tocan)
            const changes = new Map();   // cuenta|categoría -> claves
            const fallback = window.activeSupabaseAccountId;
            allRows().forEach(r => {
                if (r.man) return;
                const nc = classifyConcept(r.c, AppState.rules);
                if (nc === r.cat) return;
                r.cat = nc;
                const key = (r.a || fallback) + '|' + nc;
                if (!changes.has(key)) changes.set(key, []);
                changes.get(key).push(r.k);
            });
            saveState();
            close();
            renderAllViews();
            okBtn.disabled = false;

            const total = [...changes.values()].reduce((a, v) => a + v.length, 0);
            try {
                for (const [key, keys] of changes) {
                    const i = key.indexOf('|');
                    await updateTransactionsAutoCategory(key.slice(0, i), keys, key.slice(i + 1));
                }
                showToast(total ? `Regla guardada · ${total} movimientos actualizados` : 'Regla guardada');
            } catch (error) {
                console.error('Error aplicando la regla editada en Supabase:', error);
                showToast('Regla guardada, pero no se pudieron actualizar todos los movimientos en la base de datos', 'error');
            }
        };

        okBtn.onclick = save;
        cancelBtn.onclick = close;
        modal.onclick = e => { if (e.target === modal) close(); };
        modal.onkeydown = e => {
            if (e.key === 'Escape') close();
            if (e.key === 'Enter' && e.target === patEl) { e.preventDefault(); save(); }
        };
        modal.classList.remove('hidden');
        patEl.focus();
    }
