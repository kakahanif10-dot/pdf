import io
import re
import sys
from pathlib import Path

try:
    import pymupdf as fitz
except ImportError:
    import fitz


def convert_pdf_to_word(input_pdf: str, output_docx: str) -> None:
    from pdf2docx import Converter

    cv = Converter(input_pdf)
    try:
        cv.convert(output_docx, start=0, end=None)
    finally:
        cv.close()


_CURRENCY_RE = re.compile(r"^([+-]?)\s*([$€£¥])\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)$")
_PERCENT_RE = re.compile(r"^([+-]?\d+(?:\.\d+)?)%$")
_NUMBER_RE = re.compile(r"^([+-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?|[+-]?\d+(?:\.\d+)?)$")


def _parse_excel_cell(raw: str):
    val = (raw or "").strip()
    if not val:
        return "", None
    m_curr = _CURRENCY_RE.match(val)
    if m_curr:
        sign, sym, num_str = m_curr.groups()
        num = float(num_str.replace(",", ""))
        if sign == "-":
            num = -num
        fmt = f"{sym}#,##0.00"
        return num, fmt
    m_pct = _PERCENT_RE.match(val)
    if m_pct:
        return float(m_pct.group(1)) / 100.0, "0.0%"
    m_num = _NUMBER_RE.match(val)
    if m_num:
        raw_num = m_num.group(1).replace(",", "")
        try:
            num = int(raw_num) if "." not in raw_num else float(raw_num)
            fmt = "#,##0" if "." not in raw_num else "#,##0.00"
            return num, fmt
        except ValueError:
            pass
    return val, None


def convert_pdf_to_excel(input_pdf: str, output_xlsx: str) -> None:
    import openpyxl
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    import pdfplumber

    wb = openpyxl.Workbook()
    default_ws = wb.active
    sheet_count = 0

    header_fill = PatternFill(start_color="1F2937", end_color="1F2937", fill_type="solid")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    body_font = Font(name="Calibri", size=10.5, color="1F2937")
    thin_border = Border(
        left=Side(style="thin", color="D1D5DB"),
        right=Side(style="thin", color="D1D5DB"),
        top=Side(style="thin", color="D1D5DB"),
        bottom=Side(style="thin", color="D1D5DB"),
    )

    def populate_sheet(ws, table_rows):
        max_cols = max((len(r) for r in table_rows), default=1)
        col_widths = [10] * max_cols
        for r_idx, row in enumerate(table_rows, start=1):
            is_header = r_idx == 1
            for c_idx in range(max_cols):
                raw_cell = row[c_idx] if c_idx < len(row) else ""
                clean_text = (raw_cell or "").replace("\n", " ").strip()
                if is_header:
                    val, num_fmt = clean_text, None
                else:
                    val, num_fmt = _parse_excel_cell(clean_text)

                cell = ws.cell(row=r_idx, column=c_idx + 1, value=val)
                cell.border = thin_border
                if is_header:
                    cell.fill = header_fill
                    cell.font = header_font
                    cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
                else:
                    cell.font = body_font
                    if r_idx % 2 == 1:
                        cell.fill = zebra_fill
                    if num_fmt:
                        cell.number_format = num_fmt
                        cell.alignment = Alignment(horizontal="right", vertical="center")
                    else:
                        cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

                col_widths[c_idx] = min(48, max(col_widths[c_idx], len(clean_text) + 4))

        ws.freeze_panes = "A2"
        for c_idx, width in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(c_idx)].width = width

    def _extract_borderless_tables_pymupdf(pdf_path: str, page_index: int):
        pymupdf_doc = fitz.open(pdf_path)
        try:
            mpage = pymupdf_doc[page_index]
            words = mpage.get_text("words")  # (x0, y0, x1, y1, word, block_no, line_no, word_no)
            if not words:
                return []
            # Sort top-to-bottom, left-to-right
            words.sort(key=lambda w: (round(w[1] / 4), w[0]))
            lines = []
            for w in words:
                wx0, wy0, wx1, wy1, txt = w[0], w[1], w[2], w[3], (w[4] or "").strip()
                if not txt:
                    continue
                placed = False
                for ln in reversed(lines):
                    if abs(ln["y"] - wy0) <= max(4.0, (wy1 - wy0) * 0.45):
                        ln["words"].append((wx0, wx1, wy1 - wy0, txt))
                        placed = True
                        break
                if not placed:
                    lines.append({"y": wy0, "words": [(wx0, wx1, wy1 - wy0, txt)]})

            # Group adjacent words separated by small spaces into cell segments
            row_segs = []
            for ln in lines:
                ln["words"].sort(key=lambda x: x[0])
                segs = []
                cur = None
                for wx0, wx1, wh, txt in ln["words"]:
                    gap_thresh = max(8.0, wh * 1.25)
                    if cur is None:
                        cur = {"left": wx0, "right": wx1, "text": txt}
                    elif (wx0 - cur["right"]) > gap_thresh or txt == "|":
                        if txt != "|":
                            segs.append(cur)
                            cur = {"left": wx0, "right": wx1, "text": txt}
                        else:
                            segs.append(cur)
                            cur = None
                    else:
                        cur["text"] += " " + txt
                        cur["right"] = max(cur["right"], wx1)
                if cur is not None:
                    segs.append(cur)
                if segs:
                    row_segs.append({"y": ln["y"], "segs": segs})

            # Find contiguous runs of multi-segment rows (>=2 segments)
            found_tables = []
            i = 0
            while i < len(row_segs):
                if len(row_segs[i]["segs"]) >= 2:
                    j = i + 1
                    while j < len(row_segs) and len(row_segs[j]["segs"]) >= 2 and (row_segs[j]["y"] - row_segs[j - 1]["y"]) <= 42:
                        j += 1
                    if j - i >= 2:
                        chunk = row_segs[i:j]
                        all_lefts = sorted(s["left"] for r in chunk for s in r["segs"])
                        anchors = []
                        for lx in all_lefts:
                            if not any(abs(a - lx) <= 18.0 for a in anchors):
                                anchors.append(lx)
                        anchors.sort()
                        if 2 <= len(anchors) <= 14:
                            tbl = []
                            for r in chunk:
                                row_cells = [""] * len(anchors)
                                for s in r["segs"]:
                                    best_c = min(range(len(anchors)), key=lambda c: abs(s["left"] - anchors[c]))
                                    row_cells[best_c] = (row_cells[best_c] + " " + s["text"]).strip()
                                tbl.append(row_cells)
                            found_tables.append(tbl)
                    i = j
                else:
                    i += 1
            return found_tables
        finally:
            pymupdf_doc.close()

    with pdfplumber.open(input_pdf) as pdf:
        for page_idx, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables(
                table_settings={
                    "vertical_strategy": "lines",
                    "horizontal_strategy": "lines",
                    "intersection_tolerance": 5,
                }
            )
            if not tables:
                tables = _extract_borderless_tables_pymupdf(input_pdf, page_idx - 1)
            for t_idx, table in enumerate(tables, start=1):
                cleaned = [r for r in table if any((c or "").strip() for c in r)]
                if not cleaned:
                    continue
                sheet_count += 1
                ws = default_ws if sheet_count == 1 else wb.create_sheet()
                ws.title = f"Page{page_idx}_T{t_idx}"[:31]
                populate_sheet(ws, cleaned)

        summary_rows = [["Page", "Content"]]
        for page_idx, page in enumerate(pdf.pages, start=1):
            text = page.extract_text() or ""
            for line in text.splitlines():
                if line.strip():
                    summary_rows.append([str(page_idx), line.strip()])

        if sheet_count == 0:
            default_ws.title = "All_Pages_Summary"
            populate_sheet(default_ws, summary_rows)
        else:
            summary_ws = wb.create_sheet("All_Pages_Summary")
            populate_sheet(summary_ws, summary_rows)

    wb.save(output_xlsx)


