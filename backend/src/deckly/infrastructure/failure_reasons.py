from enum import StrEnum


def noted_reason[Reason: StrEnum](error: BaseException, vocabulary: type[Reason], fallback: Reason) -> Reason:
    notes: tuple[str, ...] = tuple(getattr(error, "__notes__", ()))
    return next((reason for reason in vocabulary if reason in notes), fallback)
