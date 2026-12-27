import pytest

from deckly.domain.numbers import adds_number, numbers_in


@pytest.mark.parametrize(
    ("text", "numbers"),
    [
        ("no digits at all", set()),
        ("built in 1889", {"1889"}),
        ("the 1990s and 60km", {"1990", "60"}),
        ("3.5 or 3,50", {"3.5"}),
        ("3.0 metres", {"3"}),
        ("007", {"7"}),
        ("1,234,567", {"1234567"}),
        ("1.234", {"1234", "1.234"}),
        ("10 200 cars", {"10200", "10", "200"}),
        ("12.05.2020", {"12", "5", "2020"}),
        ("١٩٨٩", {"1989"}),
        ("x² and ½", {"²", "½"}),
    ],
)
def test_numbers_are_read_in_one_canonical_form(text: str, numbers: set[str]) -> None:
    assert numbers_in(text) == numbers


@pytest.mark.parametrize(
    ("source", "revised"),
    [
        ("1000 km", "1,000 km"),
        ("1000 km", "1 000 km"),
        ("1000 km", "1\N{NO-BREAK SPACE}000 km"),
        ("1 000 km", "1000 km"),
        ("3,5 metres", "3.5 metres"),
        ("12.05.2020", "2020"),
        ("in 1989", "in ١٩٨٩"),
        ("built in 1889", "an old tower"),
    ],
)
def test_the_same_number_written_another_way_is_not_new(source: str, revised: str) -> None:
    assert not adds_number(revised, numbers_in(source))


@pytest.mark.parametrize(
    ("source", "revised"),
    [
        ("built in 1889", "built in 1887"),
        ("3.5 metres", "35 metres"),
        ("35 metres", "3.5 metres"),
        ("1 000 km", "1 001 km"),
        ("a square", "a square²"),
        ("twenty", "20"),
        ("", "0"),
    ],
)
def test_a_number_the_source_does_not_hold_is_new(source: str, revised: str) -> None:
    assert adds_number(revised, numbers_in(source))
