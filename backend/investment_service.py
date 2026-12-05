"""Rentabilidade de investimentos (CDB % do CDI), IR regressivo, ordem de resgate e proteção contra a inflação.

Modelo (por "carteira" = tipo de investimento + instituição):
- Cada aplicação rende, a cada dia útil d, `valor × selic_d% × cdi_pct%` (Selic como proxy do CDI).
  O dia da aplicação rende; o dia do resgate e "hoje" não (valor de abertura do dia).
- Resgates (valor bruto) saem de uma aplicação específica, quando informada, ou seguem a ordem do
  banco: menor alíquota de IR primeiro; no empate, a aplicação mais recente (menos rendimento
  embutido); aplicações com menos de 30 dias (IOF) por último. Dentro de cada aplicação o resgate é
  proporcional e o IR incide só sobre a parcela de rendimento, com a alíquota pelos dias corridos
  daquela aplicação.
- Valor líquido = valor bruto − IR que seria pago resgatando tudo naquela data.
- Base protegida: soma dos aportes corrigida mês a mês pelo IPCA. O que exceder essa base
  (valor líquido − base) é o que pode ser sacado sem perder poder de compra. Saques acima do
  excedente reduzem a base.
- Só contam meses fechados com IPCA divulgado. O rendimento de meses sem IPCA (inclusive o mês
  corrente) fica integralmente na base até o índice sair.
"""
from datetime import date, timedelta

IR_SEED_SQL = """
INSERT INTO ir_tax_rates (investment_type, min_days, max_days, rate)
SELECT * FROM (VALUES
    ('CDB', 0,   180,  22.50),
    ('CDB', 181, 360,  20.00),
    ('CDB', 361, 720,  17.50),
    ('CDB', 721, NULL::int, 15.00)
) v(investment_type, min_days, max_days, rate)
WHERE NOT EXISTS (SELECT 1 FROM ir_tax_rates WHERE investment_type = 'CDB')
"""

_EPS = 1e-9
RESIDUAL_PCT = 0.5  # sobra < 0,5% do aplicado após resgate vinculado = aplicação encerrada


def ir_rate(rates, inv_type: str, days: int) -> float:
    """rates: lista de (tipo, min_days, max_days|None, % )."""
    for t, mn, mx, r in rates:
        if t == inv_type and days >= mn and (mx is None or days <= mx):
            return r
    return 0.0


class _App:
    __slots__ = ("id", "type", "cdi", "amount", "start", "value", "basis")

    def __init__(self, id, type, cdi, amount, start):
        self.id, self.type, self.cdi, self.amount, self.start = id, type, cdi, amount, start
        self.value = self.basis = 0.0


def _net(a: _App, rates, on: date) -> float:
    gain = max(0.0, a.value - a.basis)
    return a.value - gain * ir_rate(rates, a.type, (on - a.start).days) / 100


IOF_DAYS = 30


def redemption_order(active, rates, on: date):
    def key(a):
        days = (on - a.start).days
        return (days < IOF_DAYS, ir_rate(rates, a.type, days), -a.start.toordinal(), -a.id)
    return sorted(active, key=key)


def _redeem(ordered, gross: float, rates, on: date, close_residual=False):
    taken = ir_total = 0.0
    for a in ordered:
        if gross <= _EPS:
            break
        if a.value <= _EPS:
            continue
        take = min(gross, a.value)
        basis_taken = a.basis * take / a.value
        ir_total += max(0.0, take - basis_taken) * ir_rate(rates, a.type, (on - a.start).days) / 100
        a.value -= take
        a.basis -= basis_taken
        if close_residual and a.value < a.amount * RESIDUAL_PCT / 100:
            a.value = a.basis = 0.0  # sobra é desvio do modelo, não dinheiro na conta
        gross -= take
        taken += take
    return taken, ir_total


def gross_for_net(active, net_target: float, rates, on: date, ordered=None) -> float:
    """Valor bruto a resgatar (na ordem do banco, ou em `ordered`) para receber `net_target` líquido."""
    remaining, gross = net_target, 0.0
    for a in (ordered if ordered is not None else redemption_order(active, rates, on)):
        if remaining <= _EPS:
            break
        if a.value <= _EPS:
            continue
        net_full = _net(a, rates, on)
        if remaining <= net_full:
            return gross + remaining * a.value / net_full
        gross += a.value
        remaining -= net_full
    return gross


