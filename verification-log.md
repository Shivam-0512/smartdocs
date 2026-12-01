# Verification Log – Invoice Reader (Local `invoice2data` + Tesseract OCR)

> All tests below were executed directly against the local Python extractor (`server/extract.py`) and the Express HTTP endpoint (`POST /api/extract`) using the synthetic PDFs in `test-invoices/`. No external AI or cloud OCR APIs were used.

---

## Environment Verified

- **Python:** 3.12.10
- **invoice2data:** `1.0.2` (editable install from `vendor/invoice2data-master`)
- **pypdfium2:** `4.30.0`
- **Tesseract CLI:** `tesseract v5.4.0.20240606` (found at `C:\Program Files\Tesseract-OCR\tesseract.exe`)
- **Node.js:** `v22.14.0`
- **Frontend build (`vite build`):** Passed (`35 modules transformed`, 0 errors)

---

## Test Results (`POST /api/extract`)

### 1. Clean Digital Invoice (`01_clean_full_invoice.pdf`)
- **Template matched:** `uk.northgate-supplies.yml`
- **HTTP Status:** `200`
- **Expected:** Vendor `Northgate Supplies Ltd`, Invoice `INV-2024-00847`, Date `2024-03-20`, Due `2024-04-19`, 4 line items, Subtotal `457.46`, Tax `91.49`, Discount `15.0`, Shipping `8.5`, Grand Total `542.45`
- **Actual extracted:** Vendor `Northgate Supplies Ltd`, Invoice `INV-2024-00847`, Date `2024-03-20`, Due `2024-04-19`, 4 line items, Subtotal `457.46`, Tax `91.49`, Grand Total `542.45`, page numbers & source excerpts populated.
- **Notes / Issues:** All required fields `Found`; financial arithmetic matches (`457.46 + 91.49 + 8.50 - 15.00 = 542.45`).

### 2. Scanned-Style Digital Invoice (`02_scanned_style_invoice.pdf`)
- **Template matched:** `uk.meridian-cleaning.yml`
- **HTTP Status:** `200`
- **Expected:** Vendor `Meridian Cleaning Services`, Invoice `MCL-9203`, Date `2024-02-05`, Due `2024-03-06`, 3 line items, Subtotal `1817.60`, Tax `363.52`, Grand Total `2181.12`
- **Actual extracted:** Vendor `Meridian Cleaning Services`, Invoice `MCL-9203`, Date `2024-02-05` (fixed after anchoring `(?m)^Date:` in template), Due `2024-03-06`, 3 line items, Subtotal `1817.6`, Tax `363.52`, Grand Total `2181.12`.
- **Notes / Issues:** Initial run returned `date: null` because `Date:` also matched `Due Date:`; resolved by anchoring `(?m)^Date:`.

### 3. Unknown / Difficult Invoice Layout (`03_difficult_scan_invoice.pdf`)
- **Template matched:** `false` (`extractionMethod: "regex-fallback"`)
- **HTTP Status:** `200`
- **Expected:** Layout not recognized by any template; fallback parser attempts partial extraction, marks fields `Uncertain`, and flags `NEEDS HUMAN REVIEW`.
- **Actual extracted:** Vendor `Triton Consulting Services` (`Uncertain`), Invoice `TCS/INV/2024/0391` (`Uncertain`), Date `2024-01-12` (`Uncertain`), Due `2024-02-11` (`Uncertain`), `0` line items, Subtotal `2495.0`, Tax `499.0`, Grand Total `2994.0` (`Uncertain`), `vendor.address` & `vendor.phone` `Missing`.
- **Notes / Issues:** `ReviewStatus.jsx` displays `NEEDS HUMAN REVIEW` with explicit warning that no `invoice2data` template matched this layout and fallback fields must be verified manually.

### 4. Missing Due Date (`04_missing_due_date.pdf`)
- **Template matched:** `uk.apex-print.yml`
- **HTTP Status:** `200`
- **Expected:** `dueDate` is `null` (`Missing`); other fields & 3 line items extracted.
- **Actual extracted:** Vendor `Apex Print & Design`, Invoice `APD-2024-1152`, Date `2024-04-08`, Due Date `null` (`Missing`), 3 line items, Subtotal `1685.0`, Tax `337.0`, Grand Total `2022.0`.
- **Notes / Issues:** Correctly preserves `null` without inventing a due date from the "14 days" payment terms.

### 5. Incorrect Financial Totals (`05_incorrect_totals.pdf`)
- **Template matched:** `uk.greenfield-catering.yml`
- **HTTP Status:** `200`
- **Expected:** Line items sum to `515.00` (`180 + 240 + 95`), while stated Subtotal is `620.00` and Grand Total is `744.00`.
- **Actual extracted:** 3 line items (`180`, `240`, `95`), Subtotal `620.0`, Tax `124.0`, Grand Total `744.0`.
- **Notes / Issues:** Extractor preserves stated PDF figures without silently correcting them; `ReviewStatus.jsx` flags the mismatch (`Line item totals sum to 515, but the stated subtotal is 620`) and sets status to `NEEDS HUMAN REVIEW`.

### 6a & 6b. Duplicate Pair (`06a_duplicate_original.pdf` & `06b_duplicate_resubmit.pdf`)
- **Template matched:** `uk.fasttrack-couriers.yml`
- **HTTP Status:** `200` for both
- **Actual extracted (both):** Vendor `Fasttrack Couriers Ltd`, Invoice `FTC-2024-00512`, Date `2024-03-01`, Due `2024-03-31`, 3 line items, Subtotal `600.0`, Tax `120.0`, Grand Total `720.0`.
- **Notes / Issues:** Uploading `06b` after `06a` in the same browser session triggers the `DUPLICATE DETECTED` warning in `ReviewStatus.jsx`, referencing `06a_duplicate_original.pdf`.

### 7. True Image-Only Scanned PDF (`07_scanned_image_invoice.pdf`)
- **Embedded text layer:** `0` characters (rasterized at 250 DPI via `pypdfium2` + Pillow)
- **Extraction method:** `invoice2data-template (tesseract-ocr)` (`usedOcr: true`, `templateMatched: true`, `templateName: "uk.meridian-cleaning.yml"`)
- **HTTP Status:** `200`
- **Actual extracted:** Vendor `Meridian Cleaning Services`, Invoice `MCL-9203`, Date `2024-02-05`, Due `2024-03-06`, 3 line items, Subtotal `1817.6`, Tax `363.52`, Grand Total `2181.12`.
- **Notes / Issues:**
  - `tesseract` rendered `'MERIDIAN'` as `'MERTDIAN'` and omitted the address line on OCR.
  - Because `invoice2data`'s built-in `tesseract` module requires ImageMagick (`magick`) + Poppler (`pdftotext`) and Windows `System32\convert.exe` conflicts with `convert`, `extract.py` renders pages via `pypdfium2` and runs the local `tesseract` CLI directly when those extra CLIs are absent, then runs `invoice2data` template matching on the OCR text.
  - Note: `uk.meridian-cleaning.yml` logs a minor `partner_address` regex warning on stderr when the address line is omitted by OCR, while still extracting all required fields and line items cleanly.

### 8. Invalid File & Temp File Cleanup
- **Invalid PDF (`fake.pdf` with non-PDF bytes):** Returned HTTP `400` with `{"error": "Invalid PDF file."}` before spawning Python.
- **Temp file cleanup:** Checked `os.tmpdir()` after all HTTP test runs; `0` `invoice-*.pdf` temporary files remained.
