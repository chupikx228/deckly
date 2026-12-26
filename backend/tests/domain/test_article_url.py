import idna
import pytest

from deckly.domain.article_url import (
    MAX_ARTICLE_URL_LENGTH,
    MAX_HOST_LENGTH,
    ArticleUrl,
    is_public_host_name,
    normalise_url,
    parse_article_url,
    parse_redirect_url,
)
from deckly.domain.exceptions import InvalidDocumentError, UnsupportedArticleUrlError


@pytest.mark.parametrize(
    ("raw", "url"),
    [
        (
            "https://en.wikipedia.org/wiki/Spaced_repetition",
            "https://en.wikipedia.org/wiki/Spaced_repetition",
        ),
        ("  https://example.com/a?b=c&d=e#section  ", "https://example.com/a?b=c&d=e"),
        ("HTTPS://Example.COM/Path", "https://example.com/Path"),
        ("https://example.com", "https://example.com/"),
        ("https://example.com?q=1", "https://example.com/?q=1"),
        ("https://example.com.:443/a", "https://example.com/a"),
        ("http://paulgraham.com/greatwork.html", "https://paulgraham.com/greatwork.html"),
        ("http://example.com:80/a", "https://example.com/a"),
        (
            "https://xn--d1acufc.xn--p1ai/%D1%81%D1%82%D0%B0%D1%82%D1%8C%D1%8F",
            "https://xn--d1acufc.xn--p1ai/%D1%81%D1%82%D0%B0%D1%82%D1%8C%D1%8F",
        ),
        ("https://a-b.c-d.co.uk/x", "https://a-b.c-d.co.uk/x"),
        ("https://1.2.3.4.example.com/", "https://1.2.3.4.example.com/"),
    ],
)
def test_public_web_link_is_kept_as_its_https_form(raw: str, url: str) -> None:
    assert parse_article_url(raw).url == url


def test_http_link_is_marked_as_upgraded_and_https_one_is_not() -> None:
    assert parse_article_url("http://example.com/a").upgraded is True
    assert parse_article_url("https://example.com/a").upgraded is False


def test_origin_is_the_https_host_without_the_path() -> None:
    assert parse_article_url("https://example.com/a/b?c").origin == "https://example.com"


@pytest.mark.parametrize(
    "raw",
    [
        "",
        "   ",
        "example.com/article",
        "//example.com/article",
        "/relative/path",
        "ftp://example.com/file",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "data:text/html,<p>x</p>",
        "gopher://example.com/",
        "https://127.0.0.1/",
        "https://169.254.169.254/latest/meta-data/",
        "http://[::1]/",
        "https://[fd00:ec2::254]/",
        "https://2130706433/",
        "https://0x7f.0.0.1/",
        "https://0x7f000001/",
        "https://017700000001/",
        "https://127.1/",
        "https://1.2.3.4.5/",
        "https://localhost/",
        "https://LOCALHOST/",
        "https://api.localhost/",
        "https://printer.local/",
        "https://metadata.google.internal/computeMetadata/v1/",
        "https://router.home.arpa/",
        "https://1.0.0.127.in-addr.arpa/",
        "https://site.test/",
        "https://site.invalid/",
        "https://example/",
        "https://hiddenservice.onion/",
        "https://kubernetes/",
        "https://intranet/",
        "https://user:password@example.com/",
        "https://user@example.com/",
        "https://example.com:8443/",
        "https://example.com:80/",
        "http://example.com:443/",
        "https://example.com:0/",
        "https://exa_mple.com/",
        "https://-example.com/",
        "https://example-.com/",
        "https://example..com/",
        "https://.example.com/",
        "https://example.com../",
        "https://example.c/",
        "https://example.123/",
        "https://example.com/a b",
        "https://example.com/\x00",
        "https://example.com\t/",
        "https://exam ple.com/",
        "https://example.com\\@evil.com/",
        f"https://{'a' * 64}.com/",
    ],
)
def test_link_that_is_not_a_public_web_page_is_refused_before_anything_is_fetched(raw: str) -> None:
    with pytest.raises(UnsupportedArticleUrlError):
        parse_article_url(raw)


