import io
import math
import re
import sys
from pathlib import Path

try:
    import pymupdf as fitz
except ImportError:
    import fitz

import cv2
import numpy as np


_CURRENCY_RE = re.compile(r"^([+-]?)\s*([$€£¥])\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)$")
_PERCENT_RE = re.compile(r"^([+-]?\d+(?:\.\d+)?)%$")
_NUMBER_RE = re.compile(r"^([+-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?|[+-]?\d+(?:\.\d+)?)$")
_BULLET_RE = re.compile(r"^([•\-\*◦▪‣∙–])\s+(.+)$")
_NUM_LIST_RE = re.compile(r"^(\d{1,2}[.)]|[a-zA-Z][.)])\s+(.+)$")


def _lum(rgb):
    r, g, b = rgb
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def _rgb_to_hex(rgb):
    return f"{int(rgb[0]):02X}{int(rgb[1]):02X}{int(rgb[2]):02X}"


def _int_to_rgb_tuple(color_int: int):
    return ((color_int >> 16) & 0xFF, (color_int >> 8) & 0xFF, color_int & 0xFF)


def _map_font_family(raw_font: str) -> str:
    low = (raw_font or "").lower()
    if "times" in low or "serif" in low or "georgia" in low or "garamond" in low or "caladea" in low:
        return "Times New Roman"
    if "courier" in low or "mono" in low or "consola" in low or "menlo" in low:
        return "Courier New"
    if "arial" in low or "helvetica" in low or "liberation sans" in low or "sans" in low:
        return "Arial"
    if "calibri" in low or "carlito" in low:
        return "Calibri"
    return "Times New Roman" if "roman" in low else "Calibri"


def _extract_clean_spans(page, page_w: float, page_h: float):
    """
    Extracts text spans clipped to the visible page, deduplicating overlapping
    faux-bold / shadow glyph draws while preserving bold/italic/size/color.
    """
    text_dict = page.get_text("dict")
    raw_spans = []
    for block in text_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            for s in line.get("spans", []):
                txt = s.get("text", "")
                if not txt or not txt.strip():
                    continue
                x0, y0, x1, y1 = s.get("bbox", (0, 0, 0, 0))
                if x1 < 0 or y1 < 0 or x0 > page_w + 2 or y0 > page_h + 2:
                    continue
                x0 = max(0.0, float(x0))
                y0 = max(0.0, float(y0))
                x1 = min(page_w, float(x1))
                y1 = min(page_h, float(y1))
                if x1 <= x0 or y1 <= y0:
                    continue
                flags = int(s.get("flags", 0))
                font_name = s.get("font", "") or ""
                low_fn = font_name.lower()
                is_bold = bool(flags & 16) or ("bold" in low_fn) or ("black" in low_fn) or ("demi" in low_fn)
                is_italic = bool(flags & 2) or ("italic" in low_fn) or ("oblique" in low_fn)
                color_rgb = _int_to_rgb_tuple(int(s.get("color", 0)))
                raw_spans.append({
                    "x0": x0,
                    "y0": y0,
                    "x1": x1,
                    "y1": y1,
                    "cx": (x0 + x1) * 0.5,
                    "cy": (y0 + y1) * 0.5,
                    "text": txt,
                    "size": max(6.0, float(s.get("size", 11.0))),
                    "font": _map_font_family(font_name),
                    "is_bold": is_bold,
                    "is_italic": is_italic,
                    "color": color_rgb,
                })

    # Deduplicate faux-bold / shadow overlapping duplicate draws
    raw_spans.sort(key=lambda r: (round(r["y0"], 1), round(r["x0"], 1)))
    deduped = []
    for sp in raw_spans:
        key_txt = sp["text"].strip()
        is_dup = False
        for prev in reversed(deduped[-18:]):
            if abs(prev["y0"] - sp["y0"]) > 3.0:
                continue
            if abs(prev["x0"] - sp["x0"]) <= 2.6 and prev["text"].strip() == key_txt and abs(prev["size"] - sp["size"]) <= 1.8:
                prev["is_bold"] = True
                is_dup = True
                break
        if not is_dup:
            deduped.append(sp)
    return deduped


def _extract_page_links(page):
    links = []
    try:
        for lnk in page.get_links():
            uri = lnk.get("uri")
            rect = lnk.get("from")
            if uri and rect:
                links.append((fitz.Rect(rect), uri))
    except Exception:
        pass
    return links


def _match_link_uri(span, links):
    if not links:
        return None
    pt = fitz.Point(span["cx"], span["cy"])
    for rect, uri in links:
        if rect.contains(pt):
            return uri
    return None


def _get_visible_images(doc, page, arr_rgb, dpi: int = 150):
    """
    Extracts embedded raster images and verifies each candidate placement against
    the rendered page bitmap so clipped Form XObject ghost images are excluded 100%.
    """
    scale = dpi / 72.0
    page_w = float(page.rect.width)
    page_h = float(page.rect.height)
    img_h_px, img_w_px = arr_rgb.shape[:2]

    visible = []
    seen = set()
    for img_info in page.get_images(full=True):
        xref = img_info[0]
        try:
            base = doc.extract_image(xref)
            img_bytes = base.get("image")
            ext = (base.get("ext") or "png").lower()
            if not img_bytes:
                continue
            decoded = cv2.imdecode(np.frombuffer(img_bytes, dtype=np.uint8), cv2.IMREAD_COLOR)
            if decoded is None:
                continue
            decoded_rgb = cv2.cvtColor(decoded, cv2.COLOR_BGR2RGB)
            rects = page.get_image_rects(xref)
            for r in rects:
                x0 = max(0.0, float(r.x0))
                y0 = max(0.0, float(r.y0))
                x1 = min(page_w, float(r.x1))
                y1 = min(page_h, float(r.y1))
                w_pt = x1 - x0
                h_pt = y1 - y0
                if w_pt < 10.0 or h_pt < 10.0:
                    continue

                px0 = max(0, int(round(x0 * scale)))
                py0 = max(0, int(round(y0 * scale)))
                px1 = min(img_w_px, int(round(x1 * scale)))
                py1 = min(img_h_px, int(round(y1 * scale)))
                if px1 - px0 < 8 or py1 - py0 < 8:
                    continue

                rendered_crop = arr_rgb[py0:py1, px0:px1]
                if float(rendered_crop.std()) < 4.0:
                    continue

                # Check pixel correlation with extracted XObject image to reject clipped ghosts
                ref_resized = cv2.resize(decoded_rgb, (px1 - px0, py1 - py0), interpolation=cv2.INTER_AREA)
                mae = float(np.mean(np.abs(rendered_crop.astype(np.float32) - ref_resized.astype(np.float32))))
                corr = 0.0
                if rendered_crop.std() > 2.0 and ref_resized.std() > 2.0:
                    rc = rendered_crop.astype(np.float32).ravel()
                    rr = ref_resized.astype(np.float32).ravel()
                    rc -= rc.mean()
                    rr -= rr.mean()
                    denom = float(np.linalg.norm(rc) * np.linalg.norm(rr))
                    if denom > 1e-6:
                        corr = float(np.dot(rc, rr) / denom)
                if corr < 0.45 and mae > 45.0:
                    continue

                key = (round(x0, 1), round(y0, 1), round(w_pt, 1), round(h_pt, 1))
                if key in seen:
                    continue
                seen.add(key)
                visible.append({
                    "x0": x0,
                    "y0": y0,
                    "x1": x1,
                    "y1": y1,
                    "cx": (x0 + x1) * 0.5,
                    "cy": (y0 + y1) * 0.5,
                    "w_pt": w_pt,
                    "h_pt": h_pt,
                    "bytes": img_bytes,
                    "ext": ext,
                })
        except Exception:
            continue
    return visible


def _cluster_1d_indices(idxs, tol: int = 6):
    if len(idxs) == 0:
        return []
    groups = [[int(idxs[0])]]
    for v in idxs[1:]:
        iv = int(v)
        if iv - groups[-1][-1] <= tol:
            groups[-1].append(iv)
        else:
            groups.append([iv])
    return [(g[0] + g[-1]) * 0.5 for g in groups]


