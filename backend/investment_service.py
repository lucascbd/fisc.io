"""Rentabilidade de investimentos (CDB % do CDI), IR regressivo, ordem de resgate e proteção contra a inflação.

Modelo (por "carteira" = tipo de investimento + instituição):
- Cada aplicação rende, a cada dia útil d, `valor × selic_d% × cdi_pct%` (Selic como proxy do CDI).
  O dia da aplicação rende; o dia do resgate e "hoje" não (valor de abertura do dia).
- Resgates são informados pelo valor líquido e seguem a ordem do banco: menor alíquota de IR
  primeiro; no empate, a aplicação mais recente (menos rendimento embutido); aplicações com menos de
  30 dias (IOF) por último. O bruto é calculado a partir do líquido; dentro de cada aplicação o
  resgate é proporcional e os impostos incidem só sobre a parcela de rendimento, pelos dias
  corridos daquela aplicação: IOF regressivo nos primeiros 29 dias e IR sobre (rendimento − IOF).
- Valor líquido = valor bruto − IR − IOF que seriam pagos resgatando tudo naquela data.
- Base protegida: soma dos aportes corrigida pelo IPCA, pro rata pelos dias corridos em que o
  dinheiro ficou aplicado no mês (resgatado no dia 5, só paga 5 dias de inflação). O que exceder
  essa base (valor líquido − base) é o que pode ser sacado sem perder poder de compra. Saques acima
  do excedente reduzem a base; quando todas as aplicações se esgotam, a base volta a zero.
- Vencimento: na data de vencimento o banco paga a aplicação inteira (líquido de IR/IOF). Não é
  resgate: sai da carteira levando a sua parte proporcional da base protegida, sem consumir o
  excedente das outras aplicações nem entrar como saque.
- Só contam meses fechados com IPCA divulgado. O rendimento de meses sem IPCA (inclusive o mês
  corrente) fica integralmente na base até o índice sair.
"""
import calendar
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

# IOF regressivo (Decreto 6.306/2007): % do rendimento por dias corridos (0–29); a partir de 30, isento.
IOF_TABLE = (100, 96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50,
             46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3)


def ir_rate(rates, inv_type: str, days: int) -> float:
    """rates: lista de (tipo, min_days, max_days|None, % )."""
    for t, mn, mx, r in rates:
        if t == inv_type and days >= mn and (mx is None or days <= mx):
            return r
    return 0.0


def iof_rate(days: int) -> float:
    return float(IOF_TABLE[days]) if 0 <= days < len(IOF_TABLE) else 0.0


def _taxes(a, gain: float, rates, on: date):
    """(IR, IOF) sobre `gain` de rendimento da aplicação `a` resgatado em `on`."""
    if gain <= 0:
        return 0.0, 0.0
    days = (on - a.start).days
    iof = gain * iof_rate(days) / 100
    return (gain - iof) * ir_rate(rates, a.type, days) / 100, iof


class _App:
    __slots__ = ("id", "type", "cdi", "amount", "start", "maturity", "value", "basis", "last_redeemed", "matured")

    def __init__(self, id, type, cdi, amount, start, maturity=None):
        self.id, self.type, self.cdi, self.amount, self.start, self.maturity = id, type, cdi, amount, start, maturity
        self.value = self.basis = 0.0
        self.last_redeemed = None
        self.matured = None  # {"date", "gross", "ir", "iof", "net"} quando venceu


def _net(a: _App, rates, on: date) -> float:
    ir, iof = _taxes(a, a.value - a.basis, rates, on)
    return a.value - ir - iof


IOF_DAYS = 30
CLOSED_BELOW = 1.0  # saldo bruto abaixo disso = aplicação esgotada (o banco resgata em unidades inteiras)


def redemption_order(active, rates, on: date):
    def key(a):
        days = (on - a.start).days
        return (days < IOF_DAYS, ir_rate(rates, a.type, days), -a.start.toordinal(), -a.id)
    return sorted(active, key=key)


