# Invoice Reader: Shivam Kushwaha

## The problem, in my words

Riverside City Council's accounts team manually reads supplier invoices (PDFs and scans) and re-keys the information into their payment system. This creates a slow, error-prone workflow with real consequences: missed fields, transposed figures, and in at least one known case, an invoice paid twice.

The fix doesn't need to be complex. The team needs a tool where a clerk can upload an invoice PDF, have structured fields extracted automatically, and then _review and verify_ every detail side-by-side against the original PDF before exporting or acting on it.

---

## Questions I asked (and the answers), and questions I'd still ask

**Questions answered by the brief:**
- What file format? → PDF only (digitally generated and scanned).
- Database needed? → No. Session memory is fine.
- Authentication? → No.
- Extraction approach? → Local template-based extraction using `invoice2data` (no external AI or cloud OCR APIs).
- What constitutes approval? → Never auto-approve. Status is advisory.

**Questions I would still ask the council:**
- Which supplier invoice layouts make up the bulk of your monthly volume so templates can be created for them?
- What fields does your payment system actually require to process a payment?
- Do you receive multi-currency invoices, or is everything GBP?
- What counts as "the same vendor" for duplicate checking — legal entity name, bank account number, or supplier ID?
- Do you have an existing PO register we could cross-reference against extracted PO numbers?

---

## Assumptions I made

1. **No persistence across sessions.** Duplicate checking only covers invoices uploaded in the current browser session.
2. **Template-based extraction, not generative AI.** `invoice2data` extracts fields reliably when a supplier template matches the invoice layout. Unknown layouts fall back to conservative local regex matching and are explicitly flagged `NEEDS HUMAN REVIEW` with all fallback fields marked `Uncertain`.
3. **Scanned PDFs require local Tesseract OCR.** When a PDF has no embedded text layer, the extractor checks whether `tesseract` is installed locally. If `tesseract` is unavailable, the UI clearly warns the clerk instead of silently failing.
4. **GBP is the primary currency** in the synthetic council invoices, though the extractor preserves other currencies when present.
5. **A "duplicate" is normalised vendor name + invoice number match.**
6. **Approval readiness is advisory only.** The rule-based validator flags issues for a human clerk and never automatically approves a payment or claims an invoice was already paid without payment records.
7. **20 MB upload limit** per PDF, with `%PDF-` header verification on the server.

---

## What I built and how to run it

### Tech stack
- **Frontend:** React 18 + Vite
- **Backend:** Node.js + Express (ESM) + `multer` (in-memory upload, temp file cleaned up immediately after extraction)
- **Extraction engine:** Local Python script ([`server/extract.py`](server/extract.py)) calling [`invoice2data`](vendor/invoice2data-master) (`pypdfium2` text extraction + YAML templates + `parser: lines` + local Tesseract OCR fallback + conservative regex fallback)

### Overall Architecture & Data Flow