def _detect_bordered_tables(page, arr_rgb, visible_images, spans, dpi: int = 150):
    """
    Uses contrast-edge OpenCV morphological line detection on the rendered page
    (masked against embedded images) to reconstruct exact bordered tables, column
    widths, cell background shading, and horizontal/vertical grid merges.
    """
    scale = dpi / 72.0
    h_px, w_px = arr_rgb.shape[:2]
    gray = cv2.cvtColor(arr_rgb, cv2.COLOR_RGB2GRAY).astype(np.int16)

    diff_h1 = np.zeros((h_px, w_px), dtype=np.uint8)
    diff_h1[1:, :] = (np.abs(gray[1:, :] - gray[:-1, :]) >= 9).astype(np.uint8) * 255
    diff_h2 = np.zeros((h_px, w_px), dtype=np.uint8)
    diff_h2[2:, :] = (np.abs(gray[2:, :] - gray[:-2, :]) >= 10).astype(np.uint8) * 255

    diff_v1 = np.zeros((h_px, w_px), dtype=np.uint8)
    diff_v1[:, 1:] = (np.abs(gray[:, 1:] - gray[:, :-1]) >= 9).astype(np.uint8) * 255
    diff_v2 = np.zeros((h_px, w_px), dtype=np.uint8)
    diff_v2[:, 2:] = (np.abs(gray[:, 2:] - gray[:, :-2]) >= 10).astype(np.uint8) * 255

    h_raw = cv2.bitwise_or(diff_h1, diff_h2)
    v_raw = cv2.bitwise_or(diff_v1, diff_v2)

    # Mask out interior of visible embedded images so screenshots/photos never create fake lines
    for img in visible_images:
        ix0 = max(0, int(round(img["x0"] * scale)) + 3)
        iy0 = max(0, int(round(img["y0"] * scale)) + 3)
        ix1 = min(w_px, int(round(img["x1"] * scale)) - 3)
        iy1 = min(h_px, int(round(img["y1"] * scale)) - 3)
        if ix1 > ix0 and iy1 > iy0:
            h_raw[iy0:iy1, ix0:ix1] = 0
            v_raw[iy0:iy1, ix0:ix1] = 0

    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (max(42, int(w_px * 0.12)), 1))
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(32, int(h_px * 0.042))))
    h_lines = cv2.morphologyEx(h_raw, cv2.MORPH_OPEN, h_kernel)
    v_lines = cv2.morphologyEx(v_raw, cv2.MORPH_OPEN, v_kernel)

    h_d = cv2.dilate(h_lines, np.ones((3, 3), np.uint8))
    v_d = cv2.dilate(v_lines, np.ones((3, 3), np.uint8))
    grid = cv2.bitwise_or(h_d, v_d)
    num_labels, _, stats, _ = cv2.connectedComponentsWithStats(grid)

    # Prebuild mask of text span boxes so cell background color sampling ignores glyph pixels
    text_mask = np.zeros((h_px, w_px), dtype=np.uint8)
    for sp in spans:
        sx0 = max(0, int(math.floor(sp["x0"] * scale)) - 1)
        sy0 = max(0, int(math.floor(sp["y0"] * scale)) - 1)
        sx1 = min(w_px, int(math.ceil(sp["x1"] * scale)) + 1)
        sy1 = min(h_px, int(math.ceil(sp["y1"] * scale)) + 1)
        if sx1 > sx0 and sy1 > sy0:
            text_mask[sy0:sy1, sx0:sx1] = 1
    for img in visible_images:
        ix0 = max(0, int(math.floor(img["x0"] * scale)) - 1)
        iy0 = max(0, int(math.floor(img["y0"] * scale)) - 1)
        ix1 = min(w_px, int(math.ceil(img["x1"] * scale)) + 1)
        iy1 = min(h_px, int(math.ceil(img["y1"] * scale)) + 1)
        if ix1 > ix0 and iy1 > iy0:
            text_mask[iy0:iy1, ix0:ix1] = 1

    tables = []
    for lbl in range(1, num_labels):
        x, y, w, h, _ = stats[lbl]
        if w < w_px * 0.25 or h < 28:
            continue
        sub_h = h_lines[y:y + h, x:x + w]
        sub_v = v_lines[y:y + h, x:x + w]
        h_proj = np.where((sub_h > 0).mean(axis=1) > 0.30)[0]
        v_proj = np.where((sub_v > 0).mean(axis=0) > 0.28)[0]

        ys = sorted((y + v) / scale for v in _cluster_1d_indices(h_proj, tol=6))
        xs = sorted((x + v) / scale for v in _cluster_1d_indices(v_proj, tol=6))

        if len(xs) < 3 or len(ys) < 3:
            continue

        # Sample clean border color along top/left table frame
        border_rgb = (191, 200, 210)
        try:
            bx_px = min(w_px - 1, max(0, int(round(xs[0] * scale))))
            by_px = min(h_px - 1, max(0, int(round(ys[1] * scale if len(ys) > 1 else ys[0] * scale))))
            col_sample = arr_rgb[by_px, max(0, bx_px - 1):min(w_px, bx_px + 2)]
            if len(col_sample) > 0:
                darkest = col_sample[np.argmin(col_sample.sum(axis=1))]
                if 40 <= int(darkest.mean()) <= 230:
                    border_rgb = (int(darkest[0]), int(darkest[1]), int(darkest[2]))
        except Exception:
            pass

        # Sample background fill color per cell (r, c)
        n_rows = len(ys) - 1
        n_cols = len(xs) - 1
        cell_bgs = [[(255, 255, 255) for _ in range(n_cols)] for _ in range(n_rows)]
        for r in range(n_rows):
            py0 = min(h_px - 1, max(0, int(round(ys[r] * scale)) + 4))
            py1 = min(h_px, max(py0 + 1, int(round(ys[r + 1] * scale)) - 4))
            for c in range(n_cols):
                px0 = min(w_px - 1, max(0, int(round(xs[c] * scale)) + 4))
                px1 = min(w_px, max(px0 + 1, int(round(xs[c + 1] * scale)) - 4))
                patch = arr_rgb[py0:py1, px0:px1]
                mask_patch = text_mask[py0:py1, px0:px1]
                bg_pixels = patch[mask_patch == 0]
                if len(bg_pixels) < 12:
                    bg_pixels = patch.reshape(-1, 3)
                if len(bg_pixels) > 0:
                    med = np.median(bg_pixels, axis=0)
                    cell_bgs[r][c] = (int(round(med[0])), int(round(med[1])), int(round(med[2])))

        tables.append({
            "x0": xs[0],
            "y0": ys[0],
            "x1": xs[-1],
            "y1": ys[-1],
            "xs": xs,
            "ys": ys,
            "cell_bgs": cell_bgs,
            "border_hex": _rgb_to_hex(border_rgb),
        })

    tables.sort(key=lambda t: t["y0"])
    return tables


def _group_spans_to_lines(spans):
    if not spans:
        return []
    ordered = sorted(spans, key=lambda s: (s["y0"], s["x0"]))
    lines = []
    for sp in ordered:
        placed = False
        for ln in reversed(lines[-4:]):
            tol = max(3.2, min(ln["size"], sp["size"]) * 0.45)
            if abs(ln["cy"] - sp["cy"]) <= tol:
                ln["spans"].append(sp)
                ln["y0"] = min(ln["y0"], sp["y0"])
                ln["y1"] = max(ln["y1"], sp["y1"])
                ln["x0"] = min(ln["x0"], sp["x0"])
                ln["x1"] = max(ln["x1"], sp["x1"])
                ln["size"] = max(ln["size"], sp["size"])
                placed = True
                break
        if not placed:
            lines.append({
                "y0": sp["y0"],
                "y1": sp["y1"],
                "cy": sp["cy"],
                "x0": sp["x0"],
                "x1": sp["x1"],
                "size": sp["size"],
                "spans": [sp],
            })

    for ln in lines:
        ln["spans"].sort(key=lambda s: s["x0"])
        parts = []
        prev_r = None
        for sp in ln["spans"]:
            t = sp["text"]
            if prev_r is not None and (sp["x0"] - prev_r) > max(1.0, sp["size"] * 0.14):
                if parts and not parts[-1].endswith(" ") and not t.startswith(" "):
                    parts.append(" ")
            parts.append(t)
            prev_r = max(prev_r or 0.0, sp["x1"])
        ln["text"] = "".join(parts).strip()
    return [ln for ln in lines if ln["text"]]


