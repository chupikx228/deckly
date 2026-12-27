import logging
import traceback
from collections.abc import Iterator, Mapping
from typing import Final

from deckly.infrastructure.provider_errors import ProviderAnswer

TRACEBACK_HEADER: Final = "Traceback (most recent call last):\n"
CAUSE_SEPARATOR: Final = "\nThe above exception was the direct cause of the following exception:\n\n"
CONTEXT_SEPARATOR: Final = "\nDuring handling of the above exception, another exception occurred:\n\n"
GROUP_MEMBER_HEADER: Final = "\nException {number} of the group above:\n\n"


def type_name(error: BaseException) -> str:
    kind = type(error)
    if kind.__module__ == "builtins":
        return kind.__qualname__
    return f"{kind.__module__}.{kind.__qualname__}"


def summary(error: BaseException) -> str:
    facts = [type_name(error)]
    if isinstance(error, ProviderAnswer):
        if error.http_status is not None:
            facts.append(f"status={error.http_status}")
        if error.error_code is not None:
            facts.append(f"code={error.error_code}")
    return " ".join(facts)


def chain_parts(error: BaseException, seen: set[int]) -> Iterator[str]:
    seen.add(id(error))
    cause = error.__cause__
    context = None if error.__suppress_context__ else error.__context__
    if cause is not None and id(cause) not in seen:
        yield from chain_parts(cause, seen)
        yield CAUSE_SEPARATOR
    elif context is not None and id(context) not in seen:
        yield from chain_parts(context, seen)
        yield CONTEXT_SEPARATOR
    if error.__traceback__ is not None:
        yield TRACEBACK_HEADER
        yield from traceback.format_tb(error.__traceback__)
    yield f"{summary(error)}\n"
    if isinstance(error, BaseExceptionGroup):
        members: tuple[BaseException, ...] = error.exceptions
        for number, member in enumerate(members, start=1):
            if id(member) not in seen:
                yield GROUP_MEMBER_HEADER.format(number=number)
                yield from chain_parts(member, seen)


def redacted_traceback(error: BaseException) -> str:
    return "".join(chain_parts(error, set())).rstrip("\n")


def without_exception_text(value: object) -> object:
    match value:
        case BaseException():
            return summary(value)
        case dict():
            return {without_exception_text(key): without_exception_text(item) for key, item in value.items()}
        case list():
            return [without_exception_text(item) for item in value]
        case tuple():
            return tuple(without_exception_text(item) for item in value)
        case set() | frozenset():
            return [without_exception_text(item) for item in value]
    return value


def redacted_message(record: logging.LogRecord) -> str:
    message = str(without_exception_text(record.msg))
    args: object = record.args
    if not args:
        return message
    if isinstance(args, Mapping):
        return message % {key: without_exception_text(item) for key, item in args.items()}
    return message % without_exception_text(args)