def _redeem(ordered, gross: float, rates, on: date):
    taken = ir_total = iof_total = 0.0
    for a in ordered:
        if gross <= _EPS:
            break
        if a.value <= _EPS:
            continue
        take = min(gross, a.value)
        basis_taken = a.basis * take / a.value
        ir, iof = _taxes(a, take - basis_taken, rates, on)
        ir_total += ir
        iof_total += iof
        a.value -= take
        a.basis -= basis_taken
        a.last_redeemed = on
        gross -= take
        taken += take
    return taken, ir_total, iof_total


def gross_for_net(ordered, net_target: float, rates, on: date) -> float:
    """Valor bruto a resgatar, na ordem dada, para receber `net_target` líquido."""
    remaining, gross = net_target, 0.0
    for a in ordered:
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
    apps:        [{id, investment_type, cdi_pct, amount, application_date, maturity_date?}]
    withdrawals: [{id, amount (líquido), withdrawal_date}]
    selic:       {date: % ao dia}
    ipca:        {YYYYMM: % no mês}
    rates:       [(tipo, min_days, max_days, %)]
    """
    objs = sorted(
        (_App(a["id"], a["investment_type"], a["cdi_pct"], a["amount"], a["application_date"],
              a.get("maturity_date")) for a in apps),
        key=lambda a: (a.start, a.id),
    )
    wds = sorted(withdrawals, key=lambda w: (w["withdrawal_date"], w["id"]))
    active, months, wd_details = [], [], {}
    if not objs or objs[0].start > today:
        return _pool_result(objs, active, months, wd_details, rates, today)

    # accrued: inflação do mês corrente já incorrida (base × IPCA diário pro rata), ainda não somada à base.
    base = accrued = month_infl = nv_start = available = nv_days = 0.0
    acc = dict.fromkeys(("contributions", "gross_yield", "withdrawals_gross", "withdrawals_ir", "withdrawals_iof",
                         "withdrawals_net", "maturities_net"), 0.0)

    def month_known(y, m):
        return y * 100 + m in ipca and (y, m) != (today.year, today.month)

    def pool_empty():
        return sum(a.value for a in active) < CLOSED_BELOW

    def close_month(y, m, snap):
        nonlocal base, accrued, month_infl, nv_start, available, nv_days
        nv_end = sum(_net(a, rates, snap) for a in active)
        net_yield = nv_end - nv_start - acc["contributions"] + acc["withdrawals_net"] + acc["maturities_net"]
        known = month_known(y, m)
        inflation = month_infl + accrued if known else net_yield
        base += accrued if known else net_yield
        accrued = month_infl = 0.0
        if pool_empty():
            base = 0.0
        nv_start, available = nv_end, nv_end - base
        if known:
            months.append({
                "month": f"{y}-{m:02d}",
                "ipca": ipca[y * 100 + m],
                "contributions": acc["contributions"],
                "withdrawals_gross": acc["withdrawals_gross"],
                "withdrawals_ir": acc["withdrawals_ir"],
                "withdrawals_iof": acc["withdrawals_iof"],
                "withdrawals_net": acc["withdrawals_net"],
                "maturities_net": acc["maturities_net"],
                "gross_yield": acc["gross_yield"],
                "ir": acc["gross_yield"] - net_yield,
                "net_yield": net_yield,
                # capital médio do mês (valor líquido ao fim de cada dia ÷ dias do mês): base da taxa mensal
                "avg_capital": nv_days / calendar.monthrange(y, m)[1],
                "inflation": inflation,
                "above_inflation": net_yield - inflation,
                "gross_value": sum(a.value for a in active),
                "net_value": nv_end,
                "protected": base,
                "available": available,
            })
        nv_days = 0.0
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

        # Vencimentos do dia: pagos antes dos resgates; levam só a sua parte da base protegida.
        due = [a for a in active if a.maturity and a.maturity <= d and not a.matured and a.value > _EPS]
        if due:
            base += accrued
            month_infl += accrued
            accrued = 0.0
            total = sum(_net(a, rates, d) for a in active)
            for a in due:
                ir, iof = _taxes(a, a.value - a.basis, rates, d)
                net = a.value - ir - iof
                if total > _EPS:
                    base -= base * net / total
                total -= net
                a.matured = {"date": d, "gross": a.value, "ir": ir, "iof": iof, "net": net}
                a.value = a.basis = 0.0
                acc["maturities_net"] += net
            if pool_empty():
                base = 0.0

        while wi < len(wds) and wds[wi]["withdrawal_date"] <= d:
            w = wds[wi]
            base += accrued  # incorpora a inflação incorrida até hoje antes de abater o saque
            month_infl += accrued
            accrued = 0.0
            if month_known(d.year, d.month):
                excess = sum(_net(a, rates, d) for a in active) - base
            else:  # rendimento do mês ainda sem IPCA não conta como excedente
                excess = nv_start + acc["contributions"] - acc["withdrawals_net"] - acc["maturities_net"] - base
            ordered = redemption_order(active, rates, d)
            gross, ir, iof = _redeem(ordered, gross_for_net(ordered, w["amount"], rates, d), rates, d)
            net = gross - ir - iof
            base -= max(0.0, net - max(0.0, excess))
            if pool_empty():
                base = 0.0
            acc["withdrawals_gross"] += gross
            acc["withdrawals_ir"] += ir
            acc["withdrawals_iof"] += iof
            acc["withdrawals_net"] += net
            wd_details[w["id"]] = {"gross": gross, "ir": ir, "iof": iof, "net": net}
            wi += 1

        nv_days += sum(_net(a, rates, d) for a in active)
        if month_known(d.year, d.month):  # inflação do dia sobre o que ficou aplicado
            accrued += base * ipca[d.year * 100 + d.month] / 100 / calendar.monthrange(d.year, d.month)[1]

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
            # Esgotada (sobra < R$ 1): os dias param na data do último resgate. Vencida: param no vencimento.
            mat = a.matured
            closed = None if mat else (
                a.last_redeemed if a.last_redeemed and (a.value < CLOSED_BELOW or a.basis <= a.amount * 1e-4) else None)
            days = ((mat["date"] if mat else closed or today) - a.start).days
            rate = ir_rate(rates, a.type, days)
            ir, iof = _taxes(a, a.value - a.basis, rates, today)
            apps_out.append({
                "id": a.id, "started": True, "days": days, "ir_rate": rate,
                "gross_value": a.value, "basis": a.basis, "gain": a.value - a.basis,
                "ir": ir, "iof": iof, "net_value": a.value - ir - iof,
                "redeemed_pct": 100 * (1 - a.basis / a.amount) if a.amount else 0.0,
                "closed_date": closed.isoformat() if closed else None,
                "matured_date": mat["date"].isoformat() if mat else None,
                "matured_gross": mat["gross"] if mat else None,
                "matured_ir": mat["ir"] if mat else None,
                "matured_iof": mat["iof"] if mat else None,
                "matured_net": mat["net"] if mat else None,
            })
        else:
            apps_out.append({
                "id": a.id, "started": False, "days": 0, "ir_rate": ir_rate(rates, a.type, 0),
                "gross_value": a.amount, "basis": a.amount, "gain": 0.0,
                "ir": 0.0, "iof": 0.0, "net_value": a.amount, "redeemed_pct": 0.0, "closed_date": None,
                "matured_date": None, "matured_gross": None, "matured_ir": None, "matured_iof": None,
                "matured_net": None,
            })
    return {
        "applications": apps_out,
        "withdrawals": wd_details,
        "months": months,
        "available": available,
    }


def month_selic(selic: dict, month: str):
    """Selic acumulada no mês 'YYYY-MM' (% composto dos fatores diários), ou None sem dados."""
    y, m = map(int, month.split("-"))
    rates = [r for d, r in selic.items() if d.year == y and d.month == m]
    if not rates:
        return None
    f = 1.0
    for r in rates:
        f *= 1 + r / 100
    return (f - 1) * 100


MONTH_SUM_FIELDS = (
    "contributions", "withdrawals_gross", "withdrawals_ir", "withdrawals_iof", "withdrawals_net", "maturities_net",
    "gross_yield", "ir",
    "net_yield", "avg_capital", "inflation", "above_inflation", "gross_value", "net_value", "protected", "available",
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