@pytest.mark.parametrize(
    ("raw", "url"),
    [
        ("https://example.com/путь", "https://example.com/%D0%BF%D1%83%D1%82%D1%8C"),
        ("https://example.com/%D0%BF\u0443ть", "https://example.com/%D0%BF%D1%83%D1%82%D1%8C"),
        ("https://example.com/é/%2f%2F", "https://example.com/%C3%A9/%2f%2F"),
        ("https://example.com/a?q=é&b=%C3%A9#ф", "https://example.com/a?q=%C3%A9&b=%C3%A9"),
        ("https://example.com/100%_é", "https://example.com/100%_%C3%A9"),
        ("https://example.com/%é", "https://example.com/%%C3%A9"),
        ("https://example.com/%zzé", "https://example.com/%zz%C3%A9"),
        (
            "https://example.com/\uff41\uff0f\uff0e\uff0e",
            "https://example.com/%EF%BD%81%EF%BC%8F%EF%BC%8E%EF%BC%8E",
        ),
        ("https://example.com/и\u0306", "https://example.com/%D0%B8%CC%86"),
        (
            "https://example.com/می\u200cخو\u0627\u0647م",
            "https://example.com/%D9%85%DB%8C%E2%80%8C%D8%AE%D9%88%D8%A7%D9%87%D9%85",
        ),
        ("https://example.com/a\u202eb", "https://example.com/a%E2%80%AEb"),
        ("https://example.com/😀", "https://example.com/%F0%9F%98%80"),
        ("\u00a0https://example.com/é\u2028", "https://example.com/%C3%A9"),
        ("https://пример.рф/", "https://xn--e1afmkfd.xn--p1ai/"),
        ("http://ПРИМЕР.РФ.:80/x", "https://xn--e1afmkfd.xn--p1ai/x"),
        ("https://пример。рф/", "https://xn--e1afmkfd.xn--p1ai/"),
        ("https://faß.de/", "https://xn--fa-hia.de/"),
        ("https://\uff45xample.com/", "https://example.com/"),
        ("https://xn--e1afmkfd.рф/", "https://xn--e1afmkfd.xn--p1ai/"),
    ],
)
def test_link_with_raw_unicode_is_read_the_way_a_browser_reads_it(raw: str, url: str) -> None:
    parsed = parse_article_url(raw)

    assert parsed.url == url
    assert parse_article_url(url).url == url


@pytest.mark.parametrize(
    "url", ["https://example.com/100%", "https://example.com/%zz", "https://example.com/a\\b"]
)
def test_ascii_link_is_never_rewritten(url: str) -> None:
    assert normalise_url(url) == url
    assert parse_article_url(url).url == url


@pytest.mark.parametrize(
    ("raw", "url"),
    [
        ("https://\u0440\u0430ypal.com/", "https://xn--ypal-43d9g.com/"),
        ("https://\u0430\u0440\u0440\u04cf\u0435.com/", "https://xn--80ak6aa92e.com/"),
    ],
)
def test_lookalike_host_is_kept_in_the_form_that_shows_it_is_not_the_original(raw: str, url: str) -> None:
    assert parse_article_url(raw).url == url


@pytest.mark.parametrize(
    "raw",
    [
        "https://\uff11\uff12\uff17.0.0.1/",
        "https://①②⑦.0.0.1/",
        "https://\uff11\uff16\uff19。254。169。254/",
        "https://ⓛocalhost/",
        "https://printer.\uff4cocal/",
        "https://пример.internal/",
        "https://пример/",
        "https://evil.com\uff0f.example.com/",
        "https://evil.com\uff3c.example.com/",
        "https://evil.com\uff1f.example.com/",
        "https://evil.com\uff03.example.com/",
        "https://evil.com\uff20example.com/",
        "https://example.com\uff1a443/",
        "https://a℀b.com/",
        "https://юзер@example.com/",
        "https://user@пример.рф/",
        "https://пример.рф:8443/",
        "https://пример.рф:\uff14\uff14\uff13/",
        "https://пример.рф\\@evil.com/",
        "https://example.com\\.evil.com/путь",
        "https://пример.рф%2Eevil.com/",
        "https://при_мер.рф/",
        "https://-пример.рф/",
        "https://при..рф/",
        "https://пример.рф../",
        "https://xn--фыв.com/",
        "https://xn--a.пример.com/",
        "https://\u0301a.com/",
        "https://при\u200dм\u0435\u0440.рф/",
        "https://при\u202eм\u0435\u0440.рф/",
        "https://😀.com/",
        f"https://{'ф' * 64}.com/",
        "https://example.com/путь b",
        "https://example.com/путь\x00",
        "https://example.com/пу\tть",
        "https://example.com/пу\nть",
        "https://example.com/a\u0085b",
        "https://example.com/a\u00a0b",
        "https://example.com/a\u2028b",
        "https://example.com/a\u3000b",
        "https://example.com/\ud800",
        "ftp://example.com/путь",
        "\uff48ttps://example.com/",
        "example.com/путь",
        "/путь",
    ],
)
def test_raw_unicode_does_not_open_a_way_around_any_refusal(raw: str) -> None:
    with pytest.raises(UnsupportedArticleUrlError):
        parse_article_url(raw)


