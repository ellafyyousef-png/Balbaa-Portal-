"""Train and test the decision engine on a year of invented sales for 51 branches.

Nothing here is real data. The script invents daily sales per branch and line (weekday pattern, trend,
noise), hides a "true" effect for every action in every context, and lets managers act on weak branch
lines once a week. Decisions are measured the same way the API does (7 days after vs 7 days before),
and the backend's own engine (backend/app/engine) learns from them.

Months 1-6: managers pick actions at random (the engine only watches and learns).
Months 7-12: half the branches follow the engine (re-trained every week, OR-Tools picks the set),
             the other half follow the fixed starting rules. Then we compare.

    python data/scripts/simulate_decision_engine.py --report out/report.md --invoices out/sales_14days.xlsx

--invoices also writes the last N days (default 14) as an ERP-style sales sheet for upload tests.
"""
import argparse
import datetime as dt
import random
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))
from app.engine.model import ACTIONS, HORIZON, LINES, Model, Obs, gap_band, size_band  # noqa: E402
from app.engine.optimize import Candidate, choose  # noqa: E402

START = dt.date(2025, 12, 1)
DAYS = 365
N_BRANCHES = 51
SHARE = {"total": 1.0, "pushing": 0.18, "cosmetics": 0.30}
WEEKDAY = [1.05, 1.0, 0.95, 1.0, 1.15, 1.25, 0.9]  # Mon..Sun

# The hidden truth the engine has to discover: base effect per action and line, then context shifts.
TRUE = {
    "push_line": {"pushing": 0.12, "must": 0.10, "cosmetics": 0.07},
    "transfer_stock": {"total": 0.03, "pushing": 0.06, "must": 0.09, "cosmetics": 0.05},
    "extra_seller": {"total": 0.05, "cosmetics": 0.08},
    "cross_sell": {"total": 0.02, "pushing": 0.04, "cosmetics": 0.10},
    "call_manager": {ln: 0.01 for ln in LINES},
    "team_review": {"total": 0.03, "pushing": 0.02, "must": 0.015, "cosmetics": 0.015},
}


def true_effect(action: str, line: str, gap: str, size: str) -> float:
    e = TRUE[action][line]
    if action == "extra_seller":
        e += 0.05 if size == "large" else -0.04      # only busy branches gain from another seller
    if action == "transfer_stock":
        e += 0.05 if gap == "deep" else 0.0          # deep gaps are often empty shelves
    if action == "push_line" and gap == "light":
        e -= 0.04                                    # little left to push
    return e