```mermaid
flowchart TD
    U["Clerk Browser (React + Vite)"] -->|"1. Drop / Select PDF (<= 20 MB)"| UP["PdfUploader.jsx (MIME & size check + Blob URL)"]
    UP -->|"2. Left Pane Preview"| PR["PdfPreview.jsx (iframe PDF viewer)"]
    UP -->|"3. POST /api/extract (multipart/form-data)"| EX["Express API (server/index.js + Multer memoryStorage)"]

    EX -->|"4. Verify %PDF- header bytes"| BR["Python Bridge (server/extractor.js)"]
    BR -->|"5. Write random UUID .pdf to os.tmpdir()"| TMP[("Temp PDF File")]
    BR -->|"6. child_process.spawn (shell: false, UTF-8 env, 60s timeout)"| PY["server/extract.py"]
    TMP -.->|"Always deleted in finally { unlink }"| BR

    PY -->|"7. Read pages via pypdfium2"| TXT{"Embedded text present?"}
    TXT -->|"Yes (Digital PDF)"| I2D["invoice2data.extract_data() (Custom YAML + Built-in Templates)"]
    TXT -->|"No (Scanned / Image PDF)"| TESS_CHK{"Local tesseract on PATH?"}

    TESS_CHK -->|"No"| OCR_MISS["Set _meta.ocrUnavailable = true"]
    TESS_CHK -->|"Yes"| OCR_RUN["Local Tesseract OCR (invoice2data.input.tesseract OR pypdfium2 300 DPI PNG + tesseract CLI)"]
    OCR_RUN -->|"Match templates on OCR text"| I2D

    I2D -->|"Template matched"| MAP["Map to JSON schema (status: Found + page/excerpt evidence)"]
    I2D -->|"NoTemplateFoundError / no match"| FB["Conservative Regex Fallback (FALLBACK_PATTERNS, status: Uncertain)"]
    OCR_MISS --> MAP

    FB --> MAP
    MAP -->|"8. JSON over stdout"| VAL["server/validation.js (Normalise fields, lineItems, _meta)"]
    VAL -->|"9. JSON response"| UI["App.jsx (Session history in memory)"]

    UI --> DET["InvoiceDetails.jsx (Editable fields, colour status, source excerpts, Mark verified)"]
    UI --> REV["ReviewStatus.jsx (9 rule-based checks + session duplicate check)"]
    REV -->|"Passes all checks"| OK["NO OBVIOUS ISSUE DETECTED (Ready for clerk review)"]
    REV -->|"Missing / Uncertain / Math error / Duplicate / Unmatched"| WARN["NEEDS HUMAN REVIEW (Explicit warning reasons)"]
    UI -->|"10. Export"| DL["Download JSON"]
```

**How each stage works:**
1. **Client Upload & Preview (`client/src/components/PdfUploader.jsx`, `PdfPreview.jsx`):** Accepts `.pdf` files up to `20 MB`, generates an in-browser `Blob` URL for the side-by-side `<iframe>` preview, and revokes old `Blob` URLs when files are replaced, removed, or the view unmounts.
2. **Backend Validation (`server/index.js`):** Multer buffers the upload in memory (`memoryStorage`), rejects non-PDF MIME types or oversized files, and verifies the `%PDF-` magic header bytes before spawning Python.
3. **Isolated Python Bridge (`server/extractor.js`):** Writes the PDF buffer to `os.tmpdir()` under a random UUID filename (never user-supplied paths), invokes `python server/extract.py <tempPath>` with `shell: false`, `PYTHONUTF8=1`, and a `60s` timeout, and guarantees temp file deletion inside `finally`.
4. **Local Extraction Cascade (`server/extract.py`):**
   - Extracts text page-by-page using `pypdfium2` to check whether the PDF contains selectable text.
   - **Digital PDFs:** Runs `invoice2data.extract_data(..., raise_on_error=True)` against custom supplier templates in `server/invoice_templates/` first, then `invoice2data`'s bundled templates (including `parser: lines` for line-item tables).
   - **Scanned PDFs:** Checks `shutil.which("tesseract")`. If `tesseract`, `pdftotext`, and ImageMagick (`magick`, excluding Windows `System32\convert.exe`) are available, uses `invoice2data.input.tesseract`; otherwise renders pages to 300 DPI PNGs with `pypdfium2`, runs the local `tesseract` CLI with UTF-8 decoding, and runs `invoice2data` template matching on the OCR text. If Tesseract is missing, sets `_meta.ocrUnavailable = true`.
   - **Unmatched Layouts:** Runs `FALLBACK_PATTERNS` regex extraction for common labels (`Invoice Number`, `Subtotal`, `VAT/GST`, `Total`, email, phone, currency), attaches page/excerpt evidence via `find_evidence`, and marks all fallback values `Uncertain` with `_meta.templateMatched = false`.