@pytest.mark.parametrize(
    "encoded", [b"evil.com/.example.com", b"evil.com#.example.com", b"evil.com?.example.com"]
)
def test_delimiter_left_in_an_encoded_host_cannot_move_the_end_of_the_host(
    monkeypatch: pytest.MonkeyPatch, encoded: bytes
) -> None:
    def leaky_encode(host: str, *, uts46: bool, std3_rules: bool) -> bytes:
        del host, uts46, std3_rules
        return encoded

    monkeypatch.setattr(idna, "encode", leaky_encode)

    with pytest.raises(UnsupportedArticleUrlError, match="public domain name"):
        parse_article_url("https://пример.рф/")


def test_length_limit_applies_to_the_encoded_link_with_its_fragment() -> None:
    prefix = "https://example.com/#"
    fitting = (MAX_ARTICLE_URL_LENGTH - len(prefix)) // len("%D1%84")

    assert parse_article_url(prefix + "ф" * fitting).url == "https://example.com/"
    with pytest.raises(UnsupportedArticleUrlError, match=str(MAX_ARTICLE_URL_LENGTH)):
        parse_article_url(prefix + "ф" * (fitting + 1))


def test_length_limit_applies_to_the_link_as_typed_even_when_encoding_shortens_it() -> None:
    ignored = "\u00ad" * 200
    typed = f"https://при{ignored}мер.рф/"
    padding = MAX_ARTICLE_URL_LENGTH - len(typed)

    assert parse_article_url(typed + "a" * padding).host == "xn--e1afmkfd.xn--p1ai"
    with pytest.raises(UnsupportedArticleUrlError, match=str(MAX_ARTICLE_URL_LENGTH)):
        parse_article_url(typed + "a" * (padding + 1))


@pytest.mark.parametrize("raw", ["https://пример.рф/next", "https://example.com/путь"])
def test_redirect_target_is_not_normalised_like_a_typed_link(raw: str) -> None:
    with pytest.raises(UnsupportedArticleUrlError):
        parse_redirect_url(raw)


def test_refusal_is_an_invalid_document_so_nothing_is_counted_or_stored() -> None:
    with pytest.raises(InvalidDocumentError):
        parse_article_url("https://localhost/")


def test_redirect_target_must_already_be_https() -> None:
    assert parse_redirect_url("https://example.com/next").url == "https://example.com/next"
    with pytest.raises(UnsupportedArticleUrlError, match="must be an https link"):
        parse_redirect_url("http://example.com/next")


def test_redirect_target_is_not_trimmed_like_a_typed_link() -> None:
    with pytest.raises(UnsupportedArticleUrlError):
        parse_redirect_url(" https://example.com/next")


def test_link_exactly_at_the_length_limit_is_read_and_one_longer_is_refused() -> None:
    prefix = "https://example.com/"
    exact = prefix + "a" * (MAX_ARTICLE_URL_LENGTH - len(prefix))

    assert parse_article_url(exact).url == exact
    with pytest.raises(UnsupportedArticleUrlError, match=str(MAX_ARTICLE_URL_LENGTH)):
        parse_article_url(exact + "a")


def test_upgraded_link_cannot_grow_past_the_length_limit() -> None:
    prefix = "http://example.com/"
    at_limit = prefix + "a" * (MAX_ARTICLE_URL_LENGTH - len(prefix))

    with pytest.raises(UnsupportedArticleUrlError, match=str(MAX_ARTICLE_URL_LENGTH)):
        parse_article_url(at_limit)


def test_host_at_its_length_limit_is_public_and_one_longer_is_not() -> None:
    labels = ["a" * 63, "b" * 63, "c" * 63, "d" * 57, "com"]
    host = ".".join(labels)

    assert len(host) == MAX_HOST_LENGTH
    assert is_public_host_name(host)
    assert not is_public_host_name("e" + host)


@pytest.mark.parametrize("target", ["", "relative", "/a#fragment", "/a b", "/é"])
def test_article_url_refuses_a_target_that_is_not_an_absolute_visible_path(target: str) -> None:
    with pytest.raises(UnsupportedArticleUrlError, match="path must start with /"):
        ArticleUrl(host="example.com", target=target)


@pytest.mark.parametrize("host", ["127.0.0.1", "localhost", "metadata.google.internal", "Example.com"])
def test_article_url_refuses_a_host_that_is_not_a_public_lowercase_name(host: str) -> None:
    with pytest.raises(UnsupportedArticleUrlError, match="public domain name"):
        ArticleUrl(host=host, target="/")
