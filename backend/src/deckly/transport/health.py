from typing import Annotated, Self

from fastapi import APIRouter, Depends, Header
from pydantic import Field

from deckly.application.health import CheckHealth, GenerationCapabilities, HealthReport, ServiceStatus
from deckly.domain.generation import SourceKind
from deckly.domain.notes.note_type import NoteType
from deckly.transport.body import ResponseBody, is_none
from deckly.transport.dependencies import check_health_use_case
from deckly.transport.generations import CLIENT_ID_HEADER, CanonicalUuid, QuotaBody


class CapabilitiesBody(ResponseBody):
    note_types: tuple[NoteType, ...] = Field(alias="noteTypes")
    source_kinds: tuple[SourceKind, ...] = Field(alias="sourceKinds")
    max_document_bytes: int = Field(alias="maxDocumentBytes")
    max_recording_bytes: int = Field(alias="maxRecordingBytes")

    @classmethod
    def from_capabilities(cls, capabilities: GenerationCapabilities) -> Self:
        return cls(
            note_types=capabilities.note_types,
            source_kinds=capabilities.source_kinds,
            max_document_bytes=capabilities.max_document_bytes,
            max_recording_bytes=capabilities.max_recording_bytes,
        )


class HealthBody(ResponseBody):
    status: ServiceStatus
    version: str
    capabilities: CapabilitiesBody
    quota: QuotaBody | None = Field(default=None, exclude_if=is_none)

    @classmethod
    def from_report(cls, report: HealthReport) -> Self:
        return cls(
            status=report.status,
            version=report.version,
            capabilities=CapabilitiesBody.from_capabilities(report.capabilities),
            quota=None if report.quota is None else QuotaBody.from_quota(report.quota),
        )


router = APIRouter()


@router.get("/health")
async def get_health(
    client_id: Annotated[CanonicalUuid | None, Header(alias=CLIENT_ID_HEADER)] = None,
    *,
    check: Annotated[CheckHealth, Depends(check_health_use_case)],
) -> HealthBody:
    return HealthBody.from_report(await check(client_id))
