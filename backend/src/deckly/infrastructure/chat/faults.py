import logging
from collections.abc import Iterator
from contextlib import contextmanager

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.infrastructure.llm.client import LlmError
from deckly.infrastructure.moderation.moderator import UnusableVerdictError
from deckly.infrastructure.provider_faults import PROVIDER_FAULT_RETRY_AFTER_SECONDS
from deckly.infrastructure.resilience import ProviderOperation

logger = logging.getLogger(__name__)


@contextmanager
def chat_faults_as_upstream(operation: ProviderOperation) -> Iterator[None]:
    try:
        yield
    except (LlmError, UnusableVerdictError) as error:
        logger.warning("chat_provider_fault", extra={"operation": operation, "error": type(error).__name__})
        raise UpstreamUnavailableError(PROVIDER_FAULT_RETRY_AFTER_SECONDS) from None
