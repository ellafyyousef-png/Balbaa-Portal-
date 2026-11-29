import re

ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_LETTERS = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ة": "ه", "ى": "ي", "ـ": None})


def clean_text(value) -> str | None:
    """Trim, collapse spaces and turn Arabic digits into Latin ones. Empty -> None."""
    if value is None:
        return None
    s = str(value)
    if s.lower() in ("nan", "nat", "none"):
        return None
    s = re.sub(r"\s+", " ", s.translate(ARABIC_DIGITS)).strip()
    return s or None


def name_key(value) -> str | None:
    """Key for matching names written slightly differently (branches, sellers)."""
    s = clean_text(value)
    return s.translate(_LETTERS).lower() if s else None