def _mark_vector_bullets(lines, arr_rgb, margin_l: float, dpi: int = 150):
    """
    HTML/Chromium PDFs render <ul><li> dots as tiny vector circles (~3-9pt) rather than
    bullet Unicode characters. Check the strip immediately left of indented non-table lines
    on the clip-safe rendered bitmap to detect genuine bullet markers.
    """
    if not lines or arr_rgb is None:
        return
    scale = dpi / 72.0
    h_px, w_px = arr_rgb.shape[:2]
    gray = cv2.cvtColor(arr_rgb, cv2.COLOR_RGB2GRAY)

    for ln in lines:
        if _BULLET_RE.match(ln["text"]) or _NUM_LIST_RE.match(ln["text"]):
            continue
        if ln["x0"] < margin_l + 10.0:
            continue
        rx0 = max(0, int(round((ln["x0"] - 24.0) * scale)))
        rx1 = max(0, int(round((ln["x0"] - 3.0) * scale)))
        ry0 = max(0, int(round(ln["y0"] * scale)))
        ry1 = min(h_px, int(round(ln["y1"] * scale)))
        if rx1 - rx0 < 4 or ry1 - ry0 < 4:
            continue
        strip = gray[ry0:ry1, rx0:rx1]
        dark = (strip < 130).astype(np.uint8) * 255
        n_lbl, _, stats, _ = cv2.connectedComponentsWithStats(dark)
        for lbl in range(1, n_lbl):
            _, _, bw, bh, area = stats[lbl]
            bw_pt = bw / scale
            bh_pt = bh / scale
            if 2.2 <= bw_pt <= 8.5 and 2.2 <= bh_pt <= 8.5 and area >= 6:
                ln["has_vector_bullet"] = True
                break


def _lines_to_paragraph_groups(lines, right_margin_x: float = None):
    """
    Groups sorted visual lines into clean reflowable paragraphs / bullets,
    preserving soft wraps within paragraphs while splitting on vertical gaps,
    bullet markers (text or vector dots), or short completed sentences.
    """
    if not lines:
        return []

    groups = []
    cur = None

    for ln in lines:
        txt = ln["text"]
        m_bul = _BULLET_RE.match(txt)
        m_num = _NUM_LIST_RE.match(txt) if not m_bul else None
        is_vec_bul = bool(ln.get("has_vector_bullet"))
        is_bullet = bool(m_bul) or is_vec_bul

        if cur is None:
            cur = {
                "lines": [ln],
                "is_bullet": is_bullet,
                "bullet_char": (m_bul.group(1) if m_bul else "•") if is_bullet else None,
                "left": ln["x0"],
                "right": ln["x1"],
                "y0": ln["y0"],
                "y1": ln["y1"],
                "size": ln["size"],
            }
            continue

        prev = cur["lines"][-1]
        v_gap = ln["y0"] - prev["y0"]
        line_h = max(prev["y1"] - prev["y0"], prev["size"] * 1.15)
        same_size = abs(ln["size"] - prev["size"]) <= 1.8

        # Bullet continuation lines wrap cleanly with the bullet item when not a new bullet/heading
        prev_ended_short = (
            bool(re.search(r'[.!?:"\')\]»]$', prev["text"]))
            and (right_margin_x is not None and prev["x1"] < right_margin_x * 0.80)
        )
        starts_new_block = is_bullet or bool(m_num and re.match(r"^\d{1,2}\.\s+[A-Z]", txt))
        margin_close = (
            abs(ln["x0"] - cur["left"]) <= 22.0
            or (cur["is_bullet"] and ln["x0"] >= cur["left"] - 6.0 and not starts_new_block)
        )

        if (
            not starts_new_block
            and same_size
            and margin_close
            and not prev_ended_short
            and v_gap <= max(18.0, line_h * 1.68)
        ):
            cur["lines"].append(ln)
            cur["right"] = max(cur["right"], ln["x1"])
            cur["y1"] = max(cur["y1"], ln["y1"])
        else:
            groups.append(cur)
            cur = {
                "lines": [ln],
                "is_bullet": is_bullet,
                "bullet_char": (m_bul.group(1) if m_bul else "•") if is_bullet else None,
                "left": ln["x0"],
                "right": ln["x1"],
                "y0": ln["y0"],
                "y1": ln["y1"],
                "size": ln["size"],
            }

    if cur is not None:
        groups.append(cur)
    return groups


def _add_hyperlink(paragraph, url: str, text: str, font_name: str, font_size: float, rgb_tuple, bold: bool, italic: bool):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    part = paragraph.part
    r_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), r_id)

    new_run = OxmlElement("w:r")
    rPr = OxmlElement("w:rPr")
    rFonts = OxmlElement("w:rFonts")
    rFonts.set(qn("w:ascii"), font_name)
    rFonts.set(qn("w:hAnsi"), font_name)
    rPr.append(rFonts)
    if bold:
        rPr.append(OxmlElement("w:b"))
    if italic:
        rPr.append(OxmlElement("w:i"))
    sz = OxmlElement("w:sz")
    sz.set(qn("w:val"), str(max(12, int(round(font_size * 2)))))
    rPr.append(sz)
    col = OxmlElement("w:color")
    col.set(qn("w:val"), _rgb_to_hex(rgb_tuple))
    rPr.append(col)
    new_run.append(rPr)

    t_el = OxmlElement("w:t")
    t_el.set(qn("xml:space"), "preserve")
    t_el.text = text
    new_run.append(t_el)
    hyperlink.append(new_run)
    paragraph._p.append(hyperlink)


def _append_group_runs(paragraph, group, bg_lum: float = 255.0, links=None, strip_bullet_prefix: bool = False):
    from docx.shared import Pt, RGBColor

    first_token_stripped = False
    for li, ln in enumerate(group["lines"]):
        prev_r = None
        for si, sp in enumerate(ln["spans"]):
            txt = sp["text"]
            if strip_bullet_prefix and not first_token_stripped:
                stripped = re.sub(r"^[•\-\*◦▪‣∙–]\s*", "", txt, count=1)
                first_token_stripped = True
                if not stripped:
                    prev_r = sp["x1"]
                    continue
                txt = stripped

            prefix = ""
            if si == 0 and li > 0:
                prev_line_txt = group["lines"][li - 1]["text"]
                if prev_line_txt and not prev_line_txt.endswith("-") and not txt.startswith(" "):
                    prefix = " "
            elif si > 0 and prev_r is not None and (sp["x0"] - prev_r) > max(1.0, sp["size"] * 0.14):
                if not txt.startswith(" "):
                    prefix = " "

            out_txt = prefix + txt
            prev_r = max(prev_r or 0.0, sp["x1"])
            if not out_txt:
                continue

            fg_rgb = sp["color"]
            # High-contrast safeguard: dark text on dark navy cell background -> crisp white bold
            bold_flag = sp["is_bold"]
            if bg_lum < 95.0 and _lum(fg_rgb) < 95.0:
                fg_rgb = (255, 255, 255)
                bold_flag = True

            uri = _match_link_uri(sp, links) if links else None
            if uri:
                _add_hyperlink(paragraph, uri, out_txt, sp["font"], sp["size"], fg_rgb, bold_flag, sp["is_italic"])
            else:
                run = paragraph.add_run(out_txt)
                run.font.name = sp["font"]
                run.font.size = Pt(sp["size"])
                run.bold = bold_flag
                run.italic = sp["is_italic"]
                run.font.color.rgb = RGBColor(fg_rgb[0], fg_rgb[1], fg_rgb[2])


def _set_cell_shading(cell, hex_color: str):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{hex_color}"/>')
    cell._tc.get_or_add_tcPr().append(shd)


def _set_para_shading(paragraph, hex_color: str):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    shd = parse_xml(f'<w:shd {nsdecls("w")} w:val="clear" w:color="auto" w:fill="{hex_color}"/>')
    paragraph._p.get_or_add_pPr().append(shd)


