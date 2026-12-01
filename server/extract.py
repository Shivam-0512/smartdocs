#!/usr/bin/env python3
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import date, datetime
from pathlib import Path

logging.basicConfig(level=logging.WARNING)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

SCRIPT_DIR = Path(__file__).parent
TEMPLATES_DIR = SCRIPT_DIR / "invoice_templates"

FALLBACK_PATTERNS = {
    "invoiceNumber": [
        r"(?:invoice\s*(?:no|number|#)|inv\s*no|ref)\s*[:#]+\s*#?([A-Z0-9][A-Z0-9\-/]{2,})",
    ],
    "poNumber": [
        r"(?:po\s*(?:number|no|ref|reference)|purchase\s+order\s*(?:no|number)?)\s*[:#]+\s*(?!n/?a\b)([A-Z0-9][A-Z0-9\-/]{2,})",
    ],
    "invoiceDate": [
        r"(?:invoice\s+date|date|dt)\s*[:]\s*(\d{1,2}[/\-]\d{1,2}[/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})",
    ],
    "dueDate": [
        r"(?:due\s+date|due|payment\s+due|pay\s+by)\s*[:]\s*(\d{1,2}[/\-]\d{1,2}[/\-]\d{2,4}|\d{1,2}\s+[A-Za-z]+\s+\d{4}|[A-Za-z]+\s+\d{1,2},?\s+\d{4})",
    ],
    "paymentTerms": [
        r"(?:payment\s+terms|terms)\s*[:]\s*(net\s+\d+|n\d+|due\s+on\s+receipt|\d+\s+days?)",
    ],
    "vendorEmail": [
        r"([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})",
    ],
    "vendorPhone": [
        r"(?:tel|phone|mob)\s*[:.]\s*(\+?[\d\s()\-]{7,})",
        r"(\+\d{1,3}[\s\-]?\d{2,4}[\s\-]?\d{3,4}[\s\-]?\d{3,4})",
        r"^\s*(\(\d{2,4}\)\s*[\d\s\-]{6,})\s*$",
    ],
    "subtotal": [
        r"(?:sub[-\s]?total|\bsub\b)\s*[:\s]*[£$€]?\s*([0-9,]+(?:\.[0-9]{1,2})?)",
    ],
    "tax": [
        r"(?:vat|tax|gst)(?:\s*@?\s*\(?\s*\d+(?:\.\d+)?%?\s*\)?)?\s*[:\s]*[£$€]?\s*([0-9,]+(?:\.[0-9]{1,2})?)",
    ],
    "grandTotal": [
        r"(?:total\s+due|amount\s+due|grand\s+total|total\s+amount|\btotal\b)\s*[:\s]*[£$€]?\s*([0-9,]+(?:\.[0-9]{1,2})?)",
    ],
    "currency": [
        r"\b(GBP|EUR|USD|AUD|CAD)\b",
        r"(£|€|\$)",
    ],
}

CURRENCY_SYMBOLS = {"£": "GBP", "€": "EUR", "$": "USD"}


def make_field(value, page=None, excerpt=None, status="Found"):
    if value is None or value == "":
        return {"value": None, "page": page, "excerpt": None, "status": "Missing"}
    return {
        "value": value,
        "page": page,
        "excerpt": excerpt[:120] if isinstance(excerpt, str) and excerpt else None,
        "status": status,
    }


