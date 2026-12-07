import asyncio
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Self
from uuid import UUID

from deckly.application.exceptions import UpstreamUnavailableError
from deckly.application.generations import Clock
from deckly.application.ports import DependencyProbe, Quota, QuotaReader
from deckly.domain.generation import SourceKind
from deckly.domain.notes.note_type import NoteType


class ServiceStatus(StrEnum):
    OK = "ok"
    DEGRADED = "degraded"


@dataclass(frozen=True, slots=True)
class GenerationCapabilities:
    note_types: tuple[NoteType, ...]
    source_kinds: tuple[SourceKind, ...]
    max_document_bytes: int
    max_recording_bytes: int

    @classmethod
    def for_deployment(
        cls,
        *,
        occlusion_enabled: bool,
        transcription_enabled: bool,
        max_document_bytes: int,
        max_recording_bytes: int,
    ) -> Self:
        return cls(
            note_types=tuple(
                note_type
                for note_type in NoteType
                if occlusion_enabled or note_type is not NoteType.IMAGE_OCCLUSION
            ),
            source_kinds=tuple(
                kind for kind in SourceKind if transcription_enabled or kind is not SourceKind.RECORDING
            ),
            max_document_bytes=max_document_bytes,
            max_recording_bytes=max_recording_bytes,
        )


@dataclass(frozen=True, slots=True)
class HealthReport:
    status: ServiceStatus
    version: str
    quota: Quota | None
    capabilities: GenerationCapabilities


@dataclass(frozen=True, slots=True)
class QuotaReading:
    readable: bool
    quota: Quota | None


UNREQUESTED = QuotaReading(readable=True, quota=None)
UNREADABLE = QuotaReading(readable=False, quota=None)


@dataclass(frozen=True, slots=True)
class CheckHealth:
    probes: tuple[DependencyProbe, ...]
    quota: QuotaReader
    clock: Clock
    version: str
    capabilities: GenerationCapabilities

    async def __call__(self, client_id: UUID | None) -> HealthReport:
        healthy, reading = await asyncio.gather(
            asyncio.gather(*(probe.is_healthy() for probe in self.probes)),
            self._read_quota(client_id, self.clock()),
        )
        return HealthReport(
            status=ServiceStatus.OK if all(healthy) and reading.readable else ServiceStatus.DEGRADED,
            version=self.version,
            quota=reading.quota,
            capabilities=self.capabilities,
        )

    async def _read_quota(self, client_id: UUID | None, now: datetime) -> QuotaReading:
        if client_id is None:
            return UNREQUESTED
        try:
            return QuotaReading(readable=True, quota=await self.quota.current(client_id, now))
        except UpstreamUnavailableError:
            return UNREADABLE