5. **Schema Normalisation (`server/validation.js`):** Normalises every field into `{ value, page, excerpt, status }`, validates `lineItems`, and forwards `_meta` flags (`templateMatched`, `templateName`, `extractionMethod`, `usedOcr`, `ocrUnavailable`, `note`).
6. **Human Review & Rule-Based Checks (`client/src/components/InvoiceDetails.jsx`, `ReviewStatus.jsx`):** Renders editable inputs colour-coded by status (`Found`, `Uncertain`, `Missing`, `Verified`), checks required fields, arithmetic consistency (`lineItems` sum vs. `subtotal`, and `subtotal + tax + shipping - discount` vs. `grandTotal` within `±0.02`), date ordering (`dueDate >= invoiceDate`), template/OCR notices, and in-session duplicate detection (normalised vendor name + invoice number). Never automatically approves an invoice.

### Project structure
```
invoice-reader/
├── client/                  React + Vite frontend
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       └── components/
│           ├── PdfUploader.jsx      upload + drag-and-drop
│           ├── PdfPreview.jsx       iframe PDF viewer
│           ├── InvoiceDetails.jsx   editable extracted fields + evidence
│           └── ReviewStatus.jsx     rule-based validation & duplicate warnings
├── server/                  Express API + Python bridge
│   ├── index.js             POST /api/extract (multer + validation)
│   ├── extractor.js         safe child_process.spawn + temp PDF cleanup
│   ├── validation.js        JSON schema normalisation
│   ├── extract.py           invoice2data + Tesseract OCR + regex fallback
│   ├── invoice_templates/   5 custom YAML templates for council suppliers
│   ├── requirements.txt     Python dependencies
│   └── .env.example         PORT / PYTHON_PATH config
├── test-invoices/           8 synthetic PDFs + generator script
├── vendor/invoice2data-master/  Local invoice2data repository (MIT License)
├── verification-log.md
└── README.md
```

### Setup on Windows