def fmt_date(val):
    if val is None:
        return None
    if isinstance(val, (datetime, date)):
        return val.strftime("%Y-%m-%d")
    if isinstance(val, str):
        cleaned = val.strip()
        for fmt in (
            "%Y-%m-%d",
            "%d/%m/%Y",
            "%d-%m-%Y",
            "%d-%m-%y",
            "%d/%m/%y",
            "%d %B %Y",
            "%B %d, %Y",
            "%d %b %Y",
        ):
            try:
                return datetime.strptime(cleaned, fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
        return cleaned
    return None


def safe_float(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return float(val)
    try:
        return float(str(val).replace(",", "").strip())
    except (ValueError, TypeError):
        return None


def find_evidence(value, pages_text):
    if value is None or not pages_text:
        return None, None

    needles = []
    if isinstance(value, (datetime, date)):
        needles.append(f"{value.day} {value.strftime('%B %Y')}")
        needles.append(value.strftime("%d %B %Y"))
        needles.append(value.strftime("%Y-%m-%d"))
    else:
        s = str(value).strip()
        if s:
            needles.append(s)

    for idx, page_txt in enumerate(pages_text, start=1):
        for line in page_txt.splitlines():
            stripped = line.strip()
            low = stripped.lower()
            if any(n.lower() in low for n in needles):
                return idx, stripped[:120]
    return 1 if len(pages_text) == 1 else None, None


def fallback_extract(text):
    results = {}
    for key, patterns in FALLBACK_PATTERNS.items():
        for pat in patterns:
            m = re.search(pat, text, re.IGNORECASE | re.MULTILINE)
            if m:
                val = m.group(1).strip()
                if key == "currency" and val in CURRENCY_SYMBOLS:
                    val = CURRENCY_SYMBOLS[val]
                results[key] = val
                break

    from_match = re.search(r"^From\s*:\s*([^,\n|]+)", text, re.IGNORECASE | re.MULTILINE)
    if from_match:
        results["vendorName"] = from_match.group(1).strip()
    return results


def extract_pages_pdfium(pdf_path):
    import pypdfium2 as pdfium

    pages = []
    doc = pdfium.PdfDocument(pdf_path)
    try:
        for i in range(len(doc)):
            page = doc[i]
            textpage = page.get_textpage()
            pages.append(textpage.get_text_bounded() or "")
            textpage.close()
            page.close()
    finally:
        doc.close()
    return pages


def tesseract_binary_available():
    return shutil.which("tesseract") is not None


def invoice2data_tesseract_backend_ready():
    # Reject Windows System32\convert.exe, which is a disk utility rather than ImageMagick.
    if not tesseract_binary_available() or not shutil.which("pdftotext"):
        return False
    if shutil.which("magick"):
        return True
    conv = shutil.which("convert")
    return bool(conv and "system32" not in conv.lower())


def ocr_pages_with_tesseract(pdf_path):
    if invoice2data_tesseract_backend_ready():
        from invoice2data.input import tesseract as tess_input

        txt = tess_input.to_text(pdf_path)
        return [txt] if txt else [], "invoice2data-tesseract"

    if not tesseract_binary_available():
        return [], None

    import pypdfium2 as pdfium

    pages_text = []
    doc = pdfium.PdfDocument(pdf_path)
    try:
        with tempfile.TemporaryDirectory() as tmpdir:
            for idx in range(len(doc)):
                page = doc[idx]
                bitmap = page.render(scale=300 / 72)
                img_path = os.path.join(tmpdir, f"page_{idx + 1}.png")
                bitmap.to_pil().save(img_path)
                page.close()

                proc = subprocess.run(
                    ["tesseract", img_path, "stdout", "--oem", "3", "--psm", "6"],
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    timeout=60,
                    check=False,
                )
                if proc.returncode == 0 and proc.stdout:
                    pages_text.append(proc.stdout)
    finally:
        doc.close()

    return pages_text, "tesseract-ocr"


def match_templates_on_text(templates, extracted_str, pdf_path, reader_mod):
    from invoice2data.api import _by_priority

    for template in _by_priority(templates):
        if template.matches_input(extracted_str):
            optimized = template.prepare_input(extracted_str)
            try:
                result = template.extract(optimized, pdf_path, reader_mod)
                if result:
                    return result
            except ValueError:
                continue
    return {}


def map_result(
    raw,
    template_matched,
    pages_text,
    used_ocr=False,
    ocr_backend=None,
    ocr_unavailable=False,
    extra_note=None,
):
    raw_text = "\n".join(pages_text)
    fallback = fallback_extract(raw_text) if (not template_matched and raw_text.strip()) else {}

    vendor_name = raw.get("issuer") or raw.get("partner_name") or fallback.get("vendorName")
    vendor_addr = raw.get("partner_address") or raw.get("address")
    vendor_email = raw.get("partner_email") or raw.get("email") or fallback.get("vendorEmail")
    vendor_phone = raw.get("partner_phone") or raw.get("phone") or fallback.get("vendorPhone")

    inv_number = raw.get("invoice_number") or fallback.get("invoiceNumber")
    po_number = raw.get("po_number") or raw.get("purchase_order") or fallback.get("poNumber")
    inv_date = fmt_date(raw.get("date") or fallback.get("invoiceDate"))
    due_date = fmt_date(raw.get("due_date") or fallback.get("dueDate"))
    pay_terms = raw.get("payment_terms") or fallback.get("paymentTerms")

    currency = raw.get("currency") or fallback.get("currency")
    subtotal = safe_float(raw.get("amount_untaxed") or raw.get("subtotal") or fallback.get("subtotal"))
    tax = safe_float(raw.get("vat") or raw.get("tax") or fallback.get("tax"))
    discount = safe_float(raw.get("discount"))
    shipping = safe_float(raw.get("shipping") or raw.get("freight"))
    grand_total = safe_float(raw.get("amount") or raw.get("grand_total") or fallback.get("grandTotal"))
    amount_due = safe_float(raw.get("amount_due") or raw.get("amount") or grand_total)

    line_items = []
    for ln in raw.get("lines") or []:
        if not isinstance(ln, dict):
            continue
        desc = (
            ln.get("description")
            or ln.get("name")
            or ln.get("item")
            or ln.get("desc")
            or ln.get("service")
            or ln.get("product")
        )
        line_items.append(
            {
                "description": desc,
                "quantity": safe_float(ln.get("qty") or ln.get("quantity")),
                "unitPrice": safe_float(ln.get("price_unit") or ln.get("unit_price") or ln.get("rate")),
                "lineTotal": safe_float(
                    ln.get("line_total") or ln.get("price") or ln.get("total") or ln.get("amount")
                ),
                "status": "Found" if template_matched else "Uncertain",
            }
        )

    def build_field(val, evidence_hint=None):
        if val is None or val == "":
            return make_field(None)
        status = "Found" if template_matched else "Uncertain"
        page, excerpt = find_evidence(evidence_hint if evidence_hint is not None else val, pages_text)
        return make_field(val, page=page, excerpt=excerpt, status=status)

    note = extra_note
    if not note:
        if ocr_unavailable:
            note = (
                "This PDF appears to be scanned (no embedded text), and local Tesseract OCR is not installed. "
                "Install Tesseract OCR to process scanned invoices, or enter the fields manually."
            )
        elif not template_matched:
            note = (
                "No invoice2data template matched this invoice layout. "
                "Local regex fallback was attempted — please review all extracted and missing fields carefully."
            )
        elif used_ocr:
            note = (
                "Extracted using local Tesseract OCR because this PDF had no embedded text layer. "
                "Please verify figures against the scanned image."
            )

    extraction_method = (
        f"invoice2data-template ({ocr_backend})"
        if (template_matched and used_ocr)
        else "invoice2data-template"
        if template_matched
        else f"regex-fallback ({ocr_backend})"
        if used_ocr
        else "regex-fallback"
    )

    return {
        "vendor": {
            "name": build_field(vendor_name),
            "address": build_field(vendor_addr),
            "email": build_field(vendor_email),
            "phone": build_field(vendor_phone),
        },
        "invoice": {
            "invoiceNumber": build_field(inv_number),
            "purchaseOrderNumber": build_field(po_number),
            "invoiceDate": build_field(inv_date, raw.get("date") or fallback.get("invoiceDate")),
            "dueDate": build_field(due_date, raw.get("due_date") or fallback.get("dueDate")),
            "paymentTerms": build_field(pay_terms),
        },
        "lineItems": line_items,
        "financial": {
            "currency": build_field(currency),
            "subtotal": build_field(subtotal),
            "tax": build_field(tax),
            "discount": build_field(discount),
            "shipping": build_field(shipping),
            "grandTotal": build_field(grand_total),
            "amountDue": build_field(amount_due),
        },
        "_meta": {
            "templateMatched": template_matched,
            "templateName": raw.get("template_name"),
            "extractionMethod": extraction_method,
            "usedOcr": used_ocr,
            "ocrAvailable": tesseract_binary_available(),
            "ocrUnavailable": ocr_unavailable,
            "note": note,
        },
    }


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Usage: extract.py <pdf-path>"}))
        sys.exit(1)

    pdf_path = sys.argv[1]
    if not os.path.isfile(pdf_path):
        print(json.dumps({"error": f"File not found: {pdf_path}"}))
        sys.exit(1)

    from invoice2data import extract_data
    from invoice2data.exceptions import InvoiceProcessingError, NoTemplateFoundError
    from invoice2data.extract.loader import read_templates
    from invoice2data.input import text as text_input

    templates = []
    if TEMPLATES_DIR.exists():
        try:
            templates += read_templates(str(TEMPLATES_DIR))
        except Exception as exc:
            print(f"[warn] Custom template load error: {exc}", file=sys.stderr)
    try:
        templates += read_templates()
    except Exception as exc:
        print(f"[warn] Built-in template load error: {exc}", file=sys.stderr)

    try:
        pages_text = extract_pages_pdfium(pdf_path)
    except Exception as exc:
        print(json.dumps({"error": f"Unable to read PDF file: {exc}"}))
        sys.exit(1)

    has_embedded_text = any(p.strip() for p in pages_text)
    used_ocr = False
    ocr_backend = None
    ocr_unavailable = False
    raw = {}
    template_matched = False
    extra_note = None

    if has_embedded_text:
        try:
            result = extract_data(pdf_path, templates=templates, raise_on_error=True)
            if result:
                raw = result
                template_matched = True
        except NoTemplateFoundError:
            pass
        except InvoiceProcessingError as exc:
            extra_note = f"Template matched but some required fields could not be parsed ({exc}). Please review manually."
    elif not tesseract_binary_available():
        ocr_unavailable = True
    else:
        ocr_pages, ocr_backend = ocr_pages_with_tesseract(pdf_path)
        if any(p.strip() for p in ocr_pages):
            pages_text = ocr_pages
            used_ocr = True
            result = match_templates_on_text(templates, "\n".join(ocr_pages), pdf_path, text_input)
            if result:
                raw = result
                template_matched = True

    mapped = map_result(
        raw,
        template_matched=template_matched,
        pages_text=pages_text,
        used_ocr=used_ocr,
        ocr_backend=ocr_backend,
        ocr_unavailable=ocr_unavailable,
        extra_note=extra_note,
    )
    print(json.dumps(mapped, default=str))


if __name__ == "__main__":
    main()