def _sample_region_bg(arr_rgb, spans, x0: float, y0: float, x1: float, y1: float, dpi: int = 150):
    scale = dpi / 72.0
    h_px, w_px = arr_rgb.shape[:2]
    px0 = max(0, int(round(x0 * scale)))
    py0 = max(0, int(round(y0 * scale)))
    px1 = min(w_px, int(round(x1 * scale)))
    py1 = min(h_px, int(round(y1 * scale)))
    if px1 - px0 < 8 or py1 - py0 < 6:
        return (255, 255, 255)
    mask = np.zeros((py1 - py0, px1 - px0), dtype=np.uint8)
    for sp in spans:
        sx0 = max(0, int(math.floor(sp["x0"] * scale)) - px0 - 1)
        sy0 = max(0, int(math.floor(sp["y0"] * scale)) - py0 - 1)
        sx1 = min(px1 - px0, int(math.ceil(sp["x1"] * scale)) - px0 + 1)
        sy1 = min(py1 - py0, int(math.ceil(sp["y1"] * scale)) - py0 + 1)
        if sx1 > sx0 and sy1 > sy0:
            mask[sy0:sy1, sx0:sx1] = 1
    patch = arr_rgb[py0:py1, px0:px1]
    bg_pixels = patch[mask == 0]
    if len(bg_pixels) < 16:
        return (255, 255, 255)
    med = np.median(bg_pixels, axis=0)
    return (int(round(med[0])), int(round(med[1])), int(round(med[2])))


def _split_line_to_segments(ln):
    txt = ln["text"]
    if "|" in txt:
        parts = [p.strip() for p in txt.split("|") if p.strip()]
        if len(parts) >= 2:
            w = max(40.0, ln["x1"] - ln["x0"]) / len(parts)
            return [
                {"left": ln["x0"] + i * w, "right": ln["x0"] + (i + 1) * w, "text": p, "spans": ln["spans"]}
                for i, p in enumerate(parts)
            ]
    segs = []
    cur = None
    for sp in ln["spans"]:
        s_txt = sp["text"].strip()
        if not s_txt:
            continue
        gap_thresh = max(11.0, sp["size"] * 1.75)
        if cur is None:
            cur = {"left": sp["x0"], "right": sp["x1"], "text": s_txt, "spans": [sp]}
        elif (sp["x0"] - cur["right"]) > gap_thresh:
            segs.append(cur)
            cur = {"left": sp["x0"], "right": sp["x1"], "text": s_txt, "spans": [sp]}
        else:
            need_sp = (sp["x0"] - cur["right"]) > max(1.0, sp["size"] * 0.14)
            cur["text"] += (" " if need_sp else "") + s_txt
            cur["right"] = max(cur["right"], sp["x1"])
            cur["spans"].append(sp)
    if cur is not None:
        segs.append(cur)
    return segs


def _extract_borderless_tables_and_remaining_lines(flow_lines):
    """
    Separates crisp space/pipe-aligned multi-column tables from flow_lines while
    leaving normal two-column key/value lines or prose paragraphs untouched.
    """
    if len(flow_lines) < 2:
        return [], flow_lines

    borderless_tables = []
    used_indices = set()
    n = len(flow_lines)
    i = 0

    while i < n:
        ln = flow_lines[i]
        if _BULLET_RE.match(ln["text"]) or ln.get("has_vector_bullet"):
            i += 1
            continue
        segs_i = _split_line_to_segments(ln)
        if len(segs_i) < 2:
            i += 1
            continue

        j = i + 1
        chunk = [(i, ln, segs_i)]
        while j < n:
            nxt = flow_lines[j]
            if _BULLET_RE.match(nxt["text"]) or nxt.get("has_vector_bullet"):
                break
            if nxt["y0"] - chunk[-1][1]["y0"] > 42.0:
                break
            segs_j = _split_line_to_segments(nxt)
            if len(segs_j) < 2:
                break
            chunk.append((j, nxt, segs_j))
            j += 1

        if len(chunk) >= 2:
            pipe_rows = sum(1 for _, l_obj, _ in chunk if "|" in l_obj["text"])
            all_lefts = sorted(s["left"] for _, _, segs in chunk for s in segs)
            anchors = []
            for lx in all_lefts:
                if not any(abs(a - lx) <= 16.0 for a in anchors):
                    anchors.append(lx)
            anchors.sort()

            # Require either pipe delimiters on >= 2 rows OR >= 3 clear aligned columns
            if 2 <= len(anchors) <= 12 and (pipe_rows >= 2 or len(anchors) >= 3):
                rows_data = []
                for idx_line, l_obj, segs in chunk:
                    used_indices.add(idx_line)
                    row_cells = [""] * len(anchors)
                    for s in segs:
                        best_c = min(range(len(anchors)), key=lambda c: abs(s["left"] - anchors[c]))
                        row_cells[best_c] = (row_cells[best_c] + " " + s["text"]).strip()
                    rows_data.append(row_cells)

                t_left = min(l_obj["x0"] for _, l_obj, _ in chunk)
                t_right = max(l_obj["x1"] for _, l_obj, _ in chunk)
                t_top = chunk[0][1]["y0"]
                t_bot = chunk[-1][1]["y1"]
                xs = list(anchors) + [max(anchors[-1] + 40.0, t_right + 4.0)]
                borderless_tables.append({
                    "x0": t_left,
                    "y0": t_top,
                    "x1": t_right,
                    "y1": t_bot,
                    "xs": xs,
                    "rows": rows_data,
                })
                i = j
                continue
        i += 1

    remaining = [ln for idx_ln, ln in enumerate(flow_lines) if idx_ln not in used_indices]
    return borderless_tables, remaining


def _extract_vector_chart_images(page, bordered_tables, flow_lines, existing_images, page_w: float, page_h: float):
    """
    Captures pure vector diagrams/charts (such as multi-bar charts or callout panels
    with >= 2 colored non-table shapes) as high-DPI cropped PNGs so vector charts
    are never silently dropped during Word reconstruction.
    """
    try:
        drawings = page.get_drawings()
    except Exception:
        return []
    if not drawings:
        return []

    candidate_rects = []
    for d in drawings:
        rect = d.get("rect")
        if not rect:
            continue
        x0 = max(0.0, float(rect.x0))
        y0 = max(0.0, float(rect.y0))
        x1 = min(page_w, float(rect.x1))
        y1 = min(page_h, float(rect.y1))
        rw = x1 - x0
        rh = y1 - y0
        if rw < 8.0 or rh < 8.0:
            continue
        # Ignore full-page backdrop rectangles or tiny thin rules/bullets
        if rw >= page_w * 0.90 and rh >= page_h * 0.85:
            continue
        if rw <= 10.0 and rh <= 10.0:
            continue
        fill = d.get("fill")
        stroke = d.get("color")
        is_white_fill = bool(fill and len(fill) >= 3 and min(fill[:3]) >= 0.97)
        if not fill and not stroke:
            continue
        if is_white_fill and not stroke:
            continue

        cx, cy = (x0 + x1) * 0.5, (y0 + y1) * 0.5
        in_table = any((t["x0"] - 6) <= cx <= (t["x1"] + 6) and (t["y0"] - 6) <= cy <= (t["y1"] + 6) for t in bordered_tables)
        if in_table:
            continue
        in_img = any((im["x0"] - 4) <= cx <= (im["x1"] + 4) and (im["y0"] - 4) <= cy <= (im["y1"] + 4) for im in existing_images)
        if in_img:
            continue
        # Skip single banner rectangles that hold body text lines inside them
        text_inside = any(
            (ln["x0"] >= x0 - 4 and ln["x1"] <= x1 + 4 and ln["cy"] >= y0 - 2 and ln["cy"] <= y1 + 2)
            for ln in flow_lines
        )
        if text_inside:
            continue
        candidate_rects.append((x0, y0, x1, y1))

    if len(candidate_rects) < 2:
        return []

    # Merge nearby vector rectangles into composite chart clusters
    clusters = []
    for bx0, by0, bx1, by1 in sorted(candidate_rects, key=lambda r: (r[1], r[0])):
        merged = False
        for cl in clusters:
            if not (bx1 < cl["x0"] - 28 or bx0 > cl["x1"] + 28 or by1 < cl["y0"] - 20 or by0 > cl["y1"] + 20):
                cl["x0"] = min(cl["x0"], bx0)
                cl["y0"] = min(cl["y0"], by0)
                cl["x1"] = max(cl["x1"], bx1)
                cl["y1"] = max(cl["y1"], by1)
                cl["count"] += 1
                merged = True
                break
        if not merged:
            clusters.append({"x0": bx0, "y0": by0, "x1": bx1, "y1": by1, "count": 1})

    chart_images = []
    for cl in clusters:
        cw = cl["x1"] - cl["x0"]
        ch = cl["y1"] - cl["y0"]
        if cl["count"] < 2 or cw < 48.0 or ch < 28.0:
            continue
        clip_rect = fitz.Rect(max(0.0, cl["x0"] - 4), max(0.0, cl["y0"] - 4), min(page_w, cl["x1"] + 4), min(page_h, cl["y1"] + 4))
        pix = page.get_pixmap(dpi=200, clip=clip_rect, alpha=False)
        chart_images.append({
            "x0": clip_rect.x0,
            "y0": clip_rect.y0,
            "x1": clip_rect.x1,
            "y1": clip_rect.y1,
            "cx": (clip_rect.x0 + clip_rect.x1) * 0.5,
            "cy": (clip_rect.y0 + clip_rect.y1) * 0.5,
            "w_pt": clip_rect.width,
            "h_pt": clip_rect.height,
            "bytes": pix.tobytes("png"),
            "ext": "png",
        })
    return chart_images


