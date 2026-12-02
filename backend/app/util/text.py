from __future__ import annotations

import re

# USPS street-suffix and directional abbreviations used by the county address file.
_ABBREV = {
    "STREET": "ST", "ROAD": "RD", "DRIVE": "DR", "AVENUE": "AVE", "COURT": "CT",
    "LANE": "LN", "PLACE": "PL", "BOULEVARD": "BLVD", "TERRACE": "TER",
    "CIRCLE": "CIR", "PARKWAY": "PKWY", "HIGHWAY": "HWY", "TRAIL": "TRL",
    "SQUARE": "SQ", "WAY": "WAY", "RUN": "RUN", "LOOP": "LOOP", "POINT": "PT",
    "NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W",
    "APARTMENT": "APT", "UNIT": "UNIT", "SUITE": "STE", "#": "UNIT",
}


def normalize_address(text: str) -> str:
    """Uppercase, strip punctuation and apply USPS abbreviations to each token."""
    t = re.sub(r"[.,]", " ", text.upper())
    t = re.sub(r"#\s*", " UNIT ", t)
    tokens = [tok for tok in re.split(r"\s+", t) if tok]
    return " ".join(_ABBREV.get(tok, tok) for tok in tokens)


def search_tokens(query: str) -> list[str]:
    return [tok for tok in normalize_address(query).split(" ") if tok]


def property_type_from_land_use(land_use: str | None) -> str:
    """Map the county land-use description to a comparable-sale property group."""
    if not land_use:
        return "OTHER"
    lu = land_use.lower()
    if "townhouse" in lu:
        return "TOWNHOUSE"
    # Fairfax "Condominium ..."; City of Alexandria "CONDO (GARDEN)", "CONDO (HI-RISE)"
    if ("condominium" in lu or lu.startswith("condo (")) and \
            not any(k in lu for k in ("office", "commercial", "retail", "industrial")):
        return "CONDO"
    if "single-family" in lu and "inf com" not in lu:
        return "DETACHED"
    if "duplex" in lu or "semi-detached" in lu:  # Alexandria "SEMI-DETACHED HOUSE"
        return "DUPLEX"
    if lu == "detached house":  # Alexandria
        return "DETACHED"
    return "OTHER"


PROPERTY_TYPE_LABELS = {
    "DETACHED": "Single-family detached",
    "TOWNHOUSE": "Townhouse",
    "CONDO": "Condominium",
    "DUPLEX": "Duplex",
    "OTHER": "Other / non-residential",
}

RESIDENTIAL_TYPES = {"DETACHED", "TOWNHOUSE", "CONDO", "DUPLEX"}


def fmt_money(v: float | int | None, cents: bool = False) -> str:
    if v is None:
        return "—"
    return f"${v:,.2f}" if cents else f"${round(v):,}"


def fmt_int(v: float | int | None) -> str:
    return "—" if v is None else f"{round(v):,}"


# The county legal description carries the lot and block ("MT VERNON TERRACE LT 21 BLK A").
_BLOCK_RE = re.compile(r"\b(?:BLK|BLOCK)\s+([A-Z0-9]+(?:-[A-Z0-9]+)?)\b")
_LOT_RE = re.compile(r"\b(?:LT|LOT)\s+([A-Z0-9]+(?:-[A-Z0-9]+)?)\b")


def parse_block(legal: str | None) -> str | None:
    m = _BLOCK_RE.search((legal or "").upper())
    return m.group(1) if m else None


def parse_lot(legal: str | None) -> str | None:
    m = _LOT_RE.search((legal or "").upper())
    return m.group(1) if m else None
