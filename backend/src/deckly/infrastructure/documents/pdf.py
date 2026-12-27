import io
import struct
import zlib
from collections.abc import Generator
from itertools import islice

from pypdf import PageObject, PasswordType, PdfReader, apply_configuration
from pypdf.errors import DependencyError, PyPdfError
from pypdf.generic import ArrayObject, StreamObject

from deckly.application.exceptions import EncryptedDocumentError, UnreadableDocumentError
from deckly.infrastructure.documents.extraction import MAX_EXTRACTED_UNITS, ExtractedUnit, ExtractionDeadline

MAX_DECODED_STREAM_BYTES = 16 * 1024 * 1024
MAX_DECODED_CONTENT_BYTES = 64 * 1024 * 1024
MAX_FORM_INVOCATIONS_PER_PAGE = 500
MAX_PAGE_TREE_ENTRIES = 5_000
MAX_COPIED_PAGE_ENTRIES = 500_000
MAX_DECODING_WORK_BYTES = 64 * 1024 * 1024
MAX_CONTENT_STREAM_TOKENS = 500_000
MAX_FLATE_RECOVERY_BYTES = 1024 * 1024
MAX_CROSS_REFERENCE_ENTRIES = 250_000
PAGE_CONTENTS = "/Contents"
NO_PASSWORD = ""
UNREADABLE_PDF_ERRORS = (
    PyPdfError,
    ArithmeticError,
    AttributeError,
    EOFError,
    LookupError,
    OSError,
    RecursionError,
    TypeError,
    ValueError,
    struct.error,
    zlib.error,
)


def open_reader(content: bytes) -> PdfReader:
    reader = PdfReader(
        io.BytesIO(content),
        xref_stream_maximum_entries=MAX_CROSS_REFERENCE_ENTRIES,
        xref_rebuild_maximum_entries=MAX_CROSS_REFERENCE_ENTRIES,
    )
    if reader.is_encrypted and reader.decrypt(NO_PASSWORD) is PasswordType.NOT_DECRYPTED:
        message = "the PDF needs a password to open"
        raise EncryptedDocumentError(message)
    return reader


def decode_listed_streams(page: PageObject, deadline: ExtractionDeadline) -> None:
    contents = page.get(PAGE_CONTENTS)
    listed = None if contents is None else contents.get_object()
    if not isinstance(listed, ArrayObject):
        return
    decoded = 0
    for entry in listed:
        deadline.check()
        stream = entry.get_object()
        if isinstance(stream, StreamObject):
            decoded += len(stream.get_data())
        if decoded > MAX_DECODED_STREAM_BYTES:
            message = f"the content streams of one page inflate past {MAX_DECODED_STREAM_BYTES} bytes"
            raise UnreadableDocumentError(message)
    deadline.check()


def decoded_content_bytes(page: PageObject) -> int:
    contents = page.get_contents()
    return 0 if contents is None else len(contents.get_data())


def read_pages(content: bytes, deadline: ExtractionDeadline) -> Generator[ExtractedUnit]:
    reader = open_reader(content)
    decoded = 0
    for number, page in enumerate(islice(reader.pages, MAX_EXTRACTED_UNITS), start=1):
        deadline.check()
        decode_listed_streams(page, deadline)
        decoded += decoded_content_bytes(page)
        if decoded > MAX_DECODED_CONTENT_BYTES:
            message = f"the PDF's page content inflates past {MAX_DECODED_CONTENT_BYTES} bytes"
            raise UnreadableDocumentError(message)
        yield ExtractedUnit(
            number=number, text=page.extract_text(visitor_operand_before=deadline.check_operation)
        )


def pdf_pages(content: bytes, deadline: ExtractionDeadline) -> Generator[ExtractedUnit]:
    with apply_configuration(
        zlib_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        lzw_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        run_length_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        jbig2_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        brotli_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        ascii85_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        array_based_stream_maximum_output_length=MAX_DECODED_STREAM_BYTES,
        zlib_maximum_recovery_input_length=MAX_FLATE_RECOVERY_BYTES,
        stream_decoding_work_maximum_length=MAX_DECODING_WORK_BYTES,
        stream_parsing_work_maximum_count=MAX_CONTENT_STREAM_TOKENS,
        xform_maximum_invocations_per_extraction=MAX_FORM_INVOCATIONS_PER_PAGE,
        page_tree_maximum_entries=MAX_PAGE_TREE_ENTRIES,
        page_tree_maximum_page_entries=MAX_COPIED_PAGE_ENTRIES,
    ):
        try:
            yield from read_pages(content, deadline)
        except DependencyError as error:
            message = "the PDF is encrypted with a cipher this service does not decrypt"
            raise EncryptedDocumentError(message) from error
        except UNREADABLE_PDF_ERRORS as error:
            message = f"the PDF could not be read: {type(error).__name__}"
            raise UnreadableDocumentError(message) from error
