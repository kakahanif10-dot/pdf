import importlib.util
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import zipfile

import convert


class ConversionTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.addCleanup(self.directory.cleanup)

    def make_pdf(self):
        path = self.root / 'document.pdf'
        path.write_bytes(b'%PDF-1.7\nexample')
        return path

    def test_rejects_non_pdf_and_unknown_operation(self):
        source = self.root / 'wrong.pdf'
        source.write_bytes(b'not a pdf')
        with self.assertRaises(convert.ConversionError):
            convert.convert('pdf-to-word', source, self.root / 'out.docx')
        with self.assertRaises(convert.ConversionError):
            convert.convert('anything', source, self.root / 'out.docx')

    def test_rejects_symlink_and_existing_output(self):
        source = self.make_pdf()
        link = self.root / 'link.pdf'
        link.symlink_to(source)
        with self.assertRaises(convert.ConversionError):
            convert.convert('pdf-to-word', link, self.root / 'out.docx')
        output = self.root / 'out.docx'
        output.write_text('preserve')
        with self.assertRaises(convert.ConversionError):
            convert.convert('pdf-to-word', source, output)
        self.assertEqual(output.read_text(), 'preserve')

    def test_rejects_oversized_office_archive(self):
        source = self.root / 'test.docx'
        with zipfile.ZipFile(source, 'w', zipfile.ZIP_DEFLATED) as archive:
            archive.writestr('[Content_Types].xml', 'x')
            archive.writestr('large', b'x' * 1024)
        with patch.object(convert, 'MAX_EXPANDED_BYTES', 100):
            with self.assertRaises(convert.ConversionError):
                convert.validate_input('word-to-pdf', source)

    def test_word_output_is_checked_before_publishing(self):
        source = self.make_pdf()
        destination = self.root / 'out.docx'
        def fake_command(command, **kwargs):
            Path(command[-1]).write_bytes(b'not a docx')
        with patch.object(convert, 'run_command', side_effect=fake_command):
            with self.assertRaises(convert.ConversionError):
                convert.convert('pdf-to-word', source, destination)
        self.assertFalse(destination.exists())

    def test_uses_argument_list_and_fixed_compression_profile(self):
        source = self.make_pdf()
        destination = self.root / 'result.pdf'
        def fake_command(command, **kwargs):
            self.assertIn('-dPDFSETTINGS=/printer', command)
            output = next(value.split('=', 1)[1] for value in command if value.startswith('-sOutputFile='))
            Path(output).write_bytes(b'%PDF-1.7\noutput')
        with patch.object(convert, 'run_command', side_effect=fake_command):
            convert.convert('compress-pdf', source, destination)
        self.assertTrue(destination.read_bytes().startswith(b'%PDF-'))
        with self.assertRaises(convert.ConversionError):
            convert.convert('compress-pdf', source, self.root / 'x.pdf', profile='printer;touch /tmp/oops')


@unittest.skipUnless(importlib.util.find_spec('fitz') and importlib.util.find_spec('pdf2docx'), 'Native conversion dependencies unavailable')
class NativeConversionTests(unittest.TestCase):
    def test_pdf_to_word_with_real_engine(self):
        import fitz
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source, output = root / 'input.pdf', root / 'output.docx'
            pdf = fitz.open()
            page = pdf.new_page()
            page.insert_text((72, 72), 'GiantPDF native conversion test', fontsize=16)
            page.insert_text((72, 105), 'Second paragraph for verification', fontsize=11)
            pdf.save(source)
            pdf.close()
            result = subprocess.run([sys.executable, str(Path(convert.__file__)), 'pdf-to-word', str(source), str(output)], capture_output=True, text=True, timeout=60)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn('"stage": "ready"', result.stderr)
            with zipfile.ZipFile(output) as archive:
                content = archive.read('word/document.xml').decode()
                self.assertIn('GiantPDF native conversion test', content)
                self.assertIn('Second paragraph for verification', content)


if __name__ == '__main__':
    unittest.main()