def main(argv: list[str] | None = None) -> tuple[list, list]:
    """Runs the simulation; returns the measured observations and the decision log (used by demo_seed.py)."""
    ap = argparse.ArgumentParser()
    ap.add_argument("--report", type=Path)
    ap.add_argument("--invoices", type=Path)
    ap.add_argument("--invoice-days", type=int, default=14)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args(argv)
    rng = np.random.default_rng(a.seed)
    random.seed(a.seed)

    base = rng.lognormal(np.log(45000), 0.45, N_BRANCHES)            # EGP a day
    trend = rng.normal(0.0, 0.0006, N_BRANCHES)                        # daily drift
    drift_line = {ln: rng.normal(1.0, 0.12, N_BRANCHES) for ln in LINES}  # some branches weak in a line
    must_price = 95.0                                                  # EGP per must-sale piece
    dates = [START + dt.timedelta(days=i) for i in range(DAYS)]

    # expected daily sales without any action (the targets are set 8% above this)
    def expected(b: int, ln: str, i: int) -> float:
        v = base[b] * (1 + trend[b] * i) * drift_line[ln][b] * WEEKDAY[dates[i].weekday()]
        return v * 0.12 / must_price if ln == "must" else v * SHARE[ln]

    target_daily = {(b, ln): np.mean([expected(b, ln, i) for i in range(0, 60)]) / drift_line[ln][b] * 1.08
                    for b in range(N_BRANCHES) for ln in LINES}
    lift = np.ones((N_BRANCHES, len(LINES), DAYS))                     # multiplier from decisions
    noise = rng.normal(1.0, 0.12, (N_BRANCHES, len(LINES), DAYS)).clip(0.5, 1.6)

    def sales(b: int, li: int, i: int) -> float:
        return expected(b, LINES[li], i) * lift[b, li, i] * noise[b, li, i]

    engine_group = set(random.sample(range(N_BRANCHES), N_BRANCHES // 2))
    obs: list[Obs] = []
    log = []          # (phase, policy, branch, line, action, true, observed)
    switch = 182      # day the engine starts deciding for its half

    for i in range(28, DAYS - HORIZON, 7):
        recent_total = [np.mean([sales(b, 0, j) for j in range(i - 6, i + 1)]) for b in range(N_BRANCHES)]
        med = float(np.median(recent_total))
        model = Model(obs)
        prior = Model([])
        per_policy: dict[str, list[Candidate]] = {"engine": [], "rules": [], "random": []}
        ctx = {}
        for b in range(N_BRANCHES):
            size = size_band(recent_total[b], med)
            policy = "random" if i < switch else ("engine" if b in engine_group else "rules")
            for li, ln in enumerate(LINES):
                last28 = np.mean([sales(b, li, j) for j in range(i - 27, i + 1)])
                pace = last28 / target_daily[(b, ln)] * 100
                if pace >= 100:
                    continue
                gap = gap_band(pace)
                daily = np.mean([sales(b, li, j) for j in range(i - 6, i + 1)])
                for action, spec in ACTIONS.items():
                    if ln not in spec["lines"]:
                        continue
                    m = model if policy == "engine" else prior
                    eff = m.effect(action, ln, gap, size)
                    score = eff.score(explore=0.3) if policy == "engine" else eff.mean
                    if policy == "random":
                        score = random.random()
                    per_policy[policy].append(Candidate(b, ln, action, score * daily / target_daily[(b, ln)]
                                                        if policy != "random" else score))
                    ctx[(b, ln, action)] = (gap, size, daily)
        for policy, cands in per_policy.items():
            budget = {"transfer_stock": 6 if policy == "random" else 3, "extra_seller": 4 if policy == "random" else 2}
            for c in choose(cands, budget=budget):
                gap, size, before = ctx[(c.branch_id, c.line, c.action)]
                li = LINES.index(c.line)
                te = true_effect(c.action, c.line, gap, size)
                lift[c.branch_id, li, i + 1:i + 1 + HORIZON] *= 1 + te
                after = np.mean([sales(c.branch_id, li, j) for j in range(i + 1, i + 1 + HORIZON)])
                observed = after / before - 1
                obs.append(Obs(c.action, c.line, gap, size, observed))
                log.append(("A" if i < switch else "B", policy, c.branch_id, c.line, c.action, te, observed))

    # ---- results
    final = Model(obs)
    cells, learned, truth = [], [], []
    for action, spec in ACTIONS.items():
        for ln in spec["lines"]:
            for gap in ("deep", "mid", "light"):
                for size in ("large", "small"):
                    e = final.effect(action, ln, gap, size)
                    if e.n >= 5:
                        cells.append((action, ln, gap, size, e.mean, true_effect(action, ln, gap, size), e.n))
                        learned.append(e.mean)
                        truth.append(true_effect(action, ln, gap, size))
    corr = float(np.corrcoef(learned, truth)[0, 1]) if len(cells) > 2 else float("nan")
    mae = float(np.mean(np.abs(np.array(learned) - np.array(truth)))) if cells else float("nan")

    def best_hit() -> float:
        """How often the engine's top action for a weak context is the truly best one."""
        hits = total = 0
        for ln in LINES:
            for gap in ("deep", "mid", "light"):
                for size in ("large", "small"):
                    acts = [x for x, s in ACTIONS.items() if ln in s["lines"]]
                    t_best = max(acts, key=lambda x: true_effect(x, ln, gap, size))
                    l_best = max(acts, key=lambda x: final.effect(x, ln, gap, size).mean)
                    hits += t_best == l_best
                    total += 1
        return hits / total

    def avg(policy: str, phase: str = "B") -> tuple[float, int]:
        xs = [r[5] for r in log if r[0] == phase and r[1] == policy]
        return (float(np.mean(xs)) if xs else 0.0), len(xs)

    def achievement(group: set[int], first: int) -> float:
        got = sum(sales(b, li, j) / target_daily[(b, ln)] for b in group for li, ln in enumerate(LINES) for j in range(first, DAYS))
        return got / (len(group) * len(LINES) * (DAYS - first)) * 100

    rules_group = set(range(N_BRANCHES)) - engine_group
    eng, n_eng = avg("engine")
    rul, n_rul = avg("rules")
    rnd, n_rnd = avg("random", "A")
    lines = [
        "# Decision engine: simulation report (invented data)",
        "",
        f"- Branches: {N_BRANCHES}, days: {DAYS} ({dates[0]} to {dates[-1]}), weekly decision rounds.",
        f"- Measured decisions the engine learned from: {len(obs)}.",
        f"- Learned vs true effect, cells with 5+ decisions: correlation {corr:.2f}, mean error {mae * 100:.1f} points ({len(cells)} cells).",
        f"- Engine names the truly best action in {best_hit() * 100:.0f}% of the {len(LINES) * 6} line × gap × size contexts.",
        "",
        "## Months 7-12: engine vs fixed rules",
        "",
        "| Policy | Decisions | Average true uplift per decision | Target achievement, months 7-12 |",
        "|---|---|---|---|",
        f"| Engine (learns every week) | {n_eng} | {eng * 100:.1f}% | {achievement(engine_group, switch):.1f}% |",
        f"| Fixed starting rules | {n_rul} | {rul * 100:.1f}% | {achievement(rules_group, switch):.1f}% |",
        f"| Random (months 1-6, for reference) | {n_rnd} | {rnd * 100:.1f}% | |",
        "",
        "## Biggest learned effects",
        "",
        "| Action | Line | Gap | Branch size | Learned | True | Decisions |",
        "|---|---|---|---|---|---|---|",
    ]
    for c in sorted(cells, key=lambda c: -c[4])[:12]:
        lines.append(f"| {c[0]} | {c[1]} | {c[2]} | {c[3]} | {c[4] * 100:.1f}% | {c[5] * 100:.1f}% | {c[6]} |")
    text = "\n".join(lines) + "\n"
    print(text)
    if a.report:
        a.report.parent.mkdir(parents=True, exist_ok=True)
        a.report.write_text(text, encoding="utf-8")

    if a.invoices:
        write_invoices(a.invoices, rng, sales, dates, a.invoice_days, must_price, target_daily)
    return obs, log


def write_invoices(path: Path, rng, sales, dates, n_days: int, must_price: float, target_daily: dict) -> None:
    """ERP-style sales sheet (the 16 columns the importer reads) for the last n_days, built from the daily totals,
    plus matching branches and targets sheets (same folder) so the three upload together."""
    from openpyxl import Workbook
    areas = ["العجمي", "الهانوفيل", "سموحة", "ميامي", "المنتزه", "طلبة", "مارينا", "الساحل", "زمزم"]
    sectors = ["الغرب", "الوسط", "الشرق"]
    wb = Workbook()
    ws = wb.active
    ws.append(["كود الفرع", "اسم الفرع", "المنطقة", "القطاع"])
    for b in range(N_BRANCHES):
        ws.append([str(9001 + b), f"فرع تجريبي {b + 1:02d}", "منطقة " + areas[b % 9], "قطاع " + sectors[(b % 9) // 3]])
    wb.save(path.with_name("branches_invented.xlsx"))
    month = dates[-1]
    days_in = (month.replace(day=28) + dt.timedelta(days=4)).replace(day=1) - month.replace(day=1)
    wb = Workbook()
    ws = wb.active
    ws.append(["كود الفرع", "الفترة", "إجمالي المبيعات", "Pushing list", "Cosmo must sale", "الكوزمتكس"])
    for b in range(N_BRANCHES):
        ws.append([str(9001 + b), f"{month:%Y-%m}", *[round(target_daily[(b, ln)] * days_in.days) for ln in LINES]])
    wb.save(path.with_name("targets_invented.xlsx"))
    header = ["كود", "كود الصنف", "اسم الصنف", "عبوات", "اجزاء", "الكمية", "سعر البيع", "المجموع", "مبيعات", "نوع البيع",
              "التاريخ", "الوقت", "القسم", "فئة التصنيف", "الرصيد الحالي", "الفرع", "البائع"]
    wb = Workbook(write_only=True)
    ws = wb.create_sheet("General")
    ws.append(header)
    inv = 500000
    for i in range(DAYS - n_days, DAYS):
        day = dates[i].strftime("%Y/%m/%d")
        for b in range(N_BRANCHES):
            branch = f"فرع تجريبي {b + 1:02d}"
            sellers = [f"بائع {b + 1:02d}-{k}" for k in range(1, 5)]
            parts = {"pushing": sales(b, 1, i), "cosmetics": sales(b, 3, i), "must": sales(b, 2, i) * must_price}
            parts["other"] = max(0.0, sales(b, 0, i) - parts["pushing"] - parts["cosmetics"] - parts["must"])
            for kind, amount in parts.items():
                left = amount
                while left > 20:
                    price = float(min(left, rng.choice([35, 60, 95, 140, 220, 380])))
                    inv += 1
                    hour = int(rng.choice(range(9, 24), p=np.array([2, 3, 4, 4, 3, 3, 3, 4, 5, 6, 7, 7, 6, 4, 2]) / 63))
                    dept = {"pushing": "pushing list", "must": "cosmo must sales"}.get(kind, "غير مخصص")
                    cat = "مستحضرات تجميل" if kind in ("cosmetics", "must") else "TABLETS"
                    qty = 1 if kind != "must" else max(1, round(price / must_price))
                    ws.append([str(inv), str(1000 + inv % 900), f"TEST ITEM {inv % 900}", qty, 0, qty, round(price / qty, 2),
                               round(price, 2), "مبيعات", "نقدي", day, f"{hour}:{int(rng.integers(0, 60)):02d}", dept, cat,
                               "10 : 0", branch, sellers[int(rng.integers(0, 4))]])
                    left -= price
    path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    print(f"wrote {path}")


if __name__ == "__main__":
    main()
