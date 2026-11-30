"""Actions, context buckets and the learning step.

An observation is one decision a manager took on a weak (branch, line) and what happened next:
uplift = average daily line sales in the 7 days after / the 7 days before - 1 (full weeks, so the
weekday mix cancels out). The model estimates the expected uplift of each action in each context,
shrinking thin cells towards their parent (action + line, then action, then the starting rule).
"""
from collections import defaultdict
from dataclasses import dataclass
from math import sqrt

LINES = ("total", "pushing", "must", "cosmetics")

# Action -> the lines it applies to, and the uplift assumed before there is any evidence (cold start).
ACTIONS: dict[str, dict] = {
    "push_line": {"lines": ("pushing", "must", "cosmetics"), "prior": 0.06},
    "transfer_stock": {"lines": LINES, "prior": 0.04},
    "extra_seller": {"lines": ("total", "cosmetics"), "prior": 0.05},
    "cross_sell": {"lines": ("total", "pushing", "cosmetics"), "prior": 0.03},
    "call_manager": {"lines": LINES, "prior": 0.02},
    "team_review": {"lines": LINES, "prior": 0.02},
}

SHRINK = 8          # observations a cell needs before its own mean outweighs its parent's
PRIOR_WEIGHT = 4    # how strongly the starting rule anchors an action with little evidence
HORIZON = 7         # days before and after a decision used to measure it


def gap_band(pace: float) -> str:
    return "deep" if pace < 80 else "mid" if pace < 90 else "light"


def size_band(daily_total: float, median_daily_total: float) -> str:
    return "large" if daily_total >= median_daily_total else "small"


@dataclass(frozen=True)
class Obs:
    action: str
    line: str
    gap: str
    size: str
    uplift: float


@dataclass(frozen=True)
class Effect:
    mean: float      # expected uplift
    n: int           # observations in the most specific cell
    sd: float        # spread of uplifts seen for this action
    basis: str       # "learned" or "rule"

    def score(self, explore: float = 0.0) -> float:
        """Expected uplift, plus an optional bonus for actions with little evidence (exploration)."""
        return self.mean + explore * self.sd / sqrt(self.n + 1)


def uplift(before_daily: float, after_daily: float) -> float | None:
    if before_daily <= 0:
        return None
    return after_daily / before_daily - 1


class Model:
    def __init__(self, obs: list[Obs]):
        self._cells: dict[tuple, list[float]] = defaultdict(list)
        for o in obs:
            for key in self._keys(o.action, o.line, o.gap, o.size):
                self._cells[key].append(o.uplift)

    @staticmethod
    def _keys(action: str, line: str, gap: str, size: str) -> list[tuple]:
        return [(action,), (action, line), (action, line, gap), (action, line, gap, size)]

    def effect(self, action: str, line: str, gap: str, size: str) -> Effect:
        est = ACTIONS[action]["prior"]
        weight = PRIOR_WEIGHT
        n = 0
        for key in self._keys(action, line, gap, size):
            xs = self._cells.get(key, [])
            n = len(xs)
            if n:
                est = (sum(xs) + weight * est) / (n + weight)
            weight = SHRINK
        top = self._cells.get((action,), [])
        sd = _sd(top) if len(top) > 1 else 0.10
        return Effect(mean=est, n=n, sd=sd, basis="learned" if top else "rule")


def _sd(xs: list[float]) -> float:
    m = sum(xs) / len(xs)
    return sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))
