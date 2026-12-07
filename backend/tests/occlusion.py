import json
from collections.abc import Awaitable, Callable
from pathlib import Path
from uuid import UUID

from deckly.domain.media import Media, MediaKind
from deckly.domain.notes.image_occlusion import OcclusionDraft
from deckly.infrastructure.llm.client import LlmReply, LlmStop
from deckly.infrastructure.media.thumbnail import PNG_TYPE, Thumbnail
from deckly.infrastructure.resilience import ResilientCaller, RetryPolicy
from deckly.infrastructure.vision.client import VisionPrompt
from deckly.infrastructure.vision.locator import OcclusionLocator, OcclusionStage
from tests.domain.builders import SOURCES
from tests.fakes import ManualTime, fresh_metrics, fresh_probe

FIXTURES = Path(__file__).resolve().parent / "fixtures" / "vision"
INJECTED_INSTRUCTION_PNG = (FIXTURES / "injected_instruction.png").read_bytes()
HEART_TERMS = ("Aorta", "Right atrium", "Left ventricle")
DRAFT_NUMBER_OFFSET = 500
DOWNLOAD_POLICY = RetryPolicy(
    max_attempts=2, attempt_timeout_seconds=8, deadline_seconds=20, base_delay_seconds=1, max_delay_seconds=3
)

type VisionAnswer = LlmReply | Exception | Callable[[], Awaitable[LlmReply]]
type ThumbnailAnswer = Thumbnail | Exception | Callable[[], Awaitable[Thumbnail]]


def draft_id(number: int) -> UUID:
    return UUID(int=DRAFT_NUMBER_OFFSET + number, version=4)


def occlusion_draft(
    number: int = 1,
    terms: tuple[str, ...] = HEART_TERMS,
    diagram: str = "labelled diagram of the human heart",
) -> OcclusionDraft:
    return OcclusionDraft(
        client_id=draft_id(number), diagram=diagram, terms=terms, language="en", sources=SOURCES[:1]
    )


def diagram_image(number: int = 1) -> Media:
    return Media(
        media_id=UUID(int=900 + number, version=4),
        kind=MediaKind.IMAGE,
        url=f"https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Heart_{number}.svg/960px-Heart_{number}.png",
        license="CC0 1.0",
        alt="A labelled diagram of the human heart",
        width=960,
        height=960,
    )


AORTA = 1
RIGHT_ATRIUM = 2
LEFT_VENTRICLE = 3


def vision_reply(verdict: str = "usable", *labels: tuple[object, object]) -> LlmReply:
    document = {"verdict": verdict, "labels": [{"term": term, "box_2d": box} for term, box in labels]}
    return LlmReply(text=json.dumps(document), stop=LlmStop.COMPLETE)


AORTA_BOX: list[object] = [130, 700, 160, 790]
RIGHT_ATRIUM_BOX: list[object] = [280, 30, 310, 190]
USABLE_REPLY = vision_reply("usable", (AORTA, AORTA_BOX), (RIGHT_ATRIUM, RIGHT_ATRIUM_BOX))


class FakeVisionClient:
    def __init__(self, *answers: VisionAnswer) -> None:
        self.answers = list(answers) or [USABLE_REPLY]
        self.prompts: list[VisionPrompt] = []
        self.closed = False

    async def locate(self, prompt: VisionPrompt) -> LlmReply:
        self.prompts.append(prompt)
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, LlmReply):
            return answer
        if isinstance(answer, Exception):
            raise answer
        return await answer()

    async def aclose(self) -> None:
        self.closed = True


class FakeThumbnails:
    def __init__(self, *answers: ThumbnailAnswer) -> None:
        self.answers = list(answers) or [Thumbnail(content=INJECTED_INSTRUCTION_PNG, image_type=PNG_TYPE)]
        self.urls: list[str] = []
        self.closed = False

    async def download(self, url: str) -> Thumbnail:
        self.urls.append(url)
        answer = self.answers.pop(0) if len(self.answers) > 1 else self.answers[0]
        if isinstance(answer, Thumbnail):
            return answer
        if isinstance(answer, Exception):
            raise answer
        return await answer()

    async def aclose(self) -> None:
        self.closed = True


def locator_with(
    vision: FakeVisionClient | None = None,
    thumbnails: FakeThumbnails | None = None,
    time: ManualTime | None = None,
) -> OcclusionLocator:
    clock = time or ManualTime()
    return OcclusionLocator(
        thumbnails=thumbnails or FakeThumbnails(),
        download_caller=ResilientCaller(
            DOWNLOAD_POLICY, clock.breaker(), clock.runtime(), probe=fresh_probe()
        ),
        vision=vision or FakeVisionClient(),
    )


def occlusion_stage(
    locator: OcclusionLocator | None = None, *, max_drafts: int = 3, deadline_seconds: float = 60
) -> OcclusionStage:
    return OcclusionStage(
        locator=locator or locator_with(),
        max_drafts=max_drafts,
        deadline_seconds=deadline_seconds,
        metrics=fresh_metrics(),
    )


def drafts_with_outcome(stage: OcclusionStage, outcome: str) -> float:
    value = stage.metrics.registry.get_sample_value("deckly_occlusion_drafts_total", {"outcome": outcome})
    return 0.0 if value is None else value
