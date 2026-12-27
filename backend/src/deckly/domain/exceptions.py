class DomainError(Exception):
    pass


class NotFoundError(DomainError):
    pass


class ConflictError(DomainError):
    pass


class PolicyViolationError(DomainError):
    pass


class InvariantViolationError(DomainError):
    pass


class JobNotFoundError(NotFoundError):
    pass


class InvalidJobTransitionError(ConflictError):
    pass


class JobAlreadyTerminalError(InvalidJobTransitionError):
    pass


class TopicRejectedError(PolicyViolationError):
    pass


class DocumentRegenerationUnsupportedError(PolicyViolationError):
    pass


class DocumentNotSupportedForGenerationError(PolicyViolationError):
    pass


class InvalidJobIdError(InvariantViolationError):
    pass


class InvalidFailureCodeError(InvariantViolationError):
    pass


class InvalidTimestampError(InvariantViolationError):
    pass


class InvalidProgressError(InvariantViolationError):
    pass


class ProgressRegressionError(InvariantViolationError):
    pass


class StageRegressionError(InvariantViolationError):
    pass


class InvalidNoteError(InvariantViolationError):
    pass


class InvalidClozeError(InvalidNoteError):
    pass


class DistractorMatchesAnswerError(InvalidNoteError):
    pass


class MissingSourceError(InvalidNoteError):
    pass


class UnsupportedNoteTypeError(InvariantViolationError):
    pass


class InvalidMediaError(InvariantViolationError):
    pass


class InvalidSourceError(InvariantViolationError):
    pass


class InvalidDeckError(InvariantViolationError):
    pass


class DuplicateClientIdError(InvariantViolationError):
    pass


class InvalidGenerationRequestError(InvariantViolationError):
    pass


class DocumentNotFoundError(NotFoundError):
    pass


class InvalidDocumentError(InvariantViolationError):
    pass


class DocumentTooLargeError(InvalidDocumentError):
    pass


class UnsupportedDocumentError(InvalidDocumentError):
    pass


class RecordingTooLongError(InvalidDocumentError):
    pass


class UnsupportedRecordingUrlError(InvalidDocumentError):
    pass


class RecordingUnavailableError(InvalidDocumentError):
    pass


class UnsupportedArticleUrlError(InvalidDocumentError):
    pass


class ArticleUnavailableError(InvalidDocumentError):
    pass


class ArticleBlockedByRobotsError(InvalidDocumentError):
    pass


class ArticleHasNoTextError(InvalidDocumentError):
    pass


class ChatTurnTooLargeError(InvariantViolationError):
    pass
