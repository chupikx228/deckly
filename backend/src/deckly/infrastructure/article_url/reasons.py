from enum import StrEnum


class ArticleReason(StrEnum):
    UNREACHABLE = "unreachable"
    NO_SECURE_ANSWER = "no_secure_answer"
    CERTIFICATE = "certificate"
    TRANSPORT = "transport"
    SITE_THROTTLED = "site_throttled"
    SITE_ERROR = "site_error"
    SITE_REFUSED = "site_refused"
    ROBOTS_DISALLOWED = "robots_disallowed"
    ROBOTS_ERROR = "robots_error"
    UNFOLLOWABLE_REDIRECT = "unfollowable_redirect"
    TOO_MANY_REDIRECTS = "too_many_redirects"
    DAMAGED_BODY = "damaged_body"
    UNSUPPORTED_ENCODING = "unsupported_encoding"
    NOT_HTML = "not_html"
    NO_TEXT = "no_text"
    EXTRACTOR_TIMEOUT = "extractor_timeout"
    EXTRACTOR_OVERFLOW = "extractor_overflow"
    EXTRACTOR_EXIT = "extractor_exit"
    EXTRACTOR_OUTPUT = "extractor_output"
    UNCLASSIFIED = "unclassified"
