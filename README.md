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

An AI coding assistant was used during development to:
- Scaffold the initial React frontend and Express backend
- Replace the earlier Gemini integration with the local `invoice2data` Python bridge (`server/extractor.js`, `server/extract.py`)
- Author the YAML templates in `server/invoice_templates/` and update the verification suite

**Issues caught and corrected during testing:**
- Initial `invoice2data` templates used double-quoted YAML strings, which failed `PyYAML` parsing on regex backslashes; switched to single-quoted YAML regex strings and `parser: lines` under `fields:`.
- `invoice2data`'s built-in `tesseract` module checks `shutil.which("convert")`, which falsely matches Windows' `C:\Windows\System32\convert.exe` utility and also requires `pdftotext`. In `server/extract.py`, added an explicit check avoiding `System32\convert.exe` and implemented page rendering via `pypdfium2` + direct `tesseract` CLI invocation when `pdftotext`/ImageMagick are absent on Windows.
- In `uk.meridian-cleaning.yml`, an unanchored `Date:` regex returned `null` because `Due Date:` also matched; anchored to `(?m)^Date:` and verified extraction returned `2024-02-05`.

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