def simulate_pool(apps, withdrawals, selic: dict, ipca: dict, rates, today: date):
    """
    apps:        [{id, investment_type, cdi_pct, amount, application_date}]
    withdrawals: [{id, amount, withdrawal_date, investment_id|None, is_net}]  (is_net: amount é o líquido creditado)
    selic:       {date: % ao dia}
    ipca:        {YYYYMM: % no mês}
    rates:       [(tipo, min_days, max_days, %)]
    """
    objs = sorted(
        (_App(a["id"], a["investment_type"], a["cdi_pct"], a["amount"], a["application_date"]) for a in apps),
        key=lambda a: (a.start, a.id),
    )
    wds = sorted(withdrawals, key=lambda w: (w["withdrawal_date"], w["id"]))
    active, months, wd_details = [], [], {}
    if not objs or objs[0].start > today:
        return _pool_result(objs, active, months, wd_details, rates, today)

    base = b_start = nv_start = available = 0.0
    acc = dict.fromkeys(("contributions", "gross_yield", "withdrawals_gross", "withdrawals_ir", "withdrawals_net"), 0.0)

    def month_known(y, m):
        return y * 100 + m in ipca and (y, m) != (today.year, today.month)

    def close_month(y, m, snap):
        nonlocal base, b_start, nv_start, available
        nv_end = sum(_net(a, rates, snap) for a in active)
        net_yield = nv_end - nv_start - acc["contributions"] + acc["withdrawals_net"]
        known = month_known(y, m)
        inflation = b_start * ipca[y * 100 + m] / 100 if known else net_yield
        base += inflation
        nv_start, b_start, available = nv_end, base, nv_end - base
        if known:
            months.append({
                "month": f"{y}-{m:02d}",
                "ipca": ipca[y * 100 + m],
                "contributions": acc["contributions"],
                "withdrawals_gross": acc["withdrawals_gross"],
                "withdrawals_ir": acc["withdrawals_ir"],
                "withdrawals_net": acc["withdrawals_net"],
                "gross_yield": acc["gross_yield"],
                "ir": acc["gross_yield"] - net_yield,
                "net_yield": net_yield,
                "inflation": inflation,
                "above_inflation": net_yield - inflation,
                "gross_value": sum(a.value for a in active),
                "net_value": nv_end,
                "protected": base,
                "available": available,
            })
        for k in acc:
            acc[k] = 0.0

    ai = wi = 0
    d = objs[0].start
    cur = (d.year, d.month)
    while d <= today:
        if (d.year, d.month) != cur:
            close_month(*cur, d)
            cur = (d.year, d.month)

        while ai < len(objs) and objs[ai].start == d:
            a = objs[ai]
            a.value = a.basis = a.amount
            active.append(a)
            base += a.amount
            acc["contributions"] += a.amount
            ai += 1

        while wi < len(wds) and wds[wi]["withdrawal_date"] <= d:
            w = wds[wi]
            if month_known(d.year, d.month):
                excess = sum(_net(a, rates, d) for a in active) - base
            else:  # rendimento do mês ainda sem IPCA não conta como excedente
                excess = nv_start + acc["contributions"] - acc["withdrawals_net"] - base
            target = w.get("investment_id")
            ordered = [a for a in active if a.id == target] if target else redemption_order(active, rates, d)
            amount = gross_for_net(active, w["amount"], rates, d, ordered) if w.get("is_net") else w["amount"]
            gross, ir = _redeem(ordered, amount, rates, d, close_residual=bool(target))
            net = gross - ir
            base -= max(0.0, net - max(0.0, excess))
            acc["withdrawals_gross"] += gross
            acc["withdrawals_ir"] += ir
            acc["withdrawals_net"] += net
            wd_details[w["id"]] = {"gross": gross, "ir": ir, "net": net}
            wi += 1

        if d < today:
            r = selic.get(d)
            if r:
                for a in active:
                    inc = a.value * r / 100 * a.cdi / 100
                    a.value += inc
                    acc["gross_yield"] += inc
        d += timedelta(days=1)

    close_month(*cur, today)
    return _pool_result(objs, active, months, wd_details, rates, today, available)


def _pool_result(objs, active, months, wd_details, rates, today, available=0.0):
    started = {a.id for a in active}
    apps_out = []
    for a in objs:
        if a.id in started:
            days = (today - a.start).days
            rate = ir_rate(rates, a.type, days)
            gain = max(0.0, a.value - a.basis)
            ir = gain * rate / 100
            apps_out.append({
                "id": a.id, "started": True, "days": days, "ir_rate": rate,
                "gross_value": a.value, "basis": a.basis, "gain": a.value - a.basis,
                "ir": ir, "net_value": a.value - ir,
                "redeemed_pct": 100 * (1 - a.basis / a.amount) if a.amount else 0.0,
            })
        else:
            apps_out.append({
                "id": a.id, "started": False, "days": 0, "ir_rate": ir_rate(rates, a.type, 0),
                "gross_value": a.amount, "basis": a.amount, "gain": 0.0,
                "ir": 0.0, "net_value": a.amount, "redeemed_pct": 0.0,
            })
    suggest_gross = gross_for_net(active, available, rates, today) if available > 0.005 else 0.0
    return {
        "applications": apps_out,
        "withdrawals": wd_details,
        "months": months,
        "available": available,
        "suggest_gross": suggest_gross,
        "suggest_ir": max(0.0, suggest_gross - available) if suggest_gross else 0.0,
    }


MONTH_SUM_FIELDS = (
    "contributions", "withdrawals_gross", "withdrawals_ir", "withdrawals_net", "gross_yield", "ir",
    "net_yield", "inflation", "above_inflation", "gross_value", "net_value", "protected", "available",
)


def merge_months(pools_months):
    """Soma as séries mensais de várias carteiras. Carteiras que já existiam e não têm o mês
    (iniciadas depois) simplesmente não contribuem."""
    out = {}
    for months in pools_months:
        for m in months:
            t = out.get(m["month"])
            if t is None:
                out[m["month"]] = dict(m)
            else:
                for f in MONTH_SUM_FIELDS:
                    t[f] += m[f]
    return [out[k] for k in sorted(out)]