def _int_color_to_rgb(color_int: int):
    from pptx.dml.color import RGBColor

    r = (color_int >> 16) & 0xFF
    g = (color_int >> 8) & 0xFF
    b = color_int & 0xFF
    return RGBColor(r, g, b)


def _float_tuple_to_rgb(rgb_tuple):
    from pptx.dml.color import RGBColor

    if not rgb_tuple or len(rgb_tuple) < 3:
        return None
    r = max(0, min(255, int(round(rgb_tuple[0] * 255))))
    g = max(0, min(255, int(round(rgb_tuple[1] * 255))))
    b = max(0, min(255, int(round(rgb_tuple[2] * 255))))
    return RGBColor(r, g, b)


def convert_pdf_to_powerpoint(input_pdf: str, output_pptx: str) -> None:
    from pptx import Presentation
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.util import Pt

    doc = fitz.open(input_pdf)
    prs = Presentation()

    if len(doc) > 0:
        first_rect = doc[0].rect
        prs.slide_width = Pt(first_rect.width)
        prs.slide_height = Pt(first_rect.height)

    blank_layout = prs.slide_layouts[6]

    for page in doc:
        slide = prs.slides.add_slide(blank_layout)
        page_w = page.rect.width
        page_h = page.rect.height

        text_dict = page.get_text("dict")
        text_blocks = [
            b for b in text_dict.get("blocks", [])
            if b.get("type") == 0 and any(
                span.get("text", "").strip()
                for line in b.get("lines", [])
                for span in line.get("spans", [])
            )
        ]

        # Pure scanned/image-only page fallback: render sharp 200-DPI visual slide
        if not text_blocks and not page.get_images(full=True):
            pix = page.get_pixmap(dpi=200, alpha=False)
            slide.shapes.add_picture(
                io.BytesIO(pix.tobytes("png")),
                Pt(0),
                Pt(0),
                width=Pt(page_w),
                height=Pt(page_h),
            )
            continue

        # Layer 1: Vector background cards, accent bars, and divider boxes (no duplicate raster text)
        try:
            drawings = page.get_drawings()
            for d in drawings[:80]:
                rect = d.get("rect")
                if not rect:
                    continue
                rw = rect.width
                rh = rect.height
                if rw < 6 or rh < 2:
                    continue
                # Skip full-page white background boxes
                fill_rgb = _float_tuple_to_rgb(d.get("fill"))
                stroke_rgb = _float_tuple_to_rgb(d.get("color"))
                if rw >= page_w * 0.96 and rh >= page_h * 0.96 and fill_rgb == _float_tuple_to_rgb((1.0, 1.0, 1.0)):
                    continue
                if not fill_rgb and not stroke_rgb:
                    continue
                shape = slide.shapes.add_shape(
                    MSO_SHAPE.RECTANGLE,
                    Pt(max(0.0, rect.x0)),
                    Pt(max(0.0, rect.y0)),
                    Pt(min(page_w, rw)),
                    Pt(min(page_h, rh)),
                )
                if fill_rgb:
                    shape.fill.solid()
                    shape.fill.fore_color.rgb = fill_rgb
                else:
                    shape.fill.background()
                if stroke_rgb and d.get("width", 0) > 0:
                    shape.line.color.rgb = stroke_rgb
                    shape.line.width = Pt(max(0.5, min(4.0, float(d.get("width", 0.75)))))
                else:
                    shape.line.fill.background()
        except Exception:
            pass

        # Layer 2: Embedded raster images placed at exact PDF coordinates
        seen_img_boxes = set()
        for img_info in page.get_images(full=True):
            xref = img_info[0]
            try:
                base_img = doc.extract_image(xref)
                img_bytes = base_img.get("image")
                if not img_bytes:
                    continue
                rects = page.get_image_rects(xref)
                for r in rects:
                    if r.width < 10 or r.height < 10:
                        continue
                    key = (round(r.x0), round(r.y0), round(r.width), round(r.height))
                    if key in seen_img_boxes:
                        continue
                    seen_img_boxes.add(key)
                    slide.shapes.add_picture(
                        io.BytesIO(img_bytes),
                        Pt(max(0.0, r.x0)),
                        Pt(max(0.0, r.y0)),
                        width=Pt(min(page_w, r.width)),
                        height=Pt(min(page_h, r.height)),
                    )
            except Exception:
                continue

        # Layer 3: True editable text boxes preserving font size, bold/italic, and RGB colors
        for b in text_blocks:
            x0, y0, x1, y1 = b["bbox"]
            box_w = max(48.0, min(page_w - max(0.0, x0), (x1 - x0) + 14.0))
            box_h = max(18.0, (y1 - y0) + 8.0)
            tb = slide.shapes.add_textbox(
                Pt(max(0.0, x0)),
                Pt(max(0.0, y0)),
                Pt(box_w),
                Pt(box_h),
            )
            tf = tb.text_frame
            tf.word_wrap = True
            tf.margin_left = Pt(1)
            tf.margin_right = Pt(1)
            tf.margin_top = Pt(1)
            tf.margin_bottom = Pt(1)

            lines = b.get("lines", [])
            first_para = True
            for line in lines:
                spans = [s for s in line.get("spans", []) if s.get("text", "").strip()]
                if not spans:
                    continue
                p = tf.paragraphs[0] if first_para else tf.add_paragraph()
                first_para = False
                for span in spans:
                    run = p.add_run()
                    run.text = span.get("text", "")
                    font_size = max(7.0, min(60.0, float(span.get("size", 11.0))))
                    run.font.size = Pt(font_size)
                    flags = int(span.get("flags", 0))
                    font_name = (span.get("font") or "").lower()
                    run.font.bold = bool(flags & 16) or ("bold" in font_name) or ("black" in font_name)
                    run.font.italic = bool(flags & 2) or ("italic" in font_name) or ("oblique" in font_name)
                    if "color" in span and isinstance(span["color"], int):
                        run.font.color.rgb = _int_color_to_rgb(span["color"])

    prs.save(output_pptx)


def main() -> int:
    if len(sys.argv) != 4:
        print("Usage: converter.py <operation> <input_path> <output_path>", file=sys.stderr)
        return 2

    operation, input_path, output_path = sys.argv[1:4]
    if operation == "pdf-to-word":
        convert_pdf_to_word(input_path, output_path)
    elif operation == "pdf-to-excel":
        convert_pdf_to_excel(input_path, output_path)
    elif operation == "pdf-to-powerpoint":
        convert_pdf_to_powerpoint(input_path, output_path)
    else:
        print(f"Unsupported Python worker operation: {operation}", file=sys.stderr)
        return 3
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
