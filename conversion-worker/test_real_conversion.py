import zipfile

import pytest
from openpyxl import load_workbook
from reportlab.pdfgen import canvas

from conversion import convert


def make_table_pdf(path):
    doc = canvas.Canvas(str(path), pagesize=(300, 300))
    doc.setFont('Helvetica', 12)
    for x in (30, 140, 260):
        doc.line(x, 160, x, 250)
    for y in (160, 190, 220, 250):
        doc.line(30, y, 260, y)
    doc.drawString(40, 230, 'Item')
    doc.drawString(150, 230, 'Amount')
    doc.drawString(40, 200, 'Supplies')
    doc.drawString(150, 200, '42')
    doc.drawString(40, 170, '=1+1')
    doc.drawString(150, 170, '11')
    doc.save()


def test_pdf_to_excel_detects_table_and_does_not_execute_formulas(tmp_path):
    make_table_pdf(tmp_path / 'input.pdf')
    result = convert('pdf-to-excel', tmp_path)
    workbook = load_workbook(result, data_only=False)
    rows = list(workbook.active.values)
    assert ('Item', 'Amount') in rows
    assert ('Supplies', '42') in rows
    formula_cell = next(cell for row in workbook.active for cell in row if cell.value == '=1+1')
    assert formula_cell.data_type == 's'
    assert workbook.active.column_dimensions['A'].width == pytest.approx(110 / 7)
    assert workbook.active.column_dimensions['B'].width == pytest.approx(120 / 7)
    assert workbook.active.row_dimensions[1].height == 30
    assert workbook.active['A1'].alignment.vertical == 'top'


def test_pdf_to_word_creates_editable_document(tmp_path):
    make_table_pdf(tmp_path / 'input.pdf')
    result = convert('pdf-to-word', tmp_path)
    with zipfile.ZipFile(result) as docx:
        xml = docx.read('word/document.xml')
        assert b'Supplies' in xml
        assert b'<w:tbl' in xml
