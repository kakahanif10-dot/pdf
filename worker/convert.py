#!/usr/bin/env python3
"""Single-job conversion process. Run one job per isolated container."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

MAX_INPUT_BYTES = 50 * 1024 * 1024
MAX_OUTPUT_BYTES = 200 * 1024 * 1024
MAX_EXPANDED_BYTES = 250 * 1024 * 1024
TIMEOUT_SECONDS = 180
PDF_OPERATIONS = {'pdf-to-word', 'compress-pdf', 'ocr-pdf'}
OFFICE_EXTENSIONS = {
    'word-to-pdf': {'.doc', '.docx'},
    'excel-to-pdf': {'.xls', '.xlsx'},
    'powerpoint-to-pdf': {'.ppt', '.pptx'},
}
PROFILES = {'screen', 'ebook', 'printer', 'prepress'}
OCR_LANGUAGES = {'eng', 'deu', 'fra', 'spa', 'por', 'ita'}


class ConversionError(Exception):
    pass


def progress(stage):
    print(json.dumps({'stage': stage}), file=sys.stderr, flush=True)


def run_command(command, *, home, timeout=TIMEOUT_SECONDS):
    env = {'PATH': '/usr/local/bin:/usr/bin:/bin', 'HOME': str(home), 'LANG': 'C.UTF-8', 'OMP_NUM_THREADS': '1'}
    try:
        result = subprocess.run(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, timeout=timeout, check=False, env=env)
    except subprocess.TimeoutExpired as exc:
        raise ConversionError('Conversion exceeded the time limit.') from exc
    except FileNotFoundError as exc:
        raise ConversionError('Required conversion engine is not installed.') from exc
    if result.returncode != 0:
        raise ConversionError('Conversion engine could not process this document.')


def validate_input(operation, source):
    if not source.is_file() or source.is_symlink():
        raise ConversionError('Input must be a regular file.')
    size = source.stat().st_size
    if size == 0 or size > MAX_INPUT_BYTES:
        raise ConversionError('Input must be between 1 byte and 50 MiB.')
    with source.open('rb') as stream:
        signature = stream.read(8)
    if operation in PDF_OPERATIONS:
        if signature[:5] != b'%PDF-':
            raise ConversionError('Input is not a PDF document.')
        return '.pdf'
    extension = source.suffix.lower()
    if extension not in OFFICE_EXTENSIONS[operation]:
        raise ConversionError('Input extension does not match the requested operation.')
    if extension.endswith('x'):
        if signature[:4] != b'PK\x03\x04':
            raise ConversionError('Input is not a valid Office document.')
        try:
            with zipfile.ZipFile(source) as archive:
                entries = archive.infolist()
                if len(entries) > 10000 or sum(entry.file_size for entry in entries) > MAX_EXPANDED_BYTES:
                    raise ConversionError('Office document exceeds archive limits.')
                if '[Content_Types].xml' not in archive.namelist():
                    raise ConversionError('Input is not a valid Office document.')
        except zipfile.BadZipFile as exc:
            raise ConversionError('Input is not a valid Office document.') from exc
    elif signature != bytes.fromhex('d0cf11e0a1b11ae1'):
        raise ConversionError('Input is not a valid legacy Office document.')
    return extension


def convert_pdf_to_word(source, output):
    import fitz
    from pdf2docx import Converter

    document = fitz.open(str(source))
    try:
        if document.needs_pass:
            raise ConversionError('Password-protected PDFs are not supported.')
        if not 1 <= len(document) <= 300:
            raise ConversionError('PDF must contain between 1 and 300 pages.')
        for page in document:
            if not page.get_text('text').strip() and page.get_images():
                raise ConversionError('Scanned pages require OCR before PDF to Word conversion.')
    finally:
        document.close()
    converter = Converter(str(source))
    try:
        converter.convert(str(output), start=0, end=None, multi_processing=False)
    finally:
        converter.close()


def validate_output(operation, output):
    if not output.is_file() or not 0 < output.stat().st_size <= MAX_OUTPUT_BYTES:
        raise ConversionError('Conversion produced an empty or oversized file.')
    if operation == 'pdf-to-word':
        try:
            with zipfile.ZipFile(output) as archive:
                if 'word/document.xml' not in archive.namelist() or archive.testzip() is not None:
                    raise ConversionError('Conversion produced an invalid Word document.')
        except zipfile.BadZipFile as exc:
            raise ConversionError('Conversion produced an invalid Word document.') from exc
    else:
        with output.open('rb') as stream:
            if stream.read(5) != b'%PDF-':
                raise ConversionError('Conversion produced an invalid PDF document.')


def convert(operation, source, destination, profile='printer', language='eng'):
    if operation not in PDF_OPERATIONS and operation not in OFFICE_EXTENSIONS:
        raise ConversionError('Unsupported operation.')
    if profile not in PROFILES or language not in OCR_LANGUAGES:
        raise ConversionError('Unsupported compression profile or OCR language.')
    extension = validate_input(operation, source)
    if destination.exists() or destination.is_symlink():
        raise ConversionError('Output already exists.')
    if not destination.parent.is_dir():
        raise ConversionError('Output directory does not exist.')
    progress('analyzing')
    with tempfile.TemporaryDirectory(prefix='giantpdf-') as temporary:
        work = Path(temporary)
        staged = work / ('input' + extension)
        shutil.copyfile(source, staged)
        output = work / ('output.docx' if operation == 'pdf-to-word' else 'output.pdf')
        if operation == 'pdf-to-word':
            progress('reconstructing')
            run_command([sys.executable, str(Path(__file__).resolve()), '--internal-pdf-to-word', str(staged), str(output)], home=work)
        elif operation in OFFICE_EXTENSIONS:
            progress('rendering')
            run_command(['soffice', '-env:UserInstallation=' + (work / 'profile').as_uri(), '--headless', '--convert-to', 'pdf:writer_pdf_Export' if operation == 'word-to-pdf' else 'pdf', '--outdir', str(work), str(staged)], home=work)
            (work / 'input.pdf').rename(output)
        elif operation == 'compress-pdf':
            progress('optimizing')
            run_command(['gs', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pdfwrite', '-dCompatibilityLevel=1.7', '-dPDFSETTINGS=/' + profile, '-sOutputFile=' + str(output), str(staged)], home=work)
        elif operation == 'ocr-pdf':
            progress('recognizing')
            run_command(['ocrmypdf', '--skip-text', '--output-type', 'pdf', '-l', language, str(staged), str(output)], home=work)
        progress('finalizing')
        validate_output(operation, output)
        try:
            with destination.open('xb') as target, output.open('rb') as result:
                shutil.copyfileobj(result, target)
        except FileExistsError as exc:
            raise ConversionError('Output already exists.') from exc
    progress('ready')


def main():
    if len(sys.argv) == 4 and sys.argv[1] == '--internal-pdf-to-word':
        try:
            convert_pdf_to_word(Path(sys.argv[2]), Path(sys.argv[3]))
        except Exception as exc:
            print(str(exc), file=sys.stderr)
            return 1
        return 0
    parser = argparse.ArgumentParser(description='Run one conversion job in an isolated container. No network API or queue is included.')
    parser.add_argument('operation', choices=sorted(PDF_OPERATIONS | OFFICE_EXTENSIONS.keys()))
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--profile', choices=sorted(PROFILES), default='printer')
    parser.add_argument('--language', choices=sorted(OCR_LANGUAGES), default='eng')
    args = parser.parse_args()
    try:
        convert(args.operation, args.input, args.output, args.profile, args.language)
    except (ConversionError, OSError, ValueError) as exc:
        print(json.dumps({'error': str(exc)}), file=sys.stderr)
        return 1
    print(json.dumps({'ok': True, 'operation': args.operation}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
