"""How each target line is counted from sales lines. The admin edits the names in Settings; until then the
owner's rules apply (2026-11-30): pushing = القسم "pushing list"; must = القسم "cosmo must sales" (in pieces);
cosmetics = فئة التصنيف one of medical cosmetics, صبغات, برفان, مستحضرات تجميل, مستلزمات اطفال;
tsf = the chain's own brand Threesixfive (2026-12-01): item name contains the word, counted in pieces (also part of must).

The rules are kept in this process and re-read from the database at most once a minute (see refresh)."""
import json
import time

from sqlalchemy.orm import Session

from app.models import AppSetting

KEY = "line_rules"
# Which sales column each line matches on.
COLUMN = {"pushing": "department", "must": "department", "cosmetics": "category", "tsf": "item_name"}
# Lines matched on a word inside the column (the others match the whole value).
CONTAINS = {"tsf"}
DEFAULT: dict[str, list[str]] = {
    "pushing": ["pushing list"],
    "must": ["cosmo must sales", "cosmo must sale"],
    "cosmetics": ["medical cosmetics", "صبغات", "برفان", "مستحضرات تجميل", "مستلزمات اطفال", "مستلزمات أطفال"],
    "tsf": ["Threesixfive"],
}
MAX_NAMES = 40

_current: dict[str, list[str]] = {k: list(v) for k, v in DEFAULT.items()}
_read_at = 0.0


def current() -> dict[str, list[str]]:
    return _current


def load(db: Session) -> dict[str, list[str]]:
    """Read the saved rules (or the defaults) into this process."""
    global _current, _read_at
    row = db.get(AppSetting, KEY)
    rules = {k: list(v) for k, v in DEFAULT.items()}
    if row:
        try:
            saved = json.loads(row.value)
            rules.update({k: v for k, v in saved.items() if k in DEFAULT and isinstance(v, list) and v})
        except ValueError:
            pass
    _current, _read_at = rules, time.monotonic()
    return rules


def refresh(db: Session, max_age: float = 60) -> None:
    """Re-read the rules if this process read them more than max_age seconds ago (other workers may have saved)."""
    if time.monotonic() - _read_at > max_age:
        load(db)


def clean(names: list[str]) -> list[str]:
    """Trim, drop blanks and case-insensitive repeats, keep order."""
    out, seen = [], set()
    for n in names:
        n = " ".join(str(n).split())[:100]
        if n and n.lower() not in seen:
            seen.add(n.lower())
            out.append(n)
    return out


def save(db: Session, rules: dict[str, list[str]]) -> dict[str, list[str]]:
    row = db.get(AppSetting, KEY)
    value = json.dumps(rules, ensure_ascii=False)
    if row:
        row.value = value
    else:
        db.add(AppSetting(key=KEY, value=value))
    db.flush()
    return load(db)


def reset_cache() -> None:
    """Tests: forget what this process read."""
    global _current, _read_at
    _current, _read_at = {k: list(v) for k, v in DEFAULT.items()}, 0.0
