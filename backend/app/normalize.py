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


# A title the ERP puts before a seller's name: "د/", "د / ", "ا/", "أ - ", "د.", "Dr.", or a lone "د " / "ا ".
_TITLE = re.compile(r"^(?:(?:د|ا|dr|mr|mrs|ms)\s*[/.\-]\s*|(?:د|ا)\s+)", re.IGNORECASE)


def person_key(value) -> str | None:
    """Key for matching a person's name across sheets: name_key without a leading title (د/، ا/، أ - ...)."""
    s = name_key(value)
    if not s:
        return None
    s = _TITLE.sub("", s).strip()
    return s or None
