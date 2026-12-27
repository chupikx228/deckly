import re
from typing import Final, Self

import httpx2

ERROR_TOKEN: Final = re.compile(r"[a-z0-9_.-]{1,64}")


def error_token(value: object) -> str | None:
    if isinstance(value, str) and ERROR_TOKEN.fullmatch(value):
        return value
    return None


def body_error_code(payload: object) -> str | None:
    match payload:
        case {"error": {**details}}:
            return error_token(details.get("code")) or error_token(details.get("type"))
    return None


def response_error_code(response: httpx2.Response) -> str | None:
    try:
        payload: object = response.json()
    except (ValueError, RecursionError):
        return None
    return body_error_code(payload)


class ProviderAnswer:
    http_status: int | None = None
    error_code: str | None = None

    def answered(self, status: int, code: str | None = None) -> Self:
        self.http_status = status
        return self.coded(code)

    def coded(self, code: str | None) -> Self:
        self.error_code = error_token(code)
        return self
