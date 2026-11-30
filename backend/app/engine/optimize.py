"""Pick the best actions for today's weak branch lines with OR-Tools (CP-SAT).

Each candidate is (branch, line, action) with a gain = expected uplift x daily line sales / daily target,
i.e. the share of a day's target the action is expected to win back, so lines in EGP and pieces compare.
Limits: a few actions per branch (a manager can only do so much), one action per branch line, and
company-wide budgets for actions that use shared resources (stock transfers, extra sellers).
"""
from dataclasses import dataclass

from ortools.sat.python import cp_model

PER_BRANCH = 2
BUDGET = {"transfer_stock": 6, "extra_seller": 4}
SCALE = 10_000


@dataclass(frozen=True)
class Candidate:
    branch_id: int
    line: str
    action: str
    gain: float


def choose(cands: list[Candidate], per_branch: int = PER_BRANCH, budget: dict[str, int] | None = None) -> list[Candidate]:
    budget = BUDGET if budget is None else budget
    cands = [c for c in cands if c.gain > 0]
    if not cands:
        return []
    m = cp_model.CpModel()
    x = [m.new_bool_var(f"x{i}") for i in range(len(cands))]
    by_branch: dict[int, list] = {}
    by_cell: dict[tuple, list] = {}
    by_action: dict[str, list] = {}
    for v, c in zip(x, cands):
        by_branch.setdefault(c.branch_id, []).append(v)
        by_cell.setdefault((c.branch_id, c.line), []).append(v)
        by_action.setdefault(c.action, []).append(v)
    for vs in by_branch.values():
        m.add(sum(vs) <= per_branch)
    for vs in by_cell.values():
        m.add(sum(vs) <= 1)
    for action, cap in budget.items():
        if action in by_action:
            m.add(sum(by_action[action]) <= cap)
    m.maximize(sum(round(c.gain * SCALE) * v for v, c in zip(x, cands)))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 5
    solver.parameters.num_workers = 4
    status = solver.solve(m)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return []
    picked = [c for v, c in zip(x, cands) if solver.value(v)]
    return sorted(picked, key=lambda c: -c.gain)
