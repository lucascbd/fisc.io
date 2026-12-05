        // ── Investimentos ─────────────────────────────────────────────────────
        window._inv = window._inv || { data: null, expanded: new Set(), redeemedOpen: new Set() };

        const _INV_MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
        const _invEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const _invMoney = v => `${v < 0 ? '-' : ''}R$ ${formatBRL(Math.abs(v))}`;
        const _invDate = iso => iso ? iso.split('-').reverse().join('/') : '';
        const _invMonth = ym => { const [y, m] = ym.split('-'); return `${_INV_MONTHS[+m - 1]}/${y.slice(2)}`; };
        const _invToday = () => { const n = new Date(); return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; };
        const _invTheme = () => {
            const dark = document.body.classList.contains('dark-mode');
            return {
                dark,
                txt: dark ? '#e8eaed' : '#202124',
                sub: dark ? '#9aa0a6' : '#5f6368',
                border: dark ? '#5f6368' : '#dadce0',
                soft: dark ? '#303134' : '#f8f9fa',
                inputBg: dark ? '#3c4043' : '#fff',
                green: dark ? '#81c995' : '#188038',
                red: dark ? '#f28b82' : '#d93025',
                blue: dark ? '#8ab4f8' : '#1a73e8',
            };
        };
        const _invIcon = (path, size = 28) => path
            ? `<img src="${_invEsc(path)}" style="width:${size}px;height:${size}px;object-fit:contain;border-radius:6px;flex-shrink:0;">`
            : `<span style="width:${size}px;height:${size}px;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;background:#e8f0fe;font-size:${Math.round(size*0.55)}px;flex-shrink:0;">🏦</span>`;

        async function loadInvestments() {
            const el = document.getElementById('investmentsContent');
            try {
                window._inv.data = await api(`${API}/investments/summary`);
            } catch (e) {
                el.innerHTML = `<p class="text-center py-8" style="color:#d93025;">Erro ao carregar investimentos: ${_invEsc(e.message)}</p>`;
                return;
            }
            _invRender();
        }

        function _invRender() {
            const d = window._inv.data;
            const t = _invTheme();
            const el = document.getElementById('investmentsContent');
            const totalApplied = d.sections.reduce((s, x) => s + x.applied, 0);
            const totalNet = d.sections.reduce((s, x) => s + x.net_value, 0);

            const selicInfo = d.selic_last_date
                ? `Selic ${fmtPct(d.selic_last_annual)}% a.a. · dados até ${_invDate(d.selic_last_date)}`
                : `<span style="color:${t.red};">⚠ Selic diária ainda não carregada — rendimentos aparecerão após a próxima ingestão.</span>`;

            const header = `
                <div class="mb-3 flex items-end gap-2" style="justify-content:space-between;">
                    <p class="text-xs" style="color:${t.sub};">${selicInfo}</p>
                    <button onclick="showInvestmentModal()" style="background:#1a73e8;color:#fff;border:none;border-radius:16px;padding:7px 14px;font-size:13px;font-weight:500;cursor:pointer;flex-shrink:0;">+ Aplicação</button>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:16px;">
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">💵 Aplicado</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${formatBRL(totalApplied)}</p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">📈 Líquido</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${formatBRL(totalNet)}</p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">🟢 Pode sacar</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${d.available >= 0 ? t.green : t.red} !important;">${formatBRL(Math.max(0, d.available))}</p>
                    </div>
                </div>`;

            if (!d.sections.length) {
                el.innerHTML = header + `<p class="text-gray-500 text-center py-8">Nenhuma aplicação cadastrada</p>`;
                return;
            }

            const sections = d.sections.map((sec, si) => `
                <div class="mb-4">
                    <div style="display:flex;justify-content:space-between;align-items:baseline;margin:0 4px 8px;">
                        <h3 class="font-bold" style="font-size:1rem;">${_invEsc(sec.investment_type)}</h3>
                        <span class="text-xs" style="color:${t.sub};">líquido ${_invMoney(sec.net_value)}</span>
                    </div>
                    ${sec.institutions.map((inst, ii) => _invInstitutionCard(inst, si, ii, t)).join('')}
                </div>`).join('');

            el.innerHTML = header + sections + _invMonthlyTable(d, t) + _invIrFootnote(d, t);
        }

        function _invInstitutionCard(inst, si, ii, t) {
            const key = `${si}:${inst.institution}`;
            const open = window._inv.expanded.has(key);
            const avail = Math.max(0, inst.available);
            const head = `
                <div onclick="_invToggle('${si}', ${ii})" style="display:flex;align-items:center;gap:10px;cursor:pointer;">
                    ${_invIcon(inst.institution_icon, 32)}
                    <div style="flex:1;min-width:0;">
                        <p class="font-bold" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${_invEsc(inst.institution)}</p>
                        <p class="text-xs" style="color:${t.sub};">Aplicado ${_invMoney(inst.applied)} · rend. ${_invMoney(inst.gain)}</p>
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                        <p class="font-bold">${_invMoney(inst.net_value)}</p>
                        <p class="text-xs" style="color:${inst.available >= 0 ? t.green : t.red};">pode sacar ${_invMoney(avail)}</p>
                    </div>
                    <span style="color:${t.sub};font-size:12px;transition:transform .2s;transform:rotate(${open ? 90 : 0}deg);">❯</span>
                </div>`;
            return `<div class="bg-white rounded-lg shadow p-4 mb-3">${head}${open ? _invInstitutionDetail(inst, si, ii, t) : ''}</div>`;
        }

        function _invInstitutionDetail(inst, si, ii, t) {
            const row = a => `
                <div style="display:flex;justify-content:space-between;gap:8px;padding:10px 0;border-top:1px solid ${t.border};">
                    <div style="min-width:0;">
                        <p class="text-sm font-medium">${_invDate(a.application_date)} · ${_invMoney(a.amount)}</p>
                        <p class="text-xs" style="color:${t.sub};">${fmtPct(a.cdi_pct, a.cdi_pct % 1 ? 2 : 0)}% do CDI · ${a.days} dia${a.days === 1 ? '' : 's'} · IR ${fmtPct(a.ir_rate, 1)}%</p>
                        ${a.redeemed_pct > 0.01 ? `<p class="text-xs" style="color:${t.sub};">${a.redeemed_pct >= 99.99 ? 'Totalmente resgatada' : `${fmtPct(a.redeemed_pct, 1)}% resgatado`}</p>` : ''}
                        ${a.notes ? `<p class="text-xs" style="color:${t.sub};">${_invEsc(a.notes)}</p>` : ''}
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                        <p class="text-sm font-bold">${_invMoney(a.net_value)}</p>
                        <p class="text-xs" style="color:${t.sub};">bruto ${_invMoney(a.gross_value)}</p>
                        <p class="text-xs" style="color:${t.sub};">IR ${_invMoney(a.ir)}</p>
                        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:2px;">
                            <button onclick="showInvestmentModal(${a.id})" class="text-sm">✏️</button>
                            <button onclick="deleteInvestment(${a.id})" class="text-sm">🗑️</button>
                        </div>
                    </div>
                </div>`;
            const isDone = a => a.redeemed_pct >= 99.99;
            const done = inst.applications.filter(isDone);
            const doneOpen = window._inv.redeemedOpen.has(`${si}:${inst.institution}`);
            const apps = inst.applications.filter(a => !isDone(a)).map(row).join('') + (done.length ? `
                <div onclick="_invToggleRedeemed(${si}, ${ii})" style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid ${t.border};cursor:pointer;">
                    <span class="text-xs font-medium" style="color:${t.sub};">Totalmente resgatadas (${done.length})</span>
                    <span style="color:${t.sub};font-size:12px;transition:transform .2s;transform:rotate(${doneOpen ? 90 : 0}deg);">❯</span>
                </div>
                ${doneOpen ? done.map(row).join('') : ''}` : '');

            const wds = inst.withdrawals.length ? `
                <p class="text-xs font-medium" style="color:${t.sub};margin:12px 0 2px;">Resgates</p>
                ${inst.withdrawals.map(w => `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid ${t.border};">
                        <div>
                            <p class="text-sm">${_invDate(w.withdrawal_date)} · bruto ${_invMoney(w.gross)}</p>
                            <p class="text-xs" style="color:${t.sub};">${w.application_date ? `da aplicação de ${_invDate(w.application_date)}` : 'automático (menor IR)'}${w.is_net ? ' · informado pelo líquido' : ''}</p>
                            <p class="text-xs" style="color:${t.sub};">IR ${_invMoney(w.ir)} · líquido ${_invMoney(w.net)}</p>
                        </div>
                        <div style="display:flex;gap:10px;flex-shrink:0;">
                            <button onclick="showInvestmentWithdrawalModal(${si}, ${ii}, ${w.id})" class="text-sm">✏️</button>
                            <button onclick="deleteInvestmentWithdrawal(${w.id})" class="text-sm">🗑️</button>
                        </div>
                    </div>`).join('')}` : '';

            const suggestion = inst.available > 0.005
                ? `Para sacar <b>${_invMoney(inst.available)}</b> líquido sem perder para a inflação, resgate <b>${_invMoney(inst.suggest_gross)}</b> bruto (IR ${_invMoney(inst.suggest_ir)}, saindo primeiro das aplicações com menor alíquota).`
                : `Os rendimentos líquidos ainda não superam a inflação acumulada — nada a sacar sem perder poder de compra.`;

            return `
                <div style="margin-top:12px;">
                    ${apps}
                    ${wds}
                    <div style="margin-top:12px;padding:10px 12px;border-radius:10px;background:${t.soft};">
                        <p class="text-xs" style="color:${t.txt};line-height:1.5;">${suggestion}</p>
                        <button onclick="showInvestmentWithdrawalModal(${si}, ${ii})" style="margin-top:8px;background:transparent;color:${t.blue};border:1px solid ${t.border};border-radius:16px;padding:5px 12px;font-size:12px;font-weight:500;cursor:pointer;">Registrar resgate</button>
                    </div>
                </div>`;
        }

        window._invToggle = function(si, ii) {
            const inst = window._inv.data.sections[si].institutions[ii];
            const key = `${si}:${inst.institution}`;
            window._inv.expanded.has(key) ? window._inv.expanded.delete(key) : window._inv.expanded.add(key);
            _invRender();
        };

        window._invToggleRedeemed = function(si, ii) {
            const key = `${si}:${window._inv.data.sections[si].institutions[ii].institution}`;
            window._inv.redeemedOpen.has(key) ? window._inv.redeemedOpen.delete(key) : window._inv.redeemedOpen.add(key);
            _invRender();
        };

        function _invMonthlyTable(d, t) {
            if (!d.months.length) return '';
            const rows = [...d.months].reverse().map(m => `
                <tr style="border-top:1px solid ${t.border};">
                    <td style="padding:8px 4px;white-space:nowrap;">
                        <span class="font-medium">${_invMonth(m.month)}</span>
                    </td>
                    <td style="padding:8px 4px;text-align:right;white-space:nowrap;">
                        ${_invMoney(m.net_yield)}
                        <br><span style="font-size:10px;color:${t.sub};">bruto ${formatBRL(m.gross_yield)}</span>
                    </td>
                    <td style="padding:8px 4px;text-align:right;white-space:nowrap;">
                        ${fmtPct(m.ipca)}%
                        <br><span style="font-size:10px;color:${t.sub};">${_invMoney(m.inflation)}</span>
                    </td>
                    <td style="padding:8px 4px;text-align:right;white-space:nowrap;font-weight:600;color:${m.above_inflation >= 0 ? t.green : t.red};">
                        ${_invMoney(m.above_inflation)}
                    </td>
                </tr>`).join('');
            return `
                <div class="bg-white rounded-lg shadow p-4 mb-4">
                    <h3 class="font-bold mb-1" style="font-size:1rem;">Rendimento mensal × IPCA</h3>
                    <p class="text-xs mb-2" style="color:${t.sub};">Rendimento líquido de IR menos a correção do capital pelo IPCA do mês. O excedente que não for sacado acumula no "Pode sacar". Só entram meses com IPCA divulgado${d.ipca_last_month ? ` (último: ${_invMonth(d.ipca_last_month)})` : ''}; o rendimento dos meses seguintes passa a contar quando o índice sair.</p>
                    <div style="overflow-x:auto;">
                    <table style="width:100%;font-size:12px;border-collapse:collapse;">
                        <thead><tr style="color:${t.sub};font-size:11px;">
                            <th style="text-align:left;padding:4px;font-weight:500;">Mês</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">Rend. líquido</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">IPCA</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">Acima do IPCA</th>
                        </tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                    </div>
                </div>`;
        }

        function _invIrFootnote(d, t) {
            const byType = {};
            d.ir_rates.forEach(r => (byType[r.investment_type] ||= []).push(r));
            return Object.entries(byType).map(([type, rates]) => `
                <p style="font-size:11px;color:${t.sub};margin:0 4px 16px;">
                    IR ${_invEsc(type)} (sobre o rendimento): ${rates.map(r => r.max_days == null
                        ? `acima de ${r.min_days - 1} dias ${fmtPct(r.rate, 1)}%`
                        : `${r.min_days === 0 ? 'até ' : `${r.min_days}–`}${r.max_days} dias ${fmtPct(r.rate, 1)}%`).join(' · ')}.
                    Valores líquidos consideram o IR de um resgate total hoje. Selic diária usada como proxy do CDI.
                </p>`).join('');
        }

        function _invOpenModal(icon, title, body) {
            const _savedScrollY = window.scrollY;
            document.body.classList.add('modal-open');
            document.body.style.top = `-${_savedScrollY}px`;
            document.getElementById('modalContainer').innerHTML = `
            <div class="modal-overlay fixed inset-0 flex items-center justify-center z-50" style="background:rgba(0,0,0,0.32);backdrop-filter:blur(4px);padding:2rem 1rem;">
              <div class="modal-content bg-white w-full max-w-lg overflow-hidden flex flex-col" style="border-radius:28px;box-shadow:0 4px 8px 3px rgba(60,64,67,0.15),0 1px 3px rgba(60,64,67,0.3);max-height:calc(100vh - 4rem);max-height:calc(100dvh - 4rem);">
                <div style="background:#e8f0fe;padding:1.25rem 1.5rem;border-radius:28px 28px 0 0;flex-shrink:0;">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <div style="display:flex;align-items:center;gap:12px;">
                      <div style="width:40px;height:40px;background:#d2e3fc;border-radius:50%;display:flex;align-items:center;justify-content:center;">
                        <span style="font-size:1.2rem;">${icon}</span>
                      </div>
                      <h2 style="font-size:1.1rem;font-weight:500;color:#202124;margin:0;">${title}</h2>
                    </div>
                    <button onclick="closeModal()" style="width:36px;height:36px;border-radius:50%;background:rgba(0,0,0,0.08);border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:1.1rem;color:#5f6368;">✕</button>
                  </div>
                </div>
                <div style="flex:1;overflow-y:auto;padding:1.5rem;">${body}</div>
              </div>
            </div>`;
        }

        function _invFindApp(id) {
            for (const sec of window._inv.data?.sections || [])
                for (const inst of sec.institutions) {
                    const a = inst.applications.find(x => x.id === id);
                    if (a) return { ...a, investment_type: sec.investment_type, institution: inst.institution };
                }
            return null;
        }

        window.showInvestmentModal = function(id = null) {
            const t = _invTheme();
            const a = id ? _invFindApp(id) : null;
            const d = window._inv.data || { types: ['CDB'], sections: [] };
            const insts = d.sections.flatMap(s => s.institutions);
            const inputStyle = `width:100%;padding:10px 14px;border:1px solid ${t.border};border-radius:10px;font-size:0.95rem;background:${t.inputBg};color:${t.txt};box-sizing:border-box;`;
            const label = txt => `<label style="font-size:0.82rem;color:${t.sub};display:block;margin-bottom:5px;">${txt}</label>`;
            const icon = a?.institution_icon || '';

            _invOpenModal('💹', a ? 'Editar aplicação' : 'Nova aplicação', `
                <form onsubmit="saveInvestment(event, ${id || 'null'})" style="display:flex;flex-direction:column;gap:16px;">
                    <div>
                        ${label('Tipo de investimento')}
                        <select id="inv_type" style="${inputStyle}">
                            ${d.types.map(x => `<option value="${x}" ${(a?.investment_type || 'CDB') === x ? 'selected' : ''}>${x}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        ${label('Instituição')}
                        <div style="display:flex;gap:8px;align-items:center;">
                            <button type="button" onclick="_invToggleGallery()" id="inv_icon_preview" title="Escolher ícone"
                                style="width:46px;height:42px;border:1px solid ${t.border};border-radius:10px;background:${t.inputBg};display:flex;align-items:center;justify-content:center;cursor:pointer;flex-shrink:0;">${_invIcon(icon, 28)}</button>
                            <input type="text" id="inv_institution" list="inv_institutions" value="${_invEsc(a?.institution || '')}" placeholder="Ex: Nubank, Inter..." required
                                oninput="_invInstitutionTyped(this.value)" style="${inputStyle}">
                            <datalist id="inv_institutions">${insts.map(i => `<option value="${_invEsc(i.institution)}">`).join('')}</datalist>
                        </div>
                        <input type="hidden" id="inv_icon" value="${_invEsc(icon)}">
                        <div id="inv_gallery" class="hidden" style="margin-top:10px;border:1px solid ${t.border};border-radius:12px;background:${t.inputBg};padding:10px;max-height:260px;overflow-y:auto;">
                            <div id="inv_gallery_grid" style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px;">
                                <span style="font-size:12px;color:${t.sub};">Carregando...</span>
                            </div>
                        </div>
                    </div>
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                        <div>
                            ${label('% do CDI')}
                            <input type="number" id="inv_cdi" value="${a?.cdi_pct ?? 100}" step="0.01" min="0.01" required style="${inputStyle}">
                        </div>
                        <div>
                            ${label('Valor aplicado (R$)')}
                            <input type="number" id="inv_amount" value="${a?.amount ?? ''}" step="0.01" min="0.01" placeholder="0,00" required style="${inputStyle}">
                        </div>
                    </div>
                    <div>
                        ${label('Data da aplicação')}
                        <input type="date" id="inv_date" value="${a?.application_date || _invToday()}" max="${_invToday()}" required style="${inputStyle}">
                    </div>
                    <div>
                        ${label('Notas (opcional)')}
                        <textarea id="inv_notes" rows="2" placeholder="Ex: vencimento, liquidez..." style="${inputStyle};resize:vertical;">${_invEsc(a?.notes || '')}</textarea>
                    </div>
                    <div id="inv_error" class="hidden" style="color:#d93025;font-size:0.85rem;"></div>
                    <button type="submit" style="width:100%;padding:13px;border:none;border-radius:10px;background:#1a73e8;color:#fff;font-size:0.95rem;font-weight:600;cursor:pointer;">
                        ${a ? 'Salvar alterações' : 'Adicionar aplicação'}
                    </button>
                </form>`);
        };

        window._invSetIcon = function(path) {
            document.getElementById('inv_icon').value = path || '';
            document.getElementById('inv_icon_preview').innerHTML = _invIcon(path, 28);
            document.querySelectorAll('#inv_gallery_grid [data-path]').forEach(el => {
                el.style.borderColor = el.dataset.path === path ? '#1a73e8' : 'transparent';
            });
        };

        window._invInstitutionTyped = function(name) {
            const match = (window._inv.data?.sections || []).flatMap(s => s.institutions)
                .find(i => i.institution.toLowerCase() === name.trim().toLowerCase());
            if (match?.institution_icon) _invSetIcon(match.institution_icon);
        };

        window._invToggleGallery = async function() {
            const gallery = document.getElementById('inv_gallery');
            gallery.classList.toggle('hidden');
            if (gallery.classList.contains('hidden') || gallery.dataset.loaded) return;
            const t = _invTheme();
            try {
                const { icons } = await api(`${API}/payment-methods/icons-library`);
                const current = document.getElementById('inv_icon').value;
                const sorted = [...icons].sort((a, b) => a.split('/').pop().toLowerCase().localeCompare(b.split('/').pop().toLowerCase()));
                document.getElementById('inv_gallery_grid').innerHTML = sorted.map(path => `
                    <div data-path="${_invEsc(path)}" onclick="_invSetIcon(this.dataset.path)"
                        style="height:48px;border-radius:10px;border:2px solid ${path === current ? '#1a73e8' : 'transparent'};background:${t.soft};display:flex;align-items:center;justify-content:center;cursor:pointer;">
                        <img src="${_invEsc(path)}" style="width:30px;height:30px;object-fit:contain;pointer-events:none;">
                    </div>`).join('');
                gallery.dataset.loaded = '1';
            } catch (e) {
                document.getElementById('inv_gallery_grid').innerHTML = `<span style="font-size:12px;color:#d93025;">Erro ao carregar ícones</span>`;
            }
        };

        window.saveInvestment = async function(event, id) {
            event.preventDefault();
            const errEl = document.getElementById('inv_error');
            const body = {
                investment_type: document.getElementById('inv_type').value,
                institution: document.getElementById('inv_institution').value.trim(),
                institution_icon: document.getElementById('inv_icon').value || null,
                cdi_pct: parseFloat(document.getElementById('inv_cdi').value),
                amount: parseFloat(document.getElementById('inv_amount').value),
                application_date: document.getElementById('inv_date').value,
                notes: document.getElementById('inv_notes').value.trim() || null,
            };
            try {
                await api(`${API}/investments${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
                closeModal();
                loadInvestments();
            } catch (e) {
                errEl.textContent = e.message || 'Erro ao salvar';
                errEl.classList.remove('hidden');
            }
        };

        window.deleteInvestment = async function(id) {
            if (!confirm('Excluir esta aplicação?')) return;
            try {
                await api(`${API}/investments/${id}`, { method: 'DELETE' });
                loadInvestments();
            } catch (e) { alert(e.message); }
        };

        window.showInvestmentWithdrawalModal = function(si, ii, wid = null) {
            const t = _invTheme();
            const sec = window._inv.data.sections[si];
            const inst = sec.institutions[ii];
            const w = wid ? inst.withdrawals.find(x => x.id === wid) : null;
            window._inv.withdrawTarget = { investment_type: sec.investment_type, institution: inst.institution };
            window._inv.withdrawEditId = w ? w.id : null;
            const inputStyle = `width:100%;padding:10px 14px;border:1px solid ${t.border};border-radius:10px;font-size:0.95rem;background:${t.inputBg};color:${t.txt};box-sizing:border-box;`;
            const label = txt => `<label style="font-size:0.82rem;color:${t.sub};display:block;margin-bottom:5px;">${txt}</label>`;
            const suggested = inst.suggest_gross > 0 ? inst.suggest_gross.toFixed(2) : '';

            _invOpenModal('🏧', w ? 'Editar resgate' : 'Registrar resgate', `
                <form onsubmit="saveInvestmentWithdrawal(event)" style="display:flex;flex-direction:column;gap:16px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        ${_invIcon(inst.institution_icon, 30)}
                        <div>
                            <p class="font-bold">${_invEsc(inst.institution)}</p>
                            <p class="text-xs" style="color:${t.sub};">${_invEsc(sec.investment_type)} · saldo bruto ${_invMoney(inst.gross_value)}</p>
                        </div>
                    </div>
                    <div>
                        ${label('Aplicação')}
                        <select id="invw_app" style="${inputStyle}">
                            <option value="">Automático (menor IR, como o banco)</option>
                            ${inst.applications.map(a => `<option value="${a.id}" ${w?.investment_id === a.id ? 'selected' : ''}>${_invDate(a.application_date)} · ${_invMoney(a.amount)} · ${fmtPct(a.cdi_pct, a.cdi_pct % 1 ? 2 : 0)}% CDI</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        ${label('Valor resgatado (R$)')}
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                            <input type="number" id="invw_amount" value="${w ? w.amount : suggested}" step="0.01" min="0.01" required style="${inputStyle}">
                            <select id="invw_kind" style="${inputStyle}">
                                <option value="gross" ${w?.is_net ? '' : 'selected'}>Bruto</option>
                                <option value="net" ${w?.is_net ? 'selected' : ''}>Líquido (creditado)</option>
                            </select>
                        </div>
                        <p style="font-size:11px;color:${t.sub};margin-top:5px;">Use "Líquido" com o valor que caiu na conta corrente; o app calcula o bruto e o IR.</p>
                        <p style="font-size:11px;color:${t.sub};margin-top:5px;">No automático, o resgate sai primeiro das aplicações com menor alíquota de IR e, no empate, das mais recentes (com menos de 30 dias por último, por causa do IOF). ${suggested && !w ? `Sugestão: ${_invMoney(inst.suggest_gross)} bruto ≈ ${_invMoney(inst.available)} líquido, só o que excede a inflação.` : ''}</p>
                    </div>
                    <div>
                        ${label('Data do resgate')}
                        <input type="date" id="invw_date" value="${w?.withdrawal_date || _invToday()}" max="${_invToday()}" required style="${inputStyle}">
                    </div>
                    <div id="invw_error" class="hidden" style="color:#d93025;font-size:0.85rem;"></div>
                    <button type="submit" style="width:100%;padding:13px;border:none;border-radius:10px;background:#1a73e8;color:#fff;font-size:0.95rem;font-weight:600;cursor:pointer;">${w ? 'Salvar alterações' : 'Registrar resgate'}</button>
                </form>`);
        };

        window.saveInvestmentWithdrawal = async function(event) {
            event.preventDefault();
            const errEl = document.getElementById('invw_error');
            const body = {
                ...window._inv.withdrawTarget,
                amount: parseFloat(document.getElementById('invw_amount').value),
                is_net: document.getElementById('invw_kind').value === 'net',
                withdrawal_date: document.getElementById('invw_date').value,
                investment_id: parseInt(document.getElementById('invw_app').value) || null,
            };
            try {
                const id = window._inv.withdrawEditId;
                await api(`${API}/investments/withdrawals${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) });
                closeModal();
                loadInvestments();
            } catch (e) {
                errEl.textContent = e.message || 'Erro ao salvar';
                errEl.classList.remove('hidden');
            }
        };

        window.deleteInvestmentWithdrawal = async function(id) {
            if (!confirm('Excluir este resgate?')) return;
            try {
                await api(`${API}/investments/withdrawals/${id}`, { method: 'DELETE' });
                loadInvestments();
            } catch (e) { alert(e.message); }
        };
