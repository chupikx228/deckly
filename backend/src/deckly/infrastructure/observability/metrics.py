from dataclasses import dataclass
from enum import StrEnum

from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram

STAGE_BUCKETS = (0.01, 0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0)
JOB_BUCKETS = (0.1, 0.5, 1.0, 5.0, 10.0, 30.0, 60.0, 120.0, 180.0, 240.0, 300.0, 600.0)
MODERATION_GATE = "moderation"
DOCUMENT_UPLOAD_GATE = "document_upload"
RECORDING_UPLOAD_GATE = "recording_upload"
RECORDING_URL_GATE = "recording_url"
ARTICLE_URL_GATE = "article_url"
VISION_GATE = "vision"
DOCUMENT_PARSE_GATE = "document_parse"
REAL_TIME_FACTOR_BUCKETS = (0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0, 1.5)
PROVIDER_BUCKETS = (0.05, 0.1, 0.25, 0.5, 1.0, 2.0, 5.0, 10.0, 20.0, 40.0, 90.0, 180.0)


class CacheLookup(StrEnum):
    HIT = "hit"
    MISS = "miss"
    CORRUPT = "corrupt"
    ERROR = "error"


class GateWait(StrEnum):
    ACQUIRED = "acquired"
    ABANDONED = "abandoned"


class RateLimit(StrEnum):
    GENERATION_CLIENT = "generation_client"
    GENERATION_ADDRESS = "generation_address"
    NOTE_REGENERATION = "note_regeneration"
    NOTE_REGENERATION_ADDRESS = "note_regeneration_address"
    CHAT_TURN_CLIENT = "chat_turn_client"
    CHAT_TURN_ADDRESS = "chat_turn_address"
    DOCUMENT_UPLOAD_CLIENT = "document_upload_client"
    DOCUMENT_UPLOAD_ADDRESS = "document_upload_address"
    RECORDING_URL_CLIENT = "recording_url_client"
    RECORDING_URL_ADDRESS = "recording_url_address"
    RECORDING_URL_SERVER = "recording_url_server"
    ARTICLE_URL_CLIENT = "article_url_client"
    ARTICLE_URL_ADDRESS = "article_url_address"
    ARTICLE_URL_SERVER = "article_url_server"


@dataclass(frozen=True, slots=True)
class Metrics:
    registry: CollectorRegistry
    jobs_admitted: Counter
    jobs_cancelled: Counter
    jobs_finished: Counter
    job_duration: Histogram
    stage_duration: Histogram
    provider_call_duration: Histogram
    provider_retries: Counter
    provider_circuit_rejections: Counter
    provider_circuit_open: Gauge
    cache_lookups: Counter
    transcript_cache_lookups: Counter
    queue_depth: Gauge
    gate_in_flight: Gauge
    gate_limit: Gauge
    gate_wait: Histogram
    gate_rejections: Counter
    rate_limit_rejections: Counter
    recording_url_fetches: Counter
    recording_url_egress_refusals: Counter
    article_url_fetches: Counter
    article_url_egress_refusals: Counter
    article_url_truncations: Counter
    transcription_real_time_factor: Histogram
    recording_decode_truncations: Counter
    occlusion_drafts: Counter
    pdf_parses: Counter


