import subprocess
import zipfile
from pathlib import Path, PurePosixPath

from defusedxml import ElementTree
from defusedxml.common import DefusedXmlException

from config import MAX_OUTPUT_BYTES, OPERATIONS

PRESETS = {'screen': '/screen', 'ebook': '/ebook', 'printer': '/printer', 'prepress': '/prepress'}
LANGUAGES = {'eng', 'spa', 'fra', 'deu', 'por', 'ita', 'ind'}


def validate_input(path: Path, operation: str) -> None:
    with path.open('rb') as source:
        signature = source.read(1024)
    if operation.startswith('pdf-to-') or operation in {'compress-pdf', 'ocr-pdf'}:
        if b'%PDF-' not in signature:
            raise ValueError('Input is not a PDF document.')
        return
    if not signature.startswith(b'PK\x03\x04'):
        raise ValueError('Input must be an OOXML Office document.')
    try:
        with zipfile.ZipFile(path) as archive:
            entries = archive.infolist()
            names = {entry.filename for entry in entries}
            expected = {'word-to-pdf': 'word/document.xml', 'excel-to-pdf': 'xl/workbook.xml', 'powerpoint-to-pdf': 'ppt/presentation.xml'}[operation]
            if expected not in names or len(entries) > 10000:
                raise ValueError('Office document does not match the selected operation.')
            if sum(entry.file_size for entry in entries) > 300 * 1024 * 1024:
                raise ValueError('Office document expands beyond the allowed size.')
            if any(entry.file_size > 100 * 1024 * 1024 or (entry.file_size > 1024 * 1024 and entry.file_size > max(entry.compress_size, 1) * 200) for entry in entries):
                raise ValueError('Office document contains an oversized archive entry.')
            if any('vbaproject.bin' in name.lower() or '/externallinks/' in name.lower() or '/embeddings/' in name.lower() for name in names):
                raise ValueError('Macros, external workbook links and embedded objects are not supported.')
            if any(PurePosixPath(name).is_absolute() or '..' in PurePosixPath(name).parts or '\\' in name for name in names):
                raise ValueError('Office document contains an invalid archive path.')
            relationships = [entry for entry in entries if entry.filename.lower().endswith('.rels')]
            if sum(entry.file_size for entry in relationships) > 5 * 1024 * 1024:
                raise ValueError('Office relationships are too large.')
            for entry in relationships:
                root = ElementTree.fromstring(archive.read(entry))
                if any(element.attrib.get('TargetMode', '').lower() == 'external' for element in root.iter()):
                    raise ValueError('Office documents with external references are not supported.')
    except (zipfile.BadZipFile, ElementTree.ParseError, DefusedXmlException) as exc:
        raise ValueError('Invalid Office document.') from exc


def run_command(args: list[str], timeout: int = 200) -> None:
    subprocess.run(args, check=True, timeout=timeout, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def convert(operation: str, directory: Path, preset: str = 'ebook', language: str = 'eng') -> Path:
    if operation not in OPERATIONS:
        raise ValueError('Unsupported conversion operation.')
    source_ext, output_ext, _ = OPERATIONS[operation]
    source = directory / ('input' + source_ext)
    output = directory / ('output' + output_ext)
    validate_input(source, operation)

    if operation == 'pdf-to-word':
        from pdf2docx import Converter
        converter = Converter(str(source))
        try:
            converter.convert(str(output))
        finally:
            converter.close()
    elif operation == 'pdf-to-excel':
        import pdfplumber
        from openpyxl import Workbook
        from openpyxl.styles import Alignment
        from openpyxl.utils import get_column_letter
        workbook = Workbook()
        workbook.remove(workbook.active)
        tables_found = 0
        with pdfplumber.open(source) as pdf:
            if len(pdf.pages) > 500:
                raise ValueError('PDF exceeds the 500-page limit.')
            for page_number, page in enumerate(pdf.pages, 1):
                for table in page.find_tables():
                    rows = table.extract()
                    if not rows:
                        continue
                    tables_found += 1
                    sheet = workbook.create_sheet(f'P{page_number} T{tables_found}'[:31])
                    column_widths = {}
                    for row_number, (row, geometry) in enumerate(zip(rows, table.rows), 1):
                        sheet.append([str(cell) if cell is not None else '' for cell in row])
                        sheet.row_dimensions[row_number].height = min(geometry.bbox[3] - geometry.bbox[1], 409.5)
                        for column_number, bounds in enumerate(geometry.cells, 1):
                            if bounds:
                                width = bounds[2] - bounds[0]
                                column_widths[column_number] = min(column_widths.get(column_number, width), width)
                        for cell in sheet[row_number]:
                            cell.data_type = 's'
                            cell.alignment = Alignment(vertical='top', wrap_text='\n' in (cell.value or ''))
                    for column_number, width in column_widths.items():
                        sheet.column_dimensions[get_column_letter(column_number)].width = min(max(width / 7, 1), 255)
        if not tables_found:
            raise ValueError('No tables detected; a spreadsheet was not created.')
        workbook.save(output)
    elif operation in {'word-to-pdf', 'excel-to-pdf', 'powerpoint-to-pdf'}:
        profile = directory / 'lo-profile'
        run_command(['soffice', '--headless', f'-env:UserInstallation={profile.as_uri()}', '--convert-to', 'pdf:writer_pdf_Export' if operation == 'word-to-pdf' else 'pdf', '--outdir', str(directory), str(source)])
        generated = directory / 'input.pdf'
        if not generated.is_file():
            raise ValueError('Office conversion did not produce a PDF.')
        generated.rename(output)
    elif operation == 'compress-pdf':
        if preset not in PRESETS:
            raise ValueError('Unsupported compression preset.')
        run_command(['gs', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', f'-dPDFSETTINGS={PRESETS[preset]}', f'-sOutputFile={output}', str(source)])
    elif operation == 'ocr-pdf':
        if language not in LANGUAGES:
            raise ValueError('Unsupported OCR language.')
        run_command(['ocrmypdf', '--skip-text', '--output-type', 'pdf', '--language', language, str(source), str(output)])

    if not output.is_file() or not 0 < output.stat().st_size <= MAX_OUTPUT_BYTES:
        raise ValueError('Conversion output is missing or exceeds the allowed size.')
    if output_ext == '.pdf':
        with output.open('rb') as result:
            if result.read(5) != b'%PDF-':
                raise ValueError('Conversion did not produce a valid PDF.')
    return output