**Prerequisites:**
- Node.js 18+
- Python 3.10+
- Optional (for scanned/image-only PDFs): [Tesseract OCR](https://github.com/UB-Mannheim/tesseract/wiki) installed and available on `PATH`

**1. Install Python dependencies (from `invoice-reader/server`):**
```powershell
cd server
pip install -r requirements.txt
```
*(This installs the local package via `-e ../vendor/invoice2data-master`, `pypdfium2`, `pillow`, and `reportlab`.)*

**2. Configure and start the backend (from `invoice-reader/server`):**
```powershell
cd server
copy .env.example .env
npm install
npm run dev
# Server runs on http://localhost:5000
```

**3. Start the frontend (in a new terminal, from `invoice-reader/client`):**
```powershell
cd client
npm install
npm run dev
# App opens at http://localhost:5173
```

No external API keys are required.

### Environment variables (`server/.env`)

| Variable | Default | Description |
|---|---|---|
| `PORT` | `5000` | Backend HTTP port |
| `PYTHON_PATH` | `python` | Python executable to run `server/extract.py` |

---

## How I checked it works

All 8 synthetic PDFs in [`test-invoices/`](test-invoices/) were tested through the running Express endpoint (`POST /api/extract`) and verified against expected outputs (see [`verification-log.md`](verification-log.md) for full details):

| File | Scenario | Result |
|---|---|---|
| `01_clean_full_invoice.pdf` | Clean digital invoice | Template `uk.northgate-supplies.yml` matched; all fields & 4 line items extracted |
| `02_scanned_style_invoice.pdf` | Courier layout | Template `uk.meridian-cleaning.yml` matched; all fields & 3 line items extracted |
| `03_difficult_scan_invoice.pdf` | Unknown / dense layout | No template matched → regex fallback (`Uncertain`), 0 line items, flagged `NEEDS HUMAN REVIEW` |
| `04_missing_due_date.pdf` | Missing due date | Template `uk.apex-print.yml` matched; `dueDate: null` (Missing) |
| `05_incorrect_totals.pdf` | Incorrect subtotal (£620 vs £515) | Template `uk.greenfield-catering.yml` matched; preserved £620 so client validator flags maths mismatch |
| `06a_duplicate_original.pdf` | Original courier invoice | Template `uk.fasttrack-couriers.yml` matched; £720.00 |
| `06b_duplicate_resubmit.pdf` | Duplicate vendor + inv no | Same extracted fields; triggers `DUPLICATE` warning in `ReviewStatus` when uploaded after 06a |
| `07_scanned_image_invoice.pdf` | Image-only PDF (0 embedded text) | Local Tesseract OCR (`tesseract v5.4`) ran -> matched `uk.meridian-cleaning.yml` -> extracted fields + 3 line items |
| `fake.pdf` (invalid bytes) | Non-PDF spoofed mimetype | Rejected with HTTP `400 Invalid PDF file.` |

Temporary PDF files in `os.tmpdir()` were confirmed `0` leftover after all requests.

---

## How I used AI tools

I used AI coding assistants as development support, but the overall architecture, project structure, technical decisions, and application logic were planned and directed by me.

My approach was to first understand the problem, define the application workflow, and create the initial folder structure and required files. I established how the frontend, Express backend, Python extraction script, and `invoice2data` library would communicate.

I used AI primarily to:
- Assist with implementing code according to my existing architecture, file structure, and requirements.
- Analyze the external `invoice2data` repository to understand its architecture, extraction mechanisms, supported parsers, templates, and integration possibilities before deciding how to use it.
- Explore implementation approaches and understand potential technical limitations.
- Help write and improve extraction templates, validation logic, and test cases.

**My development and verification approach:**

I did not blindly accept AI-generated code or proposed architectural changes. Whenever a change involved creating new files, modifying existing modules, changing dependencies, or affecting the application workflow, I reviewed the proposed changes and understood their impact before proceeding.

During development, I personally tested the implementation, reviewed the generated code, checked extraction results, and investigated unexpected behaviour.

Some issues identified and corrected during testing included:

- Incorrect YAML quoting for regular expressions, which caused PyYAML parsing errors. I corrected the template formatting.
- Windows-specific detection issues in `invoice2data`'s built-in Tesseract integration, which incorrectly identified the Windows `convert.exe` utility. I reviewed the underlying implementation and adapted the extraction process using `pypdfium2` and the Tesseract CLI.
- An incorrectly matched date regex in `uk.meridian-cleaning.yml`. I corrected the pattern to anchor it to the invoice date field and verified the extracted result.

Overall, AI accelerated implementation and helped me understand an unfamiliar external codebase, while I retained responsibility for the architecture, technical decisions, integration approach, code review, and final verification.

---

## What I'd do next with more time

1. **Add templates for top council suppliers** and provide a simple template-testing script.
2. **Persist session invoice history** (SQLite or `localStorage`) so duplicate detection survives page reloads.
3. **Install Poppler (`pdftotext`) + ImageMagick** or `ocrmypdf` in deployment environments so `invoice2data`'s native layout-preserving OCR cascade works out of the box without fallback rendering.
4. **CSV / payment-system export** alongside JSON download.
5. **Audit log of clerk edits** comparing raw extracted values against clerk corrections.

---

## Attribution & License

This application uses [`invoice2data`](https://github.com/invoice-x/invoice2data) (vendored in [`vendor/invoice2data-master/`](vendor/invoice2data-master/)), licensed under the **MIT License** (Copyright (c) 2015 Manuel Riel). See [`vendor/invoice2data-master/LICENSE.md`](vendor/invoice2data-master/LICENSE.md).

---

## Demo: <link to a 3–5 minute video>

> Record a short screen capture showing: upload → local `invoice2data` extraction → review panel → scanned OCR invoice → duplicate detection → JSON download.
