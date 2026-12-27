import hashlib
from collections import Counter

import httpx2

from deckly.domain.article_url import ArticleUrl, normalise_url, parse_article_url, parse_url
from deckly.domain.exceptions import UnsupportedArticleUrlError
from deckly.infrastructure.recording_url.egress import PublicHostPolicy, Target, parse_head

SEED = "DEC-113"
LINKS = 40_000
MIN_LINKS_PER_KIND = 5_000
SCHEMES = ("https://", "https://", "https://", "https://", "https://", "http://", "HTTPS://", "ftp://")
ASCII_HOSTS = ("example.com", "a.b.example.org", "xn--e1afmkfd.xn--p1ai")
HOSTS = (*ASCII_HOSTS, "пример.рф", "bücher.de", "例え.jp")
ASCII_HOST_PIECES = (
    *("a", "A", "9", "-", "_", ".", ":", "@", "%", "%2F", "\\", " ", "\t", "/", "?", "#"),
    *(":443", ":80", ":8443", "xn--", "localhost", ".internal", "127.0.0.1", "[::1]", "user@"),
)
HOST_PIECES = (
    *ASCII_HOST_PIECES,
    *("ф", "ß", "\u017f", "İ", "\u212a", "\uff41", "\uff11", "①", "ⓛ", "\u0430", "א", "ب", "中", "😀"),
    *("。", "\uff0e", "｡", "\uff0f", "\uff3c", "\uff1a", "\uff1f", "\uff03", "\uff20", "\uff05", "℀"),
    *("\u00ad", "\u0085", "\u00a0", "\u0301", "\u200b", "\u200c", "\u200d", "\u202e", "\u2028", "\ufeff"),
)
ASCII_TARGET_PIECES = (
    *("a", "B", "9", "/", ".", "..", "?", "&", "=", "#", "@", ":", "%", "%2F", "%d0", "\\", "//", " "),
)
TARGET_PIECES = (
    *ASCII_TARGET_PIECES,
    *("ф", "é", "中", "😀", "\uff0f", "\uff1f", "\uff03", "\uff05", "\u200c", "\u202e", "\u00a0", "\u0085"),
)
HOST_PIECE_ODDS = 3
HOST_ENDS = ("/", "/", "/", "", "?", "#")
POLICY = PublicHostPolicy()


def generated_link(number: int) -> str:
    picks = iter(hashlib.sha256(f"{SEED}:{number}".encode()).digest())
    ascii_only = number % 2 == 0

    def pick(choices: tuple[str, ...]) -> str:
        return choices[next(picks) % len(choices)]

    def host_piece() -> str:
        piece = pick(ASCII_HOST_PIECES if ascii_only else HOST_PIECES)
        return "" if next(picks) % HOST_PIECE_ODDS else piece

    host = host_piece() + pick(ASCII_HOSTS if ascii_only else HOSTS) + host_piece() + host_piece()
    target = "".join(pick(ASCII_TARGET_PIECES if ascii_only else TARGET_PIECES) for _ in range(4))
    return pick(SCHEMES) + host + pick(HOST_ENDS) + target


def parsed_or_none(link: str) -> ArticleUrl | None:
    try:
        return parse_article_url(link)
    except UnsupportedArticleUrlError:
        return None


def host_read_by_the_client(link: str) -> str | None:
    try:
        return httpx2.URL(link).raw_host.decode().removesuffix(".")
    except httpx2.InvalidURL:
        return None


def assert_every_layer_reads_the_same_link(link: str, article: ArticleUrl) -> None:
    requested = httpx2.URL(article.url)
    host = requested.raw_host.decode()
    method, target, _ = parse_head(f"CONNECT {host}:443 HTTP/1.1\r\n\r\n".encode())

    assert host_read_by_the_client(link.strip()) in {article.host, None}, ascii(link)
    assert (requested.scheme, requested.userinfo, requested.port) == ("https", b"", None), ascii(link)
    assert host == article.host, ascii(link)
    assert (method, target) == ("CONNECT", Target(host=article.host, port=443)), ascii(link)
    assert POLICY.allows(article.host), ascii(link)
    assert parse_url(normalise_url(link.strip()), upgrade_insecure=True) == article, ascii(link)


def test_parser_client_and_proxy_agree_on_the_host_of_every_accepted_link() -> None:
    seen: Counter[str] = Counter()
    for link in map(generated_link, range(LINKS)):
        article = parsed_or_none(link)
        if article is None:
            seen["refused"] += 1
            continue
        assert_every_layer_reads_the_same_link(link, article)
        seen["ascii" if link.strip().isascii() else "unicode"] += 1

    assert min(seen["ascii"], seen["unicode"], seen["refused"]) >= MIN_LINKS_PER_KIND, seen
