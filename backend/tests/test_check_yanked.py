import io
import json
from collections.abc import Mapping
from dataclasses import dataclass, field
from email.message import Message
from pathlib import Path
from urllib.error import HTTPError, URLError

import pytest
from scripts.check_yanked import ATTEMPTS, ExitCode, Index, main

PYPI_SOURCE = '{ registry = "https://pypi.org/simple" }'
AV_PATH = "av/19.0.1/json"
NUMPY_PATH = "numpy/2.5.4/json"
YANK_REASON = "Memory corruption (double free). Use 19.0.2 or later"

type Reply = bytes | Exception


def release_json(*, yanked: object, reason: str | None = None) -> bytes:
    info = {"name": "av", "version": "19.0.1", "yanked": yanked, "yanked_reason": reason}
    return json.dumps({"info": info, "urls": [{"yanked": yanked}], "vulnerabilities": []}).encode()


AVAILABLE = release_json(yanked=False)
YANKED = release_json(yanked=True, reason=YANK_REASON)


def http_error(status: int) -> HTTPError:
    return HTTPError(AV_PATH, status, "", Message(), io.BytesIO())


@dataclass
class CannedIndex:
    replies: Mapping[str, list[Reply]]
    requested: list[str] = field(default_factory=list)
    pauses: list[float] = field(default_factory=list)

    def fetch(self, path: str) -> bytes:
        self.requested.append(path)
        queued = self.replies[path]
        reply = queued.pop(0) if len(queued) > 1 else queued[0]
        if isinstance(reply, Exception):
            raise reply
        return reply

    @property
    def index(self) -> Index:
        return Index(fetch=self.fetch, pause=self.pauses.append)


@dataclass(frozen=True)
class Outcome:
    code: ExitCode
    output: str


def locked(name: str, version: str, source: str = PYPI_SOURCE) -> str:
    return f'[[package]]\nname = "{name}"\nversion = "{version}"\nsource = {source}\n'


def run(tmp_path: Path, canned: CannedIndex, *packages: str) -> Outcome:
    lockfile = tmp_path / "uv.lock"
    lockfile.write_text("version = 1\n" + "".join(packages), encoding="utf-8")
    out = io.StringIO()
    code = main([str(lockfile)], canned.index, out)
    return Outcome(code=code, output=out.getvalue())


def both() -> tuple[str, str]:
    return locked("av", "19.0.1"), locked("numpy", "2.5.4")


def test_release_that_is_not_yanked_passes(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [AVAILABLE]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.CLEAN
    assert "1 locked PyPI releases: 1 available, 0 yanked" in outcome.output
    assert canned.requested == [AV_PATH]


def test_yanked_release_fails_and_names_its_reason(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [YANKED], NUMPY_PATH: [AVAILABLE]})

    outcome = run(tmp_path, canned, *both())

    assert outcome.code is ExitCode.REJECTED
    assert f"yanked: av 19.0.1: {YANK_REASON}\n" in outcome.output
    assert "yanked: numpy" not in outcome.output
    assert "1 available, 1 yanked" in outcome.output


