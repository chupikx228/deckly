import re
import unicodedata

NUMERAL = re.compile(r"\d+(?:[.,]\d+)*")
SPACED_THOUSANDS = re.compile(
    r"(?<![\d.,])\d{1,3}(?:[ \N{NO-BREAK SPACE}\N{THIN SPACE}\N{NARROW NO-BREAK SPACE}]\d{3})+(?!\d)"
)
GROUPED_THOUSANDS = re.compile(r"\d{1,3}(?:[.,]\d{3})+")
DECIMAL = re.compile(r"(\d+)[.,](\d+)")
NON_DIGITS = re.compile(r"\D")
SEPARATOR = re.compile(r"[.,]")
INSIGNIFICANT_DIGIT = "0"
SPECIAL_NUMERAL_CATEGORIES = frozenset({"No", "Nl"})

type Readings = frozenset[str]


def with_ascii_digits(text: str) -> str:
    return "".join(
        str(unicodedata.decimal(character)) if character.isdecimal() else character for character in text
    )


def whole_number(digits: str) -> str:
    return NON_DIGITS.sub("", digits).lstrip(INSIGNIFICANT_DIGIT) or INSIGNIFICANT_DIGIT


def decimal_number(match: re.Match[str]) -> str:
    whole, fraction = whole_number(match.group(1)), match.group(2).rstrip(INSIGNIFICANT_DIGIT)
    return f"{whole}.{fraction}" if fraction else whole


def readings_of(numeral: str) -> list[Readings]:
    decimal = DECIMAL.fullmatch(numeral)
    as_decimal = frozenset() if decimal is None else frozenset({decimal_number(decimal)})
    if GROUPED_THOUSANDS.fullmatch(numeral) is not None:
        return [as_decimal | {whole_number(numeral)}]
    if as_decimal:
        return [as_decimal]
    return [frozenset({whole_number(part)}) for part in SEPARATOR.split(numeral)]


def numbers_read(text: str) -> list[Readings]:
    written = [readings for match in NUMERAL.finditer(text) for readings in readings_of(match.group())]
    special = [
        frozenset({character})
        for character in text
        if unicodedata.category(character) in SPECIAL_NUMERAL_CATEGORIES
    ]
    return written + special


def spaced_numbers(text: str) -> frozenset[str]:
    return frozenset(whole_number(match.group()) for match in SPACED_THOUSANDS.finditer(text))


def numbers_in(text: str) -> frozenset[str]:
    plain = with_ascii_digits(text)
    return spaced_numbers(plain).union(*numbers_read(plain))


def adds_number(text: str, known: frozenset[str]) -> bool:
    plain = with_ascii_digits(text)
    if not spaced_numbers(plain) <= known:
        return True
    return any(known.isdisjoint(readings) for readings in numbers_read(SPACED_THOUSANDS.sub(" ", plain)))
