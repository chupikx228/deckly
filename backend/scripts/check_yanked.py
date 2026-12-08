import argparse
import sys
import time
import tomllib
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from enum import IntEnum, StrEnum
from functools import partial
from http import HTTPStatus
from http.client import HTTPException
from pathlib import Path
from typing import TextIO
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import urlopen

from pydantic import BaseModel, StrictBool, ValidationError

PYPI_REGISTRY = "https://pypi.org/simple"
REQUEST_TIMEOUT_SECONDS = 15
ATTEMPTS = 3
RETRY_PAUSE_SECONDS = 2
CONCURRENT_REQUESTS = 8


class LockedPackage(BaseModel):
    name: str
    version: str | None = None
    source: dict[str, str]


class Lockfile(BaseModel):
    package: list[LockedPackage]


class ReleaseInfo(BaseModel):
    yanked: StrictBool
    yanked_reason: str | None = None


class ReleaseDocument(BaseModel):
    info: ReleaseInfo


class Status(StrEnum):
    AVAILABLE = "available"
    YANKED = "yanked"
    MISSING = "missing from PyPI"
    UNCHECKED = "could not check"


class ExitCode(IntEnum):
    CLEAN = 0
    REJECTED = 1
    UNCHECKED = 2


@dataclass(frozen=True, slots=True)
class Release:
    name: str
    version: str


@dataclass(frozen=True, slots=True)
class Verdict:
    release: Release
    status: Status
    detail: str = ""


@dataclass(frozen=True, slots=True)
class Selection:
    releases: tuple[Release, ...]
    skipped: tuple[str, ...]


type Fetch = Callable[[str], bytes]
type Pause = Callable[[float], None]


def fetch_from_pypi(path: str) -> bytes:
    with urlopen(f"https://pypi.org/pypi/{path}", timeout=REQUEST_TIMEOUT_SECONDS) as response:
        return bytes(response.read())


@dataclass(frozen=True, slots=True)
class Index:
    fetch: Fetch
    pause: Pause


PYPI = Index(fetch=fetch_from_pypi, pause=time.sleep)


def select(lockfile: Lockfile) -> Selection:
    releases: list[Release] = []
    skipped: list[str] = []
    for package in lockfile.package:
        if package.source.get("registry") == PYPI_REGISTRY and package.version is not None:
            releases.append(Release(name=package.name, version=package.version))
        else:
            source = ", ".join(package.source)
            skipped.append(f"{package.name} {package.version or '(no version)'} ({source})")
    return Selection(releases=tuple(releases), skipped=tuple(skipped))


def release_path(release: Release) -> str:
    return f"{quote(release.name)}/{quote(release.version)}/json"


def verdict_from(release: Release, info: ReleaseInfo) -> Verdict:
    if not info.yanked:
        return Verdict(release, Status.AVAILABLE)
    printable = "".join(char if char.isprintable() else " " for char in info.yanked_reason or "")
    reason = " ".join(printable.split())
    return Verdict(release, Status.YANKED, reason or "no reason given")


def check(release: Release, index: Index) -> Verdict:
    failure = ""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            document = ReleaseDocument.model_validate_json(index.fetch(release_path(release)))
        except HTTPError as error:
            if error.code == HTTPStatus.NOT_FOUND:
                return Verdict(release, Status.MISSING)
            failure = f"HTTP {error.code}"
        except ValidationError:
            failure = "unreadable response"
        except (OSError, HTTPException) as error:
            failure = type(error).__name__
        else:
            return verdict_from(release, document.info)
        if attempt < ATTEMPTS:
            index.pause(RETRY_PAUSE_SECONDS * attempt)
    return Verdict(release, Status.UNCHECKED, f"{failure} after {ATTEMPTS} attempts")


def exit_code(verdicts: Sequence[Verdict]) -> ExitCode:
    statuses = {verdict.status for verdict in verdicts}
    if statuses & {Status.YANKED, Status.MISSING}:
        return ExitCode.REJECTED
    if not verdicts or Status.UNCHECKED in statuses:
        return ExitCode.UNCHECKED
    return ExitCode.CLEAN


def report(selection: Selection, verdicts: Sequence[Verdict], out: TextIO) -> None:
    out.writelines(f"skipped, not from PyPI: {skipped}\n" for skipped in selection.skipped)
    for verdict in verdicts:
        if verdict.status is Status.AVAILABLE:
            continue
        detail = f": {verdict.detail}" if verdict.detail else ""
        out.write(f"{verdict.status}: {verdict.release.name} {verdict.release.version}{detail}\n")
    if not verdicts:
        out.write(f"{Status.UNCHECKED}: the lockfile names no PyPI release\n")
    counts = ", ".join(
        f"{sum(verdict.status is status for verdict in verdicts)} {status}" for status in Status
    )
    out.write(f"{len(verdicts)} locked PyPI releases: {counts}\n")


def parse_lockfile_path(argv: Sequence[str]) -> Path:
    parser = argparse.ArgumentParser(prog="check_yanked")
    parser.add_argument("lockfile", type=Path)
    return Path(str(parser.parse_args(argv).lockfile))


def main(argv: Sequence[str], index: Index = PYPI, out: TextIO = sys.stdout) -> ExitCode:
    content = parse_lockfile_path(argv).read_text(encoding="utf-8")
    selection = select(Lockfile.model_validate(tomllib.loads(content)))
    with ThreadPoolExecutor(max_workers=CONCURRENT_REQUESTS) as pool:
        verdicts = tuple(pool.map(partial(check, index=index), selection.releases))
    report(selection, verdicts, out)
    return exit_code(verdicts)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