def _set_cell_margins(cell, top=55, bottom=55, left=100, right=100):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def _set_table_borders(table, border_hex: str = "BFC8D2"):
    from docx.oxml import parse_xml
    from docx.oxml.ns import nsdecls

    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'<w:top w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:left w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:bottom w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:right w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{border_hex}"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def _set_table_fixed_widths(table, col_widths_pt):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    tblPr = table._tbl.tblPr
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(int(round(sum(col_widths_pt) * 20))))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)

    tblLayout = OxmlElement("w:tblLayout")
    tblLayout.set(qn("w:type"), "fixed")
    tblPr.append(tblLayout)

    tblGrid = table._tbl.tblGrid
    for child in list(tblGrid):
        tblGrid.remove(child)
    for w_pt in col_widths_pt:
        gc = OxmlElement("w:gridCol")
        gc.set(qn("w:w"), str(max(240, int(round(w_pt * 20)))))
        tblGrid.append(gc)

    for row in table.rows:
        for ci, w_pt in enumerate(col_widths_pt):
            if ci < len(row.cells):
                tcPr = row.cells[ci]._tc.get_or_add_tcPr()
                for existing in tcPr.findall(qn("w:tcW")):
                    tcPr.remove(existing)
                tcW = OxmlElement("w:tcW")
                tcW.set(qn("w:w"), str(max(240, int(round(w_pt * 20)))))
                tcW.set(qn("w:type"), "dxa")
                tcPr.append(tcW)


