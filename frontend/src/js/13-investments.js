        // ── Investimentos ─────────────────────────────────────────────────────
        window._inv = window._inv || { data: null, expanded: new Set(), redeemedOpen: new Set(), withdrawalsOpen: new Set() };

        const _INV_MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
        const _invEsc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const _invMoney = v => `${v < 0 ? '-' : ''}R$ ${formatBRL(Math.abs(v))}`;
        const _invDate = iso => iso ? iso.split('-').reverse().join('/') : '';
        const _invMonth = ym => { const [y, m] = ym.split('-'); return `${_INV_MONTHS[+m - 1]}/${y.slice(2)}`; };
        const _invMonthLong = ym => { const [y, m] = ym.split('-'); return `${_INV_MONTHS[+m - 1].toLowerCase()}/${y}`; };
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
            ? `<img src="${_invEsc(path)}" style="width:${size}px;height:${size}px;object-fit:contain;flex-shrink:0;">`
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
            const real = _invRealReturn(_invActiveMonths(d));
            const netRate = _invNetRate(_invActiveMonths(d));
            // Toggle do tile Líquido vs. IPCA: histórico (todos os meses com aplicação) × 12m (só os meses com
            // aplicação dentro dos últimos 12 meses com IPCA)
            const net12m = window._inv.net12m;
            const netVs = net12m ? _invNetRate(_invActiveMonths(d).filter(m => d.ipca_last_month && m.month > _invMonthsBack(d.ipca_last_month, 12))) : netRate;
            const netFlow = _invNetFlow(d);
            // Toggle do tile: histórico (meses com aplicação) × atual (última Selic diária anualizada vs. IPCA 12 meses)
            const selicNow = window._inv.selicNow;
            const selicVs = selicNow
                ? (d.selic_last_annual != null && d.ipca_12m != null ? ((1 + d.selic_last_annual / 100) / (1 + d.ipca_12m / 100) - 1) * 100 : null)
                : (real ? real.real : null);

            const selicInfo = d.selic_last_date
                ? `Selic ${fmtPct(d.selic_last_annual)}% a.a. · dados até ${_invDate(d.selic_last_date)}`
                : `<span style="color:${t.red};">⚠ Selic diária ainda não carregada — rendimentos aparecerão após a próxima ingestão.</span>`;

            const header = `
                <div class="mb-3 flex items-end gap-2" style="justify-content:space-between;">
                    <p class="text-xs" style="color:${t.sub};">${selicInfo}</p>
                    <button onclick="showInvestmentModal()" style="background:#1a73e8;color:#fff;border:none;border-radius:16px;padding:7px 14px;font-size:13px;font-weight:500;cursor:pointer;flex-shrink:0;">+ Aplicação</button>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px;">
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">💵 Aplicado</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${formatBRL(totalApplied)}</p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">📈 Líquido</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${t.blue} !important;">${formatBRL(totalNet)}${netRate != null ? ` <span style="font-size:0.75rem;font-weight:500;color:${t.txt} !important;">(${fmtPct(netRate.rate, 1)}% a.a.)</span>` : ''}</p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3" onclick="_invToggleSelicMode()" style="cursor:pointer;user-select:none;position:relative;">
                        <span style="position:absolute;top:6px;right:8px;font-size:15px;line-height:1;">🔄</span>
                        <p class="text-xs" style="color:${t.sub};">📊 Selic vs. IPCA a.a.</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;${selicVs != null ? `color:${selicVs >= 0 ? t.green : t.red} !important;` : ''}">${selicVs != null ? `${fmtPct(selicVs, 1)}%` : '—'} <span style="font-size:0.7rem;font-weight:500;color:${t.sub} !important;">${selicNow ? 'atual' : 'histórico'}</span></p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3" onclick="_invToggleNet12m()" style="cursor:pointer;user-select:none;position:relative;">
                        <span style="position:absolute;top:6px;right:8px;font-size:15px;line-height:1;">🔄</span>
                        <p class="text-xs" style="color:${t.sub};">🎯 Líquido vs. IPCA a.a.</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;${netVs ? `color:${netVs.real >= 0 ? t.green : t.red} !important;` : ''}">${netVs ? `${fmtPct(netVs.real, 1)}%` : '—'} <span style="font-size:0.7rem;font-weight:500;color:${t.sub} !important;">${net12m ? '12m' : 'histórico'}</span></p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">⚖️ Variação net</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;${netFlow ? `color:${netFlow.amount >= 0 ? t.green : t.red} !important;` : ''}">${netFlow ? Math.round(netFlow.amount).toLocaleString('pt-BR') : '—'}${netFlow && netFlow.rate != null ? ` <span style="font-size:0.75rem;font-weight:500;color:${t.txt} !important;">(${fmtPct(netFlow.rate, 1)}% a.a.)</span>` : ''}</p>
                    </div>
                    <div class="bg-white rounded-lg shadow p-3">
                        <p class="text-xs" style="color:${t.sub};">🟢 Saque${d.available_month ? ` (${_invMonthLong(d.available_month)})` : ''}</p>
                        <p class="font-bold mt-1" style="font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${d.available >= 0 ? t.green : t.red} !important;">${formatBRL(d.available)}</p>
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

            el.innerHTML = header + sections + _invMonthlyTable(d, t);
        }

        function _invInstitutionCard(inst, si, ii, t) {
            const key = `${si}:${inst.institution}`;
            const open = window._inv.expanded.has(key);
            const month = window._inv.data.available_month;
            const line = (left, right, color) => `
                <div style="display:flex;justify-content:space-between;gap:8px;margin-top:2px;">
                    <span style="font-size:11px;color:${t.sub};white-space:nowrap;">${left}</span>
                    <span style="font-size:11px;color:${color};white-space:nowrap;">${right}</span>
                </div>`;
            const head = `
                <div onclick="_invToggle('${si}', ${ii})" style="cursor:pointer;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        ${_invIcon(inst.institution_icon, 32)}
                        <p class="font-bold" style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${_invEsc(inst.institution)}</p>
                        <p class="font-bold" style="color:${t.blue} !important;white-space:nowrap;">${_invMoney(inst.net_value)}</p>
                        <span style="color:${t.sub};font-size:12px;transition:transform .2s;transform:rotate(${open ? 90 : 0}deg);">❯</span>
                    </div>
                    ${line(`Aplicado ${_invMoney(inst.applied)}`,
                           `saque${month ? ` (${_invMonthLong(month)})` : ''} ${_invMoney(inst.available)}`, inst.available >= 0 ? t.green : t.red)}
                    ${line(`rend. líquido ${_invMoney(inst.net_value - inst.applied)}`,
                           `var. net ${inst.var_net < 0 ? '-' : ''}R$ ${Math.round(Math.abs(inst.var_net)).toLocaleString('pt-BR')}`, inst.var_net >= 0 ? t.green : t.red)}
                </div>`;
            return `<div class="bg-white rounded-lg shadow p-4 mb-3">${head}${open ? _invInstitutionDetail(inst, si, ii, t) : ''}</div>`;
        }

        function _invInstitutionDetail(inst, si, ii, t) {
            const row = a => `
                <div style="display:flex;justify-content:space-between;gap:8px;padding:10px 0;border-top:1px solid ${t.border};">
                    <div style="min-width:0;">
                        <p class="text-sm font-medium">${_invDate(a.application_date)} · ${_invMoney(a.amount)}</p>
                        <p class="text-xs" style="color:${t.sub};">${fmtPct(a.cdi_pct, a.cdi_pct % 1 ? 2 : 0)}% do CDI · ${a.days} dia${a.days === 1 ? '' : 's'} · IR ${fmtPct(a.ir_rate, 1)}%</p>
                        ${a.redeemed_pct > 0.01 || a.closed_date ? `<p class="text-xs" style="color:${t.sub};">${a.closed_date ? `Totalmente resgatada em ${_invDate(a.closed_date)}` : `${fmtPct(a.redeemed_pct, 1)}% resgatado`}</p>` : ''}
                        ${a.notes ? `<p class="text-xs" style="color:${t.sub};">${_invEsc(a.notes)}</p>` : ''}
                    </div>
                    <div style="text-align:right;flex-shrink:0;">
                        ${a.closed_date ? '' : `
                        <p class="text-sm font-bold" style="color:${t.blue} !important;">${_invMoney(a.net_value)}</p>
                        <p class="text-xs" style="color:${t.sub};">bruto ${_invMoney(a.gross_value)}</p>
                        <p class="text-xs" style="color:${t.sub};">IR ${_invMoney(a.ir)}${a.iof > 0.005 ? ` · IOF ${_invMoney(a.iof)}` : ''}</p>`}
                        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:2px;">
                            <button onclick="showInvestmentModal(${a.id})" class="text-sm">✏️</button>
                            <button onclick="deleteInvestment(${a.id})" class="text-sm">🗑️</button>
                        </div>
                    </div>
                </div>`;
            const isDone = a => !!a.closed_date;
            const done = inst.applications.filter(isDone);
            const doneOpen = window._inv.redeemedOpen.has(`${si}:${inst.institution}`);
            const apps = inst.applications.filter(a => !isDone(a)).map(row).join('') + (done.length ? `
                <div onclick="_invToggleRedeemed(${si}, ${ii})" style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid ${t.border};cursor:pointer;">
                    <span class="text-xs font-medium" style="color:${t.sub};">Totalmente resgatadas (${done.length})</span>
                    <span style="color:${t.sub};font-size:12px;transition:transform .2s;transform:rotate(${doneOpen ? 90 : 0}deg);">❯</span>
                </div>
                ${doneOpen ? done.map(row).join('') : ''}` : '');

            const wdsOpen = window._inv.withdrawalsOpen.has(`${si}:${inst.institution}`);
            const wds = inst.withdrawals.length ? `
                <div onclick="_invToggleWithdrawals(${si}, ${ii})" style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-top:1px solid ${t.border};cursor:pointer;">
                    <span class="text-xs font-medium" style="color:${t.sub};">Resgates (${inst.withdrawals.length})</span>
                    <span style="color:${t.sub};font-size:12px;transition:transform .2s;transform:rotate(${wdsOpen ? 90 : 0}deg);">❯</span>
                </div>
                ${!wdsOpen ? '' : inst.withdrawals.map(w => `
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0;border-top:1px solid ${t.border};">
                        <div>
                            <p class="text-sm">${_invDate(w.withdrawal_date)} · ${_invMoney(w.amount)}</p>
                            <p class="text-xs" style="color:${t.sub};">bruto ${_invMoney(w.gross)} · IR ${_invMoney(w.ir)}${w.iof > 0.005 ? ` · IOF ${_invMoney(w.iof)}` : ''}</p>
                        </div>
                        <div style="display:flex;gap:10px;flex-shrink:0;">
                            <button onclick="showInvestmentWithdrawalModal(${si}, ${ii}, ${w.id})" class="text-sm">✏️</button>
                            <button onclick="deleteInvestmentWithdrawal(${w.id})" class="text-sm">🗑️</button>
                        </div>
                    </div>`).join('')}` : '';

            return `
                <div style="margin-top:12px;">
                    ${apps}
                    ${wds}
                    <div style="margin-top:12px;">
                        <button onclick="showInvestmentWithdrawalModal(${si}, ${ii})" style="background:transparent;color:${t.blue};border:1px solid ${t.border};border-radius:16px;padding:5px 12px;font-size:12px;font-weight:500;cursor:pointer;">Registrar resgate</button>
                    </div>
                </div>`;
        }

        window._invToggle = function(si, ii) {
            const inst = window._inv.data.sections[si].institutions[ii];
            const key = `${si}:${inst.institution}`;
            window._inv.expanded.has(key) ? window._inv.expanded.delete(key) : window._inv.expanded.add(key);
            _invRender();
        };

        window._invToggleWithdrawals = function(si, ii) {
            const key = `${si}:${window._inv.data.sections[si].institutions[ii].institution}`;
            window._inv.withdrawalsOpen.has(key) ? window._inv.withdrawalsOpen.delete(key) : window._inv.withdrawalsOpen.add(key);
            _invRender();
        };

        window._invToggleRedeemed = function(si, ii) {
            const key = `${si}:${window._inv.data.sections[si].institutions[ii].institution}`;
            window._inv.redeemedOpen.has(key) ? window._inv.redeemedOpen.delete(key) : window._inv.redeemedOpen.add(key);
            _invRender();
        };

        // Meses com dinheiro aplicado (sem aplicação não há rendimento nem correção a mostrar).
        const _invActiveMonths = d => d.months.filter(m =>
            Math.abs(m.net_yield) >= 0.005 || m.contributions > 0 || m.gross_value >= 1);

        // Selic e IPCA compostos no período, anualizados (base 12 meses), e o ganho real entre eles.
        // Rendimento líquido anualizado: taxa de cada mês = rendimento líquido ÷ capital médio do mês, composta.
        function _invNetRate(months) {
            const ms = months.filter(m => m.avg_capital > 0.5);
            if (!ms.length) return null;
            const f = ms.reduce((x, m) => x * (1 + m.net_yield / m.avg_capital), 1);
            const fi = ms.reduce((x, m) => x * (1 + m.ipca / 100), 1);
            const ann = x => (Math.pow(x, 12 / ms.length) - 1) * 100;
            return { rate: ann(f), real: ann(f / fi) };  // real: (1 + líquido) ÷ (1 + IPCA) − 1
        }

        // Variação net: rendimento acima do IPCA − resgates (0 = sacou exatamente o rendimento real; positivo =
        // a reserva cresce; negativo = consumiu capital), em % dos aportes, dividido pelos anos em que havia
        // dinheiro aplicado (dias cobertos por ao menos uma aplicação, da aplicação ao resgate que a esgotou,
        // até o último dia do último mês com IPCA; ÷ 365). Aportes e resgates depois do corte ficam de fora.
        // Dias (corridos) em que ao menos uma aplicação existia, até `cut` — períodos sem aplicação ficam de fora.
        function _invActiveDays(apps, cut) {
            const day = s => Date.UTC(...s.split('-').map((v, i) => i === 1 ? v - 1 : +v)) / 864e5;
            const spans = apps.map(a => [day(a.application_date), day(a.closed_date && a.closed_date < cut ? a.closed_date : cut)])
                .sort((x, y) => x[0] - y[0]);
            let total = 0, s0 = null, e0 = null;
            for (const [s, e] of spans) {
                if (e0 === null || s > e0) { if (e0 !== null) total += e0 - s0; s0 = s; e0 = e; }
                else e0 = Math.max(e0, e);
            }
            return e0 === null ? 0 : total + (e0 - s0);
        }

        function _invNetFlow(d) {
            if (!d.ipca_last_month) return null;
            const [cy, cm] = d.ipca_last_month.split('-').map(Number);
            const cut = `${d.ipca_last_month}-${String(new Date(cy, cm, 0).getDate()).padStart(2, '0')}`;
            const insts = d.sections.flatMap(s => s.institutions);
            const apps = insts.flatMap(i => i.applications).filter(a => a.application_date <= cut);
            if (!apps.length) return null;
            const contributions = apps.reduce((s, a) => s + a.amount, 0);
            const withdrawals = insts.flatMap(i => i.withdrawals)
                .filter(w => w.withdrawal_date <= cut).reduce((s, w) => s + w.amount, 0);
            const above = d.months.reduce((s, m) => s + m.above_inflation, 0);
            const years = _invActiveDays(apps, cut) / 365;
            const amount = above - withdrawals;
            return { amount, rate: years > 0 ? amount / contributions / years * 100 : null };
        }

        function _invRealReturn(months) {
            const ms = months.filter(m => m.selic != null);
            if (!ms.length) return null;
            const fs = ms.reduce((f, m) => f * (1 + m.selic / 100), 1);
            const fi = ms.reduce((f, m) => f * (1 + m.ipca / 100), 1);
            const ann = f => (Math.pow(f, 12 / ms.length) - 1) * 100;
            return { months: ms.length, selic: ann(fs), ipca: ann(fi), real: (Math.pow(fs / fi, 12 / ms.length) - 1) * 100 };
        }

        // 'YYYY-MM' n meses antes
        const _invMonthsBack = (ym, n) => { const [y, m] = ym.split('-').map(Number); const t = y * 12 + (m - 1) - n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; };
        window._inv.net12m = (() => { try { return localStorage.getItem('inv_net_12m') === '1'; } catch (e) { return false; } })();
        window._invToggleNet12m = function() {
            window._inv.net12m = !window._inv.net12m;
            try { localStorage.setItem('inv_net_12m', window._inv.net12m ? '1' : '0'); } catch (e) {}
            _invRender();
        };
        window._inv.selicNow = (() => { try { return localStorage.getItem('inv_selic_now') === '1'; } catch (e) { return false; } })();
        window._invToggleSelicMode = function() {
            window._inv.selicNow = !window._inv.selicNow;
            try { localStorage.setItem('inv_selic_now', window._inv.selicNow ? '1' : '0'); } catch (e) {}
            _invRender();
        };

        window._invToggleYear = function(y) {
            const open = window._inv.yearsOpen;
            open.has(y) ? open.delete(y) : open.add(y);
            _invRender();
        };

        function _invMonthlyTable(d, t) {
            const months = _invActiveMonths(d);
            if (!months.length) return '';
            const years = [...new Set(months.map(m => m.month.slice(0, 4)))].sort().reverse();
            window._inv.yearsOpen ||= new Set([years[0]]);
            const cell = 'padding:8px 4px;text-align:right;white-space:nowrap;';
            const pct = v => v != null ? `${fmtPct(v)}%` : '—';
            const money = (v, bold) => `<td style="${cell}${bold ? 'font-weight:600;' : ''}color:${v >= 0 ? t.green : t.red};">${_invMoney(v)}</td>`;
            const body = years.map(y => {
                const ms = months.filter(m => m.month.startsWith(y)).reverse();
                const open = window._inv.yearsOpen.has(y);
                const sum = f => ms.reduce((s, m) => s + m[f], 0);
                const acc = f => ms.some(m => m[f] == null) ? null : (ms.reduce((x, m) => x * (1 + m[f] / 100), 1) - 1) * 100;
                const head = `
                    <tr onclick="_invToggleYear('${y}')" style="border-top:1px solid ${t.border};cursor:pointer;background:${t.soft};">
                        <td style="padding:8px 4px;white-space:nowrap;font-weight:700;">
                            <span style="display:inline-block;font-size:10px;color:${t.sub};transition:transform .2s;transform:rotate(${open ? 90 : 0}deg);">❯</span> ${y}
                        </td>
                        <td style="${cell}font-weight:600;">${_invMoney(sum('net_yield'))}</td>
                        <td style="${cell}font-weight:600;">${pct(acc('selic'))}</td>
                        <td style="${cell}font-weight:600;">${pct(acc('ipca'))}</td>
                        ${money(sum('above_inflation'), true)}
                    </tr>`;
                const rows = !open ? '' : ms.map(m => `
                    <tr style="border-top:1px solid ${t.border};">
                        <td style="padding:8px 4px 8px 18px;white-space:nowrap;">${_invMonth(m.month)}</td>
                        <td style="${cell}">${_invMoney(m.net_yield)}</td>
                        <td style="${cell}">${pct(m.selic)}</td>
                        <td style="${cell}">${pct(m.ipca)}</td>
                        ${money(m.above_inflation, false)}
                    </tr>`).join('');
                return head + rows;
            }).join('');
            return `
                <div class="bg-white rounded-lg shadow p-4 mb-4">
                    <h3 class="font-bold mb-2" style="font-size:1rem;">Rendimento mensal</h3>
                    <div style="overflow-x:auto;">
                    <table style="width:100%;font-size:12px;border-collapse:collapse;">
                        <thead><tr style="color:${t.sub};font-size:11px;">
                            <th style="text-align:left;padding:4px;font-weight:500;">Mês</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">Rend. líquido</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">Selic</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">IPCA</th>
                            <th style="text-align:right;padding:4px;font-weight:500;">Acima do IPCA</th>
                        </tr></thead>
                        <tbody>${body}</tbody>
                    </table>
                    </div>
                </div>`;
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

            _invOpenModal('🪙', a ? 'Editar aplicação' : 'Nova aplicação', `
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
            const suggested = inst.available > 0.005 ? inst.available.toFixed(2) : '';

            _invOpenModal('🏧', w ? 'Editar resgate' : 'Registrar resgate', `
                <form onsubmit="saveInvestmentWithdrawal(event)" style="display:flex;flex-direction:column;gap:16px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        ${_invIcon(inst.institution_icon, 30)}
                        <div>
                            <p class="font-bold">${_invEsc(inst.institution)}</p>
                            <p class="text-xs" style="color:${t.sub};">${_invEsc(sec.investment_type)} · saldo líquido ${_invMoney(inst.net_value)}</p>
                        </div>
                    </div>
                    <div>
                        ${label('Valor do resgate (R$)')}
                        <input type="number" id="invw_amount" value="${w ? w.amount : suggested}" step="0.01" min="0.01" required style="${inputStyle}">
                        <p style="font-size:11px;color:${t.sub};margin-top:5px;">O valor que caiu na conta (o "líquido" do comprovante). O app calcula o IR e de quais aplicações o resgate sai, na mesma ordem do banco.</p>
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
                withdrawal_date: document.getElementById('invw_date').value,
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