@pytest.mark.parametrize("reason", [None, "", "   "])
def test_yanked_release_without_a_reason_still_fails(tmp_path: Path, reason: str | None) -> None:
    canned = CannedIndex({AV_PATH: [release_json(yanked=True, reason=reason)]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.REJECTED
    assert "yanked: av 19.0.1: no reason given\n" in outcome.output


@pytest.mark.parametrize(
    ("reason", "printed"),
    [
        ("bad\r\n::error::forged", "bad ::error::forged"),
        ("bad\x1b[2Khidden\x00", "bad [2Khidden"),
        ("abc\u202edef\u2028ghi", "abc def ghi"),
        ("двойное освобождение", "двойное освобождение"),
    ],
)
def test_reason_is_printed_on_one_line_without_control_characters(
    tmp_path: Path, reason: str, printed: str
) -> None:
    canned = CannedIndex({AV_PATH: [release_json(yanked=True, reason=reason)]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert f"yanked: av 19.0.1: {printed}\n" in outcome.output


def test_missing_release_fails_without_retrying(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [http_error(404)]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.REJECTED
    assert "missing from PyPI: av 19.0.1\n" in outcome.output
    assert canned.requested == [AV_PATH]
    assert canned.pauses == []


@pytest.mark.parametrize(
    ("failure", "described"),
    [
        (URLError("unreachable"), "URLError"),
        (TimeoutError(), "TimeoutError"),
        (ConnectionResetError(), "ConnectionResetError"),
        (http_error(503), "HTTP 503"),
        (http_error(429), "HTTP 429"),
    ],
)
def test_network_error_is_retried_then_reported_as_not_checked(
    tmp_path: Path, failure: Exception, described: str
) -> None:
    canned = CannedIndex({AV_PATH: [failure]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.UNCHECKED
    assert f"could not check: av 19.0.1: {described} after 3 attempts\n" in outcome.output
    assert "yanked: av" not in outcome.output
    assert len(canned.requested) == ATTEMPTS
    assert canned.pauses == [2, 4]


def test_release_checked_on_the_last_attempt_counts(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [URLError("a"), URLError("b"), YANKED]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.REJECTED
    assert "could not check: av" not in outcome.output


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"<html>captive portal</html>",
        b"{}",
        b'{"info": {}}',
        b'{"info": {"yanked": null}}',
        release_json(yanked="false"),
        release_json(yanked=0),
        release_json(yanked=True, reason="\ud800"),
    ],
)
def test_response_without_a_boolean_yank_flag_is_never_taken_as_available(
    tmp_path: Path, body: bytes
) -> None:
    canned = CannedIndex({AV_PATH: [body]})

    outcome = run(tmp_path, canned, locked("av", "19.0.1"))

    assert outcome.code is ExitCode.UNCHECKED
    assert "could not check: av 19.0.1: unreadable response" in outcome.output


def test_yank_outranks_a_release_that_could_not_be_checked(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [YANKED], NUMPY_PATH: [URLError("unreachable")]})

    outcome = run(tmp_path, canned, *both())

    assert outcome.code is ExitCode.REJECTED
    assert "yanked: av 19.0.1" in outcome.output
    assert "could not check: numpy 2.5.4" in outcome.output


def test_packages_from_elsewhere_are_listed_as_skipped_and_never_requested(tmp_path: Path) -> None:
    canned = CannedIndex({AV_PATH: [AVAILABLE]})

    outcome = run(
        tmp_path,
        canned,
        locked("av", "19.0.1"),
        locked("deckly-backend", "0.1.0", '{ editable = "." }'),
        locked("local", "1.0", '{ path = "../local.whl" }'),
        locked("forked", "2.0", '{ git = "https://example.test/forked?rev=1#abc" }'),
        locked("mirrored", "3.0", '{ registry = "https://example.test/simple" }'),
        '[[package]]\nname = "unversioned"\nsource = { directory = "../unversioned" }\n',
    )

    assert outcome.code is ExitCode.CLEAN
    assert canned.requested == [AV_PATH]
    for line in (
        "deckly-backend 0.1.0 (editable)",
        "local 1.0 (path)",
        "forked 2.0 (git)",
        "mirrored 3.0 (registry)",
        "unversioned (no version) (directory)",
    ):
        assert f"skipped, not from PyPI: {line}\n" in outcome.output
    assert "example.test" not in outcome.output


def test_lockfile_with_nothing_to_check_does_not_pass(tmp_path: Path) -> None:
    canned = CannedIndex({})

    outcome = run(tmp_path, canned, locked("deckly-backend", "0.1.0", '{ editable = "." }'))

    assert outcome.code is ExitCode.UNCHECKED
    assert "could not check: the lockfile names no PyPI release" in outcome.output