def _reconstruct_pdf_to_docx(input_pdf: str, output_docx: str) -> None:
    from docx import Document
    from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Inches, Pt, RGBColor

    pdf_doc = fitz.open(input_pdf)
    if len(pdf_doc) == 0:
        Document().save(output_docx)
        return

    dpi = 150
    page_analyses = []
    global_min_x = 72.0
    global_max_x = 523.0
    global_min_y = 36.0
    all_sizes = []

    for page in pdf_doc:
        pw = float(page.rect.width)
        ph = float(page.rect.height)
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        arr_rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)

        spans = _extract_clean_spans(page, pw, ph)
        links = _extract_page_links(page)
        images = _get_visible_images(pdf_doc, page, arr_rgb, dpi=dpi)
        tables = _detect_bordered_tables(page, arr_rgb, images, spans, dpi=dpi)

        for sp in spans:
            all_sizes.append(sp["size"])
            global_min_x = min(global_min_x, sp["x0"])
            global_max_x = max(global_max_x, sp["x1"])
            global_min_y = min(global_min_y, sp["y0"])
        for tbl in tables:
            global_min_x = min(global_min_x, tbl["x0"])
            global_max_x = max(global_max_x, tbl["x1"])
            global_min_y = min(global_min_y, tbl["y0"])

        page_analyses.append({
            "page": page,
            "w": pw,
            "h": ph,
            "pix": pix,
            "arr_rgb": arr_rgb,
            "spans": spans,
            "links": links,
            "images": images,
            "tables": tables,
        })

    median_size = float(np.median(all_sizes)) if all_sizes else 11.5
    first_w = page_analyses[0]["w"]
    first_h = page_analyses[0]["h"]

    # Derive tight page margins matching source PDF so tables/lines never squeeze & wrap extra pages
    margin_l = max(18.0, min(54.0, global_min_x - 2.0))
    margin_r = max(18.0, min(54.0, (first_w - global_max_x) - 2.0))
    margin_t = max(20.0, min(54.0, global_min_y - 4.0))
    margin_b = max(20.0, min(48.0, margin_t))
    printable_w = max(200.0, first_w - margin_l - margin_r)

    word_doc = Document()
    sec = word_doc.sections[0]
    sec.page_width = Pt(first_w)
    sec.page_height = Pt(first_h)
    sec.left_margin = Pt(margin_l)
    sec.right_margin = Pt(margin_r)
    sec.top_margin = Pt(margin_t)
    sec.bottom_margin = Pt(margin_b)

    normal_style = word_doc.styles["Normal"]
    normal_style.font.name = "Times New Roman"
    normal_style.font.size = Pt(median_size)

    for p_idx, pdata in enumerate(page_analyses):
        pw = pdata["w"]
        ph = pdata["h"]
        spans = pdata["spans"]
        links = pdata["links"]
        images = pdata["images"]
        tables = pdata["tables"]

        # Scanned / purely graphical page fallback: crisp full-page visual
        if not spans and not tables:
            if p_idx > 0:
                word_doc.add_page_break()
            if images:
                for img in sorted(images, key=lambda im: im["y0"]):
                    p = word_doc.add_paragraph()
                    p.paragraph_format.space_before = Pt(0)
                    p.paragraph_format.space_after = Pt(4)
                    draw_w = min(printable_w, img["w_pt"])
                    p.add_run().add_picture(io.BytesIO(img["bytes"]), width=Pt(draw_w))
            else:
                snap_pix = pdata["page"].get_pixmap(dpi=200, alpha=False)
                p = word_doc.add_paragraph()
                p.paragraph_format.space_before = Pt(0)
                p.paragraph_format.space_after = Pt(0)
                p.add_run().add_picture(io.BytesIO(snap_pix.tobytes("png")), width=Pt(printable_w))
            continue

        # Assign spans & images either to their enclosing table or to non-table flow items
        in_table_span_ids = set()
        in_table_img_ids = set()

        for tbl in tables:
            tx0, ty0, tx1, ty1 = tbl["x0"] - 4.0, tbl["y0"] - 4.0, tbl["x1"] + 4.0, tbl["y1"] + 4.0
            for idx_s, sp in enumerate(spans):
                if tx0 <= sp["cx"] <= tx1 and ty0 <= sp["cy"] <= ty1:
                    in_table_span_ids.add(idx_s)
            for idx_i, img in enumerate(images):
                if tx0 <= img["cx"] <= tx1 and ty0 <= img["cy"] <= ty1:
                    in_table_img_ids.add(idx_i)

        flow_spans = [sp for idx_s, sp in enumerate(spans) if idx_s not in in_table_span_ids]
        flow_images = [img for idx_i, img in enumerate(images) if idx_i not in in_table_img_ids]

        flow_lines = _group_spans_to_lines(flow_spans)
        _mark_vector_bullets(flow_lines, pdata["arr_rgb"], margin_l, dpi=dpi)
        borderless_tables, remaining_lines = _extract_borderless_tables_and_remaining_lines(flow_lines)
        chart_images = _extract_vector_chart_images(
            pdata["page"], tables, remaining_lines, flow_images, pw, ph
        )
        flow_right = max((ln["x1"] for ln in remaining_lines), default=pw - margin_r)
        para_groups = _lines_to_paragraph_groups(remaining_lines, right_margin_x=flow_right)

        flow_items = []
        for tbl in tables:
            flow_items.append({"kind": "table", "y0": tbl["y0"], "data": tbl})
        for btbl in borderless_tables:
            flow_items.append({"kind": "borderless_table", "y0": btbl["y0"], "data": btbl})
        for grp in para_groups:
            flow_items.append({"kind": "para_group", "y0": grp["y0"], "data": grp})
        for img in flow_images + chart_images:
            flow_items.append({"kind": "image", "y0": img["y0"], "data": img})

        flow_items.sort(key=lambda it: it["y0"])
        if not flow_items:
            continue

        need_page_break = p_idx > 0
        pending_page_break = need_page_break

        for f_idx, item in enumerate(flow_items):
            if item["kind"] == "borderless_table":
                if pending_page_break:
                    br_p = word_doc.add_paragraph()
                    br_p.paragraph_format.space_before = Pt(0)
                    br_p.paragraph_format.space_after = Pt(0)
                    br_p.paragraph_format.line_spacing = Pt(1)
                    r_br = br_p.add_run()
                    r_br.font.size = Pt(1)
                    br_el = OxmlElement("w:br")
                    br_el.set(qn("w:type"), "page")
                    r_br._r.append(br_el)
                    pending_page_break = False

                btbl = item["data"]
                b_rows = btbl["rows"]
                n_cols = len(btbl["xs"]) - 1
                raw_col_widths = [max(40.0, btbl["xs"][c + 1] - btbl["xs"][c]) for c in range(n_cols)]
                raw_sum = sum(raw_col_widths) or printable_w
                col_widths_pt = [w * (min(1.0, printable_w / raw_sum)) for w in raw_col_widths]

                w_table = word_doc.add_table(rows=len(b_rows), cols=n_cols)
                w_table.alignment = WD_TABLE_ALIGNMENT.LEFT
                w_table.autofit = False
                _set_table_borders(w_table, "CBD5E1")
                _set_table_fixed_widths(w_table, col_widths_pt)
                for r_idx, row_vals in enumerate(b_rows):
                    for c_idx in range(n_cols):
                        cell = w_table.cell(r_idx, c_idx)
                        _set_cell_margins(cell, top=55, bottom=55, left=85, right=85)
                        if r_idx == 0:
                            _set_cell_shading(cell, "EFF6FF")
                        cp = cell.paragraphs[0]
                        cp.paragraph_format.space_before = Pt(0)
                        cp.paragraph_format.space_after = Pt(0)
                        run = cp.add_run(row_vals[c_idx] if c_idx < len(row_vals) else "")
                        run.font.name = "Arial"
                        run.font.size = Pt(max(9.0, median_size - 0.5))
                        run.bold = r_idx == 0
                sp_p = word_doc.add_paragraph()
                sp_p.paragraph_format.space_before = Pt(0)
                sp_p.paragraph_format.space_after = Pt(4)
                sp_p.paragraph_format.line_spacing = Pt(4)
                continue

            if item["kind"] == "table":
                if pending_page_break:
                    br_p = word_doc.add_paragraph()
                    br_p.paragraph_format.space_before = Pt(0)
                    br_p.paragraph_format.space_after = Pt(0)
                    br_p.paragraph_format.line_spacing = Pt(1)
                    r_br = br_p.add_run()
                    r_br.font.size = Pt(1)
                    br_el = OxmlElement("w:br")
                    br_el.set(qn("w:type"), "page")
                    r_br._r.append(br_el)
                    pending_page_break = False

                tbl = item["data"]
                xs = tbl["xs"]
                ys = tbl["ys"]
                n_rows = len(ys) - 1
                n_cols = len(xs) - 1
                raw_col_widths = [max(24.0, xs[c + 1] - xs[c]) for c in range(n_cols)]
                raw_sum = sum(raw_col_widths) or printable_w
                scale_w = min(1.0, printable_w / raw_sum) if raw_sum > printable_w else 1.0
                col_widths_pt = [w * scale_w for w in raw_col_widths]

                w_table = word_doc.add_table(rows=n_rows, cols=n_cols)
                w_table.alignment = WD_TABLE_ALIGNMENT.LEFT
                w_table.autofit = False
                _set_table_borders(w_table, tbl["border_hex"])
                _set_table_fixed_widths(w_table, col_widths_pt)

                for r in range(n_rows):
                    ry0, ry1 = ys[r], ys[r + 1]
                    trPr = w_table.rows[r]._tr.get_or_add_trPr()
                    trPr.append(OxmlElement("w:cantSplit"))

                    is_row0_dark = r == 0 and any(_lum(bg) < 95.0 for bg in tbl["cell_bgs"][0])
                    if is_row0_dark:
                        trPr.append(OxmlElement("w:tblHeader"))

                    for c in range(n_cols):
                        cx0, cx1 = xs[c], xs[c + 1]
                        cell = w_table.cell(r, c)
                        _set_cell_margins(cell, top=55, bottom=55, left=95, right=95)
                        cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP

                        bg_rgb = tbl["cell_bgs"][r][c]
                        bg_lum = _lum(bg_rgb)
                        if min(bg_rgb) < 245:
                            _set_cell_shading(cell, _rgb_to_hex(bg_rgb))

                        cell_spans = [
                            sp for sp in spans
                            if (cx0 - 2.5) <= sp["cx"] <= (cx1 + 2.5) and (ry0 - 2.5) <= sp["cy"] <= (ry1 + 2.5)
                        ]
                        cell_imgs = [
                            img for img in images
                            if (cx0 - 2.0) <= img["cx"] <= (cx1 + 2.0) and (ry0 - 2.0) <= img["cy"] <= (ry1 + 2.0)
                        ]

                        cell_lines = _group_spans_to_lines(cell_spans)
                        cell_groups = _lines_to_paragraph_groups(cell_lines, right_margin_x=cx1 - 4.0)

                        # Clear default empty paragraph cleanly
                        first_p = cell.paragraphs[0]
                        first_p.text = ""
                        wrote_p = False

                        for gi, cg in enumerate(cell_groups):
                            cp = first_p if not wrote_p else cell.add_paragraph()
                            wrote_p = True
                            cp.paragraph_format.space_before = Pt(0)
                            cp.paragraph_format.space_after = Pt(2 if gi < len(cell_groups) - 1 else 0)
                            cp.paragraph_format.line_spacing = 1.06

                            # Justify multi-line narrative table descriptions when near full cell width
                            cell_w_inner = max(40.0, cx1 - cx0 - 12.0)
                            if len(cg["lines"]) >= 2 and min(ln["x1"] - cx0 for ln in cg["lines"][:-1]) > cell_w_inner * 0.80:
                                cp.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                            elif bg_lum < 95.0 and len(cg["lines"]) == 1 and (cg["left"] - cx0) > cell_w_inner * 0.25:
                                cp.alignment = WD_ALIGN_PARAGRAPH.CENTER

                            _append_group_runs(cp, cg, bg_lum=bg_lum, links=links)

                        for cimg in sorted(cell_imgs, key=lambda im: (im["y0"], im["x0"])):
                            cp = first_p if not wrote_p else cell.add_paragraph()
                            wrote_p = True
                            cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
                            cp.paragraph_format.space_before = Pt(3)
                            cp.paragraph_format.space_after = Pt(3)
                            max_cell_img_w = max(24.0, col_widths_pt[c] - 10.0)
                            img_w_pt = min(max_cell_img_w, cimg["w_pt"])
                            img_h_pt = img_w_pt * (cimg["h_pt"] / max(1.0, cimg["w_pt"]))
                            cp.add_run().add_picture(
                                io.BytesIO(cimg["bytes"]),
                                width=Pt(img_w_pt),
                                height=Pt(img_h_pt),
                            )

                        if not wrote_p:
                            first_p.paragraph_format.space_before = Pt(0)
                            first_p.paragraph_format.space_after = Pt(0)
                            first_p.paragraph_format.line_spacing = Pt(6)

                # Compact spacer after table ONLY if followed by another block on this page
                if f_idx < len(flow_items) - 1:
                    sp_p = word_doc.add_paragraph()
                    sp_p.paragraph_format.space_before = Pt(0)
                    sp_p.paragraph_format.space_after = Pt(4)
                    sp_p.paragraph_format.line_spacing = Pt(4)

            elif item["kind"] == "para_group":
                grp = item["data"]
                full_text = " ".join(ln["text"] for ln in grp["lines"]).strip()
                if not full_text:
                    continue

                p = word_doc.add_paragraph()
                if pending_page_break:
                    p.paragraph_format.page_break_before = True
                    pending_page_break = False

                all_bold = all(sp["is_bold"] for ln in grp["lines"] for sp in ln["spans"])
                is_heading = (
                    (grp["size"] >= median_size * 1.18 and len(full_text) <= 150)
                    or (all_bold and len(grp["lines"]) == 1 and len(full_text) <= 110)
                )

                # Compute subtle vertical gap from previous flow item
                prev_y1 = flow_items[f_idx - 1]["data"]["y1"] if f_idx > 0 else margin_t
                gap_pt = max(0.0, grp["y0"] - prev_y1)
                space_before = min(14.0, max(2.0, gap_pt * 0.45)) if f_idx > 0 else 0.0

                p.paragraph_format.space_before = Pt(space_before)
                p.paragraph_format.space_after = Pt(4 if is_heading else 5)
                p.paragraph_format.line_spacing = 1.12

                if is_heading and f_idx < len(flow_items) - 1 and flow_items[f_idx + 1]["kind"] == "table":
                    p.paragraph_format.keep_with_next = True

                grp_bg = _sample_region_bg(
                    pdata["arr_rgb"],
                    [sp for ln in grp["lines"] for sp in ln["spans"]],
                    grp["left"] - 4.0,
                    grp["y0"] - 4.0,
                    max(grp["right"] + 4.0, grp["left"] + 60.0),
                    grp["y1"] + 4.0,
                    dpi=dpi,
                )
                grp_bg_lum = _lum(grp_bg)
                if min(grp_bg) < 240:
                    _set_para_shading(p, _rgb_to_hex(grp_bg))
                    p.paragraph_format.space_before = Pt(max(4.0, space_before))
                    p.paragraph_format.space_after = Pt(6)

                if grp["is_bullet"]:
                    indent_pt = max(24.0, min(46.0, (grp["left"] - margin_l)))
                    p.paragraph_format.left_indent = Pt(indent_pt)
                    p.paragraph_format.first_line_indent = Pt(-14.0)
                    if len(grp["lines"]) >= 2 and max(ln["x1"] for ln in grp["lines"][:-1]) >= (pw - margin_r - 36.0):
                        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    bul_run = p.add_run(f"{grp['bullet_char'] or '•'}\t")
                    bul_run.font.name = "Arial"
                    bul_run.font.size = Pt(grp["size"])
                    has_vec_bul = bool(grp["lines"][0].get("has_vector_bullet"))
                    _append_group_runs(
                        p,
                        grp,
                        bg_lum=grp_bg_lum,
                        links=links,
                        strip_bullet_prefix=not has_vec_bul,
                    )
                else:
                    # Infer justification / center / right alignment
                    if len(grp["lines"]) >= 2:
                        max_line_r = max(ln["x1"] for ln in grp["lines"][:-1])
                        if max_line_r >= (pw - margin_r - 36.0):
                            p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
                    elif len(grp["lines"]) == 1:
                        cx = (grp["left"] + grp["right"]) * 0.5
                        if abs(cx - pw * 0.5) <= 22.0 and grp["left"] > pw * 0.16 and grp["right"] < pw * 0.84:
                            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                    _append_group_runs(p, grp, bg_lum=grp_bg_lum, links=links)

            elif item["kind"] == "image":
                img = item["data"]
                p = word_doc.add_paragraph()
                if pending_page_break:
                    p.paragraph_format.page_break_before = True
                    pending_page_break = False
                p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                p.paragraph_format.space_before = Pt(4)
                p.paragraph_format.space_after = Pt(4)
                draw_w = min(printable_w, img["w_pt"])
                draw_h = draw_w * (img["h_pt"] / max(1.0, img["w_pt"]))
                p.add_run().add_picture(io.BytesIO(img["bytes"]), width=Pt(draw_w), height=Pt(draw_h))

    word_doc.save(output_docx)