def create_metrics() -> Metrics:
    registry = CollectorRegistry()
    return Metrics(
        registry=registry,
        jobs_admitted=Counter(
            "deckly_generation_jobs_admitted",
            "Generation requests answered by POST /generations, by admission outcome and source kind.",
            ["outcome", "source"],
            registry=registry,
        ),
        jobs_cancelled=Counter(
            "deckly_generation_jobs_cancelled",
            "Generation jobs cancelled by their client.",
            registry=registry,
        ),
        jobs_finished=Counter(
            "deckly_generation_jobs_finished",
            "Generation jobs a worker finished, by outcome, failure code and source kind.",
            ["outcome", "failure_code", "source"],
            registry=registry,
        ),
        job_duration=Histogram(
            "deckly_generation_job_duration_seconds",
            "Wall time a worker spent on one generation job, by outcome and source kind.",
            ["outcome", "source"],
            buckets=JOB_BUCKETS,
            registry=registry,
        ),
        stage_duration=Histogram(
            "deckly_generation_stage_duration_seconds",
            "Time spent in one pipeline stage, by stage, outcome and source kind.",
            ["stage", "outcome", "source"],
            buckets=STAGE_BUCKETS,
            registry=registry,
        ),
        provider_call_duration=Histogram(
            "deckly_provider_call_duration_seconds",
            "Duration of one attempt at an outbound provider call, by operation and outcome.",
            ["operation", "outcome"],
            buckets=PROVIDER_BUCKETS,
            registry=registry,
        ),
        provider_retries=Counter(
            "deckly_provider_call_retries",
            "Provider call attempts that were retried after a transient failure.",
            ["operation"],
            registry=registry,
        ),
        provider_circuit_rejections=Counter(
            "deckly_provider_circuit_rejections",
            "Provider calls refused without an attempt because the circuit was open.",
            ["operation"],
            registry=registry,
        ),
        provider_circuit_open=Gauge(
            "deckly_provider_circuit_open",
            "1 while the circuit breaker of a provider operation is open or half open.",
            ["operation"],
            registry=registry,
        ),
        cache_lookups=Counter(
            "deckly_generation_cache_lookups",
            "Generation result cache lookups, by result.",
            ["result"],
            registry=registry,
        ),
        transcript_cache_lookups=Counter(
            "deckly_transcript_cache_lookups",
            "Recording transcript cache lookups, by result.",
            ["result"],
            registry=registry,
        ),
        queue_depth=Gauge(
            "deckly_generation_queue_depth",
            "Generation jobs waiting in the queue, read when the API is scraped.",
            ["queue"],
            registry=registry,
        ),
        gate_in_flight=Gauge(
            "deckly_gate_in_flight",
            "Calls currently holding a slot of a concurrency gate.",
            ["gate"],
            registry=registry,
        ),
        gate_limit=Gauge(
            "deckly_gate_limit",
            "Slots of a concurrency gate, the ceiling of its in-flight count.",
            ["gate"],
            registry=registry,
        ),
        gate_wait=Histogram(
            "deckly_gate_wait_seconds",
            "Time a call waited for a slot of a concurrency gate, by outcome: acquired one, or abandoned.",
            ["gate", "outcome"],
            buckets=STAGE_BUCKETS,
            registry=registry,
        ),
        gate_rejections=Counter(
            "deckly_gate_rejections",
            "Calls refused at once because every slot of a concurrency gate was taken.",
            ["gate"],
            registry=registry,
        ),
        rate_limit_rejections=Counter(
            "deckly_rate_limit_rejections",
            "Requests refused by a rate limit, by limit.",
            ["limit"],
            registry=registry,
        ),
        recording_url_fetches=Counter(
            "deckly_recording_url_fetches",
            "Recordings fetched from a URL, by outcome.",
            ["outcome"],
            registry=registry,
        ),
        recording_url_egress_refusals=Counter(
            "deckly_recording_url_egress_refusals",
            "Connections the recording fetch egress proxy refused, by reason.",
            ["reason"],
            registry=registry,
        ),
        article_url_fetches=Counter(
            "deckly_article_url_fetches",
            "Web pages fetched from a URL as articles, by outcome.",
            ["outcome"],
            registry=registry,
        ),
        article_url_egress_refusals=Counter(
            "deckly_article_url_egress_refusals",
            "Connections the article fetch egress proxy refused, by reason.",
            ["reason"],
            registry=registry,
        ),
        article_url_truncations=Counter(
            "deckly_article_url_truncations",
            "Fetched pages cut short before extraction or storage, by the limit that cut them.",
            ["limit"],
            registry=registry,
        ),
        transcription_real_time_factor=Histogram(
            "deckly_transcription_real_time_factor",
            "Seconds spent transcribing one recording per second of its decoded audio.",
            buckets=REAL_TIME_FACTOR_BUCKETS,
            registry=registry,
        ),
        recording_decode_truncations=Counter(
            "deckly_recording_decode_truncations",
            "Recordings whose decoded audio ran past the duration cap and was cut there.",
            registry=registry,
        ),
        occlusion_drafts=Counter(
            "deckly_occlusion_drafts",
            "Image-occlusion drafts the media stage finished, by outcome: attached, rejected for a reason, "
            "or failed for a cause.",
            ["outcome"],
            registry=registry,
        ),
        pdf_parses=Counter(
            "deckly_pdf_parses",
            "PDF parses that ran to an answer or were stopped, by reason: ok, or why the PDF was refused.",
            ["reason"],
            registry=registry,
        ),
    )