def convert_pdf_to_word(input_pdf: str, output_docx: str) -> None:
    """
    Uses our clip-safe OpenCV + PyMuPDF + python-docx hybrid layout reconstructor
    whenever the PDF contains bordered vector tables, clipped Form XObjects, or
    mixed visual elements, falling back to pdf2docx cleanly only if reconstruction fails.
    """
    try:
        _reconstruct_pdf_to_docx(input_pdf, output_docx)
        return
    except Exception:
        pass

    from pdf2docx import Converter

    cv = Converter(input_pdf)
    try:
        cv.convert(output_docx, start=0, end=None)
    finally:
        cv.close()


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

    def populate_sheet(ws, table_rows, cell_bgs=None):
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
                custom_bg = (
                    cell_bgs[r_idx - 1][c_idx]
                    if cell_bgs and r_idx - 1 < len(cell_bgs) and c_idx < len(cell_bgs[r_idx - 1])
                    else None
                )

                if custom_bg and min(custom_bg) < 245:
                    hex_bg = _rgb_to_hex(custom_bg)
                    cell.fill = PatternFill(start_color=hex_bg, end_color=hex_bg, fill_type="solid")
                    is_dark = _lum(custom_bg) < 95.0
                    cell.font = Font(
                        name="Calibri",
                        size=11 if is_header else 10.5,
                        bold=is_header or is_dark,
                        color="FFFFFF" if is_dark else "1F2937",
                    )
                    cell.alignment = Alignment(
                        horizontal="right" if num_fmt else "left",
                        vertical="center",
                        wrap_text=True,
                    )
                elif is_header:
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

                col_widths[c_idx] = min(54, max(col_widths[c_idx], len(clean_text) + 4))

        ws.freeze_panes = "A2"
        for c_idx, width in enumerate(col_widths, start=1):
            ws.column_dimensions[get_column_letter(c_idx)].width = width

    def _extract_borderless_tables_pymupdf(py_page):
        pw, ph = float(py_page.rect.width), float(py_page.rect.height)
        spans = _extract_clean_spans(py_page, pw, ph)
        lines = _group_spans_to_lines(spans)
        if not lines:
            return []

        row_segs = []
        for ln in lines:
            segs = []
            cur = None
            for sp in ln["spans"]:
                gap_thresh = max(8.0, sp["size"] * 1.25)
                txt = sp["text"].strip()
                if not txt:
                    continue
                if cur is None:
                    cur = {"left": sp["x0"], "right": sp["x1"], "text": txt}
                elif (sp["x0"] - cur["right"]) > gap_thresh or txt == "|":
                    segs.append(cur)
                    cur = None if txt == "|" else {"left": sp["x0"], "right": sp["x1"], "text": txt}
                else:
                    cur["text"] += " " + txt
                    cur["right"] = max(cur["right"], sp["x1"])
            if cur is not None:
                segs.append(cur)
            if segs:
                row_segs.append({"y": ln["y0"], "segs": segs})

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

    fitz_doc = fitz.open(input_pdf)
    try:
        dpi = 150
        for page_idx, fpage in enumerate(fitz_doc, start=1):
            pw, ph = float(fpage.rect.width), float(fpage.rect.height)
            pix = fpage.get_pixmap(dpi=dpi, alpha=False)
            arr_rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
            spans = _extract_clean_spans(fpage, pw, ph)
            images = _get_visible_images(fitz_doc, fpage, arr_rgb, dpi=dpi)
            cv_tables = _detect_bordered_tables(fpage, arr_rgb, images, spans, dpi=dpi)

            if cv_tables:
                for t_idx, tbl in enumerate(cv_tables, start=1):
                    xs, ys = tbl["xs"], tbl["ys"]
                    rows_txt = []
                    for r in range(len(ys) - 1):
                        ry0, ry1 = ys[r], ys[r + 1]
                        row_cells = []
                        for c in range(len(xs) - 1):
                            cx0, cx1 = xs[c], xs[c + 1]
                            cell_spans = [
                                sp for sp in spans
                                if (cx0 - 2.5) <= sp["cx"] <= (cx1 + 2.5) and (ry0 - 2.5) <= sp["cy"] <= (ry1 + 2.5)
                            ]
                            cell_lines = _group_spans_to_lines(cell_spans)
                            row_cells.append(" ".join(ln["text"] for ln in cell_lines).strip())
                        rows_txt.append(row_cells)

                    if any(any(c for c in r) for r in rows_txt):
                        sheet_count += 1
                        ws = default_ws if sheet_count == 1 else wb.create_sheet()
                        ws.title = f"Page{page_idx}_T{t_idx}"[:31]
                        populate_sheet(ws, rows_txt, cell_bgs=tbl["cell_bgs"])
            else:
                tables = _extract_borderless_tables_pymupdf(fpage)
                if not tables:
                    with pdfplumber.open(input_pdf) as pdf:
                        if page_idx - 1 < len(pdf.pages):
                            tables = pdf.pages[page_idx - 1].extract_tables(
                                table_settings={"vertical_strategy": "lines", "horizontal_strategy": "lines", "intersection_tolerance": 5}
                            ) or []
                for t_idx, table in enumerate(tables, start=1):
                    cleaned = [r for r in table if any((c or "").strip() for c in r)]
                    if not cleaned:
                        continue
                    sheet_count += 1
                    ws = default_ws if sheet_count == 1 else wb.create_sheet()
                    ws.title = f"Page{page_idx}_T{t_idx}"[:31]
                    populate_sheet(ws, cleaned)

        summary_rows = [["Page", "Content"]]
        for page_idx, fpage in enumerate(fitz_doc, start=1):
            spans = _extract_clean_spans(fpage, float(fpage.rect.width), float(fpage.rect.height))
            for ln in _group_spans_to_lines(spans):
                summary_rows.append([str(page_idx), ln["text"]])

        if sheet_count == 0:
            default_ws.title = "All_Pages_Summary"
            populate_sheet(default_ws, summary_rows)
        else:
            summary_ws = wb.create_sheet("All_Pages_Summary")
            populate_sheet(summary_ws, summary_rows)
    finally:
        fitz_doc.close()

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
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.util import Pt

    doc = fitz.open(input_pdf)
    prs = Presentation()

    if len(doc) > 0:
        first_rect = doc[0].rect
        prs.slide_width = Pt(first_rect.width)
        prs.slide_height = Pt(first_rect.height)

    blank_layout = prs.slide_layouts[6]
    dpi = 150

    for page in doc:
        slide = prs.slides.add_slide(blank_layout)
        page_w = float(page.rect.width)
        page_h = float(page.rect.height)
        pix = page.get_pixmap(dpi=dpi, alpha=False)
        arr_rgb = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)

        spans = _extract_clean_spans(page, page_w, page_h)
        visible_imgs = _get_visible_images(doc, page, arr_rgb, dpi=dpi)
        tables = _detect_bordered_tables(page, arr_rgb, visible_imgs, spans, dpi=dpi)

        # Pure scanned/image-only page fallback: render sharp 200-DPI visual slide
        if not spans and not visible_imgs:
            hi_pix = page.get_pixmap(dpi=200, alpha=False)
            slide.shapes.add_picture(
                io.BytesIO(hi_pix.tobytes("png")),
                Pt(0),
                Pt(0),
                width=Pt(page_w),
                height=Pt(page_h),
            )
            continue

        # Render bordered tables cleanly as real PowerPoint native tables when present
        in_table_span_ids = set()
        in_table_img_ids = set()
        for tbl in tables:
            xs, ys = tbl["xs"], tbl["ys"]
            n_rows = len(ys) - 1
            n_cols = len(xs) - 1
            tx0, ty0, tx1, ty1 = tbl["x0"], tbl["y0"], tbl["x1"], tbl["y1"]

            for idx_s, sp in enumerate(spans):
                if (tx0 - 3) <= sp["cx"] <= (tx1 + 3) and (ty0 - 3) <= sp["cy"] <= (ty1 + 3):
                    in_table_span_ids.add(idx_s)
            for idx_i, im in enumerate(visible_imgs):
                if (tx0 - 3) <= im["cx"] <= (tx1 + 3) and (ty0 - 3) <= im["cy"] <= (ty1 + 3):
                    in_table_img_ids.add(idx_i)

            shape_tbl = slide.shapes.add_table(
                n_rows, n_cols, Pt(tx0), Pt(ty0), Pt(max(40.0, tx1 - tx0)), Pt(max(20.0, ty1 - ty0))
            )
            pt_table = shape_tbl.table
            for c in range(n_cols):
                pt_table.columns[c].width = Pt(max(20.0, xs[c + 1] - xs[c]))
            for r in range(n_rows):
                pt_table.rows[r].height = Pt(max(14.0, ys[r + 1] - ys[r]))
                ry0, ry1 = ys[r], ys[r + 1]
                for c in range(n_cols):
                    cx0, cx1 = xs[c], xs[c + 1]
                    cell = pt_table.cell(r, c)
                    bg_rgb = tbl["cell_bgs"][r][c]
                    bg_lum = _lum(bg_rgb)
                    if min(bg_rgb) < 245:
                        cell.fill.solid()
                        cell.fill.fore_color.rgb = RGBColor(bg_rgb[0], bg_rgb[1], bg_rgb[2])

                    c_spans = [
                        sp for sp in spans
                        if (cx0 - 2.5) <= sp["cx"] <= (cx1 + 2.5) and (ry0 - 2.5) <= sp["cy"] <= (ry1 + 2.5)
                    ]
                    c_lines = _group_spans_to_lines(c_spans)
                    tf = cell.text_frame
                    tf.word_wrap = True
                    for li, ln in enumerate(c_lines):
                        p = tf.paragraphs[0] if li == 0 else tf.add_paragraph()
                        for si, sp in enumerate(ln["spans"]):
                            run = p.add_run()
                            run.text = (" " if si > 0 and not sp["text"].startswith(" ") else "") + sp["text"]
                            run.font.size = Pt(max(7.0, min(48.0, sp["size"])))
                            fg = sp["color"]
                            b_flag = sp["is_bold"]
                            if bg_lum < 95.0 and _lum(fg) < 95.0:
                                fg = (255, 255, 255)
                                b_flag = True
                            run.font.bold = b_flag
                            run.font.italic = sp["is_italic"]
                            run.font.color.rgb = RGBColor(fg[0], fg[1], fg[2])

        # Vector accent backgrounds outside tables clipped strictly to visible page bounds
        if not tables:
            try:
                for d in page.get_drawings()[:80]:
                    rect = d.get("rect")
                    if not rect:
                        continue
                    if rect.x1 < 0 or rect.y1 < 0 or rect.x0 > page_w or rect.y0 > page_h:
                        continue
                    rw = min(page_w, rect.x1) - max(0.0, rect.x0)
                    rh = min(page_h, rect.y1) - max(0.0, rect.y0)
                    if rw < 6 or rh < 2:
                        continue
                    fill_rgb = _float_tuple_to_rgb(d.get("fill"))
                    stroke_rgb = _float_tuple_to_rgb(d.get("color"))
                    if rw >= page_w * 0.95 and rh >= page_h * 0.95:
                        continue
                    is_white_only = bool(d.get("fill") and min(d.get("fill")[:3]) >= 0.97 and not stroke_rgb)
                    if is_white_only or (not fill_rgb and not stroke_rgb):
                        continue
                    shape = slide.shapes.add_shape(
                        MSO_SHAPE.RECTANGLE, Pt(max(0.0, rect.x0)), Pt(max(0.0, rect.y0)), Pt(rw), Pt(rh)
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

        # Visible non-clipped images (including images inside table cells layered on top)
        for im in visible_imgs:
            slide.shapes.add_picture(
                io.BytesIO(im["bytes"]),
                Pt(im["x0"]),
                Pt(im["y0"]),
                width=Pt(im["w_pt"]),
                height=Pt(im["h_pt"]),
            )

        # Non-table editable text boxes with deduplicated spans
        flow_spans = [sp for idx_s, sp in enumerate(spans) if idx_s not in in_table_span_ids]
        flow_lines = _group_spans_to_lines(flow_spans)
        _mark_vector_bullets(flow_lines, arr_rgb, 24.0, dpi=dpi)
        flow_groups = _lines_to_paragraph_groups(flow_lines, right_margin_x=page_w - 32.0)

        for grp in flow_groups:
            x0 = grp["left"]
            y0 = grp["y0"]
            x1 = grp["right"]
            y1 = grp["y1"]
            box_w = max(64.0, min(page_w - max(0.0, x0), (x1 - x0) + 16.0))
            box_h = max(18.0, (y1 - y0) + 8.0)
            tb = slide.shapes.add_textbox(Pt(max(0.0, x0)), Pt(max(0.0, y0)), Pt(box_w), Pt(box_h))
            tf = tb.text_frame
            tf.word_wrap = True
            tf.margin_left = Pt(1)
            tf.margin_right = Pt(1)
            tf.margin_top = Pt(1)
            tf.margin_bottom = Pt(1)

            for li, ln in enumerate(grp["lines"]):
                p = tf.paragraphs[0] if li == 0 else tf.add_paragraph()
                if li == 0 and grp["is_bullet"] and grp["lines"][0].get("has_vector_bullet"):
                    brun = p.add_run()
                    brun.text = f"{grp['bullet_char'] or '•'} "
                    brun.font.size = Pt(max(7.0, min(60.0, grp["size"])))
                for si, sp in enumerate(ln["spans"]):
                    run = p.add_run()
                    run.text = (" " if si > 0 and not sp["text"].startswith(" ") else "") + sp["text"]
                    run.font.size = Pt(max(7.0, min(60.0, sp["size"])))
                    run.font.bold = sp["is_bold"]
                    run.font.italic = sp["is_italic"]
                    fg = sp["color"]
                    run.font.color.rgb = RGBColor(fg[0], fg[1], fg[2])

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
