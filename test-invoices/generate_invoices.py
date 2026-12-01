import os
from typing import Any
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT_DIR, exist_ok=True)

styles = getSampleStyleSheet()
BLUE = colors.HexColor("#2563eb")
DARK = colors.HexColor("#1f2937")
GRAY = colors.HexColor("#6b7280")
LIGHT = colors.HexColor("#f3f4f6")


def header_style():
    return ParagraphStyle("H", parent=styles["Normal"], fontSize=22, textColor=BLUE,
                          fontName="Helvetica-Bold", spaceAfter=2)


def label_style():
    return ParagraphStyle("L", parent=styles["Normal"], fontSize=8, textColor=GRAY,
                          fontName="Helvetica-Bold")


def value_style():
    return ParagraphStyle("V", parent=styles["Normal"], fontSize=9, textColor=DARK,
                          fontName="Helvetica")


def right_style():
    return ParagraphStyle("R", parent=styles["Normal"], fontSize=9, textColor=DARK,
                          fontName="Helvetica", alignment=TA_RIGHT)


def build_pdf(path, elements):
    doc = SimpleDocTemplate(path, pagesize=A4,
                            leftMargin=20 * mm, rightMargin=20 * mm,
                            topMargin=20 * mm, bottomMargin=20 * mm)
    doc.build(elements)
    print(f"  Created: {os.path.basename(path)}")


def two_col(left_items, right_items):
    left = [Paragraph(t, s) for t, s in left_items]
    right = [Paragraph(t, s) for t, s in right_items]
    max_rows = max(len(left), len(right))
    while len(left) < max_rows:
        left.append(Paragraph("", value_style()))
    while len(right) < max_rows:
        right.append(Paragraph("", value_style()))
    t = Table([[l, r] for l, r in zip(left, right)], colWidths=[85 * mm, 85 * mm])
    t.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ]))
    return t


def line_items_table(items, currency="GBP"):
    sym = "£" if currency == "GBP" else "€" if currency == "EUR" else "$"
    data = [["Description", "Qty", "Unit Price", "Total"]]
    for desc, qty, unit, total in items:
        q = str(qty) if qty is not None else "—"
        u = f"{sym}{unit:,.2f}" if unit is not None else "—"
        tt = f"{sym}{total:,.2f}" if total is not None else "—"
        data.append([desc or "—", q, u, tt])
    t = Table(data, colWidths=[100 * mm, 20 * mm, 30 * mm, 30 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BLUE),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
        ("GRID", (0, 0), (-1, -1), 0.3, colors.HexColor("#e5e7eb")),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def totals_table(rows, currency="GBP"):
    sym = "£" if currency == "GBP" else "€" if currency == "EUR" else "$"
    data = []
    for label, amount, bold in rows:
        amt = f"{sym}{amount:,.2f}" if amount is not None else "—"
        fn = "Helvetica-Bold" if bold else "Helvetica"
        fs = 10 if bold else 9
        data.append([
            Paragraph(label, ParagraphStyle("TL", parent=styles["Normal"], fontSize=fs, fontName=fn, alignment=TA_RIGHT)),
            Paragraph(amt, ParagraphStyle("TR", parent=styles["Normal"], fontSize=fs, fontName=fn, alignment=TA_RIGHT)),
        ])
    t = Table(data, colWidths=[120 * mm, 50 * mm])
    t.setStyle(TableStyle([
        ("LINEABOVE", (0, -1), (-1, -1), 1, DARK),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
    ]))
    return t


def invoice_01():
    el = [
        two_col(
            [("NORTHGATE SUPPLIES LTD", header_style()),
             ("14 Commerce Street, Birmingham, B2 4QR", value_style()),
             ("billing@northgatesupplies.co.uk", value_style()),
             ("+44 121 555 0192", value_style())],
            [("INVOICE", ParagraphStyle("INV", parent=styles["Normal"], fontSize=28,
                                       textColor=BLUE, fontName="Helvetica-Bold", alignment=TA_RIGHT)),
             ("Invoice No: INV-2024-00847", right_style()),
             ("PO Number: PO-CC-20240318", right_style()),
             ("Invoice Date: 20 March 2024", right_style()),
             ("Due Date: 19 April 2024", right_style()),
             ("Payment Terms: Net 30", right_style())],
        ),
        Spacer(1, 6 * mm),
        Paragraph("BILL TO", label_style()),
        Paragraph("Riverside City Council, Finance Department", value_style()),
        Paragraph("Town Hall, 1 Council Square, Riverside, RS1 2AB", value_style()),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=0.5, color=GRAY),
        Spacer(1, 4 * mm),
        line_items_table([
            ("Office Paper A4 (box of 5 reams)", 10, 18.50, 185.00),
            ("Printer Ink Cartridges – Black XL", 6, 22.75, 136.50),
            ("Stapler – Heavy Duty", 4, 14.99, 59.96),
            ("Whiteboard Markers (pack of 12)", 8, 9.50, 76.00),
        ]),
        Spacer(1, 4 * mm),
        totals_table([
            ("Subtotal", 457.46, False),
            ("VAT (20%)", 91.49, False),
            ("Discount", -15.00, False),
            ("Shipping", 8.50, False),
            ("AMOUNT DUE", 542.45, True),
        ]),
        Spacer(1, 6 * mm),
        Paragraph("Payment method: BACS. Sort code: 20-14-53. Account: 71234567.", value_style()),
        Paragraph("Currency: GBP", value_style()),
    ]
    build_pdf(os.path.join(OUT_DIR, "01_clean_full_invoice.pdf"), el)


def invoice_02():
    aged = ParagraphStyle("Aged", parent=styles["Normal"], fontSize=10,
                          textColor=colors.HexColor("#2a2a2a"), fontName="Courier")
    aged_big = ParagraphStyle("AgedBig", parent=aged, fontName="Courier-Bold", fontSize=16)

    el: list[Any] = [
        Paragraph("MERIDIAN CLEANING SERVICES", aged_big),
        Paragraph("22 Birch Lane, Manchester, M14 7PP", aged),
        Paragraph("Tel: 0161-555-0834   Email: accounts@meridianclean.com", aged),
        Spacer(1, 8 * mm),
        Paragraph("INVOICE", ParagraphStyle("INV2", parent=aged, fontSize=20, fontName="Courier-Bold")),
        Spacer(1, 4 * mm),
    ]

    info = [
        ["Invoice Number:", "MCL-9203"],
        ["Date:", "5 February 2024"],
        ["Due Date:", "6 March 2024"],
        ["PO Reference:", "PO-CC-20240205"],
        ["Payment Terms:", "30 days"],
    ]
    for row in info:
        t = Table([row], colWidths=[60 * mm, 110 * mm])
        t.setStyle(TableStyle([
            ("FONTNAME", (0, 0), (0, 0), "Courier-Bold"),
            ("FONTNAME", (1, 0), (1, 0), "Courier"),
            ("FONTSIZE", (0, 0), (-1, -1), 10),
            ("LEFTPADDING", (0, 0), (-1, -1), 0),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ]))
        el.append(t)

    el.extend([
        Spacer(1, 6 * mm),
        Paragraph("Bill To: Riverside City Council, Civic Centre, Riverside RS1 5TR", aged),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=1, color=colors.black),
        Spacer(1, 2 * mm),
        line_items_table([
            ("Weekly office cleaning – January 2024 (4 weeks)", 4, 320.00, 1280.00),
            ("Specialist carpet cleaning – Council chamber", 1, 450.00, 450.00),
            ("Cleaning supplies and materials", 1, 87.60, 87.60),
        ]),
        Spacer(1, 4 * mm),
        totals_table([
            ("Subtotal", 1817.60, False),
            ("VAT @ 20%", 363.52, False),
            ("TOTAL DUE", 2181.12, True),
        ]),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=1, color=colors.black),
        Paragraph("BACS details: NatWest, Sort: 60-00-01, Acc: 31456789", aged),
        Paragraph("Currency: GBP", aged),
    ])
    build_pdf(os.path.join(OUT_DIR, "02_scanned_style_invoice.pdf"), el)


def invoice_03():
    tiny = ParagraphStyle("tiny", parent=styles["Normal"], fontSize=7,
                          textColor=colors.HexColor("#555"), fontName="Helvetica")
    small = ParagraphStyle("sm", parent=styles["Normal"], fontSize=8, fontName="Helvetica")
    rows = [
        ["IT Strategy Consultancy (Jan)", "3", "£425", "£1275"],
        ["Network Audit", "1", "£600", "£600"],
        ["Report preparation & documentation", "2", "£310", "£620"],
        ["[illegible item]", "?", "£???", "£???"],
    ]
    t = Table([["Description", "Qty", "Rate", "Total"]] + rows,
              colWidths=[90 * mm, 15 * mm, 25 * mm, 25 * mm])
    t.setStyle(TableStyle([
        ("FONTSIZE", (0, 0), (-1, -1), 7),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
        ("LEFTPADDING", (0, 0), (-1, -1), 3),
    ]))
    el = [
        Paragraph("INVOICE DOCUMENT", ParagraphStyle("H3", parent=styles["Normal"],
                                                     fontSize=10, fontName="Helvetica-Bold")),
        Spacer(1, 2 * mm),
        Paragraph("Ref: TCS/INV/2024/0391  |  Dt: 12-01-2024  |  Due: 11-02-24  |  Terms: N30  |  PO: n/a", tiny),
        Spacer(1, 2 * mm),
        Paragraph("From: Triton Consulting Services,7a Elm Pk,Leeds,LS6 2FT,uk|info@tritonconsulting.co.uk|07700900156", tiny),
        Paragraph("To: Riverside City Council Finance Dept,Town Hall,RS1 2AB", tiny),
        Spacer(1, 4 * mm),
        Paragraph("SERVICES RENDERED", ParagraphStyle("SM_BOLD", parent=small, fontName="Helvetica-Bold")),
        Spacer(1, 2 * mm),
        t,
        Spacer(1, 2 * mm),
        Paragraph("Sub £2495 | VAT 20% £499 | TOTAL £2994 (note: one line item unclear)", tiny),
        Spacer(1, 2 * mm),
        Paragraph("Bank: HSBC  Sort: 40-02-50  Acc: 61234567  Currency: GBP", tiny),
    ]
    build_pdf(os.path.join(OUT_DIR, "03_difficult_scan_invoice.pdf"), el)


def invoice_04():
    el = [
        two_col(
            [("APEX PRINT & DESIGN", header_style()),
             ("6 Studio Court, Bristol, BS1 4NP", value_style()),
             ("hello@apexprintdesign.co.uk", value_style()),
             ("0117 555 0271", value_style())],
            [("INVOICE", ParagraphStyle("INV4", parent=styles["Normal"], fontSize=28,
                                       textColor=BLUE, fontName="Helvetica-Bold", alignment=TA_RIGHT)),
             ("Invoice No: APD-2024-1152", right_style()),
             ("Invoice Date: 8 April 2024", right_style()),
             ("Payment Terms: 14 days", right_style())],
        ),
        Spacer(1, 6 * mm),
        Paragraph("BILL TO", label_style()),
        Paragraph("Riverside City Council – Communications Team", value_style()),
        Paragraph("Town Hall, Riverside RS1 2AB", value_style()),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=0.5, color=GRAY),
        Spacer(1, 4 * mm),
        line_items_table([
            ("Annual Report design & layout (100 pages)", 1, 1200.00, 1200.00),
            ("Print-ready artwork preparation", 1, 350.00, 350.00),
            ("Stock photography licence", 3, 45.00, 135.00),
        ]),
        Spacer(1, 4 * mm),
        totals_table([
            ("Subtotal", 1685.00, False),
            ("VAT (20%)", 337.00, False),
            ("TOTAL DUE", 2022.00, True),
        ]),
        Spacer(1, 6 * mm),
        Paragraph("BACS: Barclays | Sort: 20-00-00 | Account: 83456789 | Currency: GBP", value_style()),
        Spacer(1, 4 * mm),
        Paragraph("Note: Payment due within 14 days of invoice date. Due date not printed in error.",
                  ParagraphStyle("note", parent=styles["Normal"], fontSize=8, textColor=GRAY, fontName="Helvetica-Oblique")),
    ]
    build_pdf(os.path.join(OUT_DIR, "04_missing_due_date.pdf"), el)


def invoice_05():
    el = [
        two_col(
            [("GREENFIELD CATERING CO.", header_style()),
             ("45 Market Square, Norwich, NR1 3LG", value_style()),
             ("invoices@greenfieldcatering.com", value_style()),
             ("01603 555 0045", value_style())],
            [("INVOICE", ParagraphStyle("INV5", parent=styles["Normal"], fontSize=28,
                                       textColor=BLUE, fontName="Helvetica-Bold", alignment=TA_RIGHT)),
             ("Invoice No: GFC-2024-0219", right_style()),
             ("PO Number: PO-CC-20240214", right_style()),
             ("Invoice Date: 14 February 2024", right_style()),
             ("Due Date: 15 March 2024", right_style()),
             ("Payment Terms: Net 30", right_style())],
        ),
        Spacer(1, 6 * mm),
        Paragraph("BILL TO", label_style()),
        Paragraph("Riverside City Council – Events Team", value_style()),
        Paragraph("Town Hall, Riverside RS1 2AB", value_style()),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=0.5, color=GRAY),
        Spacer(1, 4 * mm),
        line_items_table([
            ("Buffet catering – Council meeting (30 people)", 30, 6.00, 180.00),
            ("Hot drinks service – morning & afternoon", 2, 120.00, 240.00),
            ("Disposable tableware pack", 1, 95.00, 95.00),
        ]),
        Spacer(1, 4 * mm),
        # Deliberate £105 subtotal discrepancy (line items sum to 515.00) to test math validation.
        totals_table([
            ("Subtotal", 620.00, False),
            ("VAT (20%)", 124.00, False),
            ("TOTAL DUE", 744.00, True),
        ]),
        Spacer(1, 6 * mm),
        Paragraph("BACS: Lloyds | Sort: 30-98-00 | Account: 44512345 | Currency: GBP", value_style()),
    ]
    build_pdf(os.path.join(OUT_DIR, "05_incorrect_totals.pdf"), el)


def _courier_invoice(filename, accent_color, resubmission_note=False):
    el: list[Any] = [
        two_col(
            [("FASTTRACK COURIERS LTD", header_style()),
             ("Unit 7, Parkway Industrial Estate, Sheffield, S9 3WQ", value_style()),
             ("billing@fasttrackcouriers.co.uk", value_style()),
             ("0114 555 0088", value_style())],
            [("INVOICE", ParagraphStyle("INV6", parent=styles["Normal"], fontSize=28,
                                       textColor=accent_color, fontName="Helvetica-Bold", alignment=TA_RIGHT)),
             ("Invoice No: FTC-2024-00512", right_style()),
             ("PO Number: PO-CC-20240301", right_style()),
             ("Invoice Date: 1 March 2024", right_style()),
             ("Due Date: 31 March 2024", right_style()),
             ("Payment Terms: Net 30", right_style())],
        ),
        Spacer(1, 6 * mm),
        Paragraph("BILL TO", label_style()),
        Paragraph("Riverside City Council – Post Room", value_style()),
        Paragraph("Town Hall, Riverside RS1 2AB", value_style()),
        Spacer(1, 6 * mm),
        HRFlowable(width="100%", thickness=0.5, color=GRAY),
        Spacer(1, 4 * mm),
        line_items_table([
            ("Same-day courier deliveries – March 2024", 15, 18.00, 270.00),
            ("Next-day tracked parcels", 32, 7.50, 240.00),
            ("International express document", 2, 45.00, 90.00),
        ]),
        Spacer(1, 4 * mm),
        totals_table([
            ("Subtotal", 600.00, False),
            ("VAT (20%)", 120.00, False),
            ("TOTAL DUE", 720.00, True),
        ]),
        Spacer(1, 6 * mm),
        Paragraph("BACS: Halifax | Sort: 11-00-01 | Account: 90123456 | Currency: GBP", value_style()),
    ]
    if resubmission_note:
        el.extend([
            Spacer(1, 4 * mm),
            Paragraph("(This invoice is a re-submission of FTC-2024-00512 for your records.)",
                      ParagraphStyle("note2", parent=styles["Normal"], fontSize=8,
                                     textColor=accent_color, fontName="Helvetica-Oblique")),
        ])
    build_pdf(os.path.join(OUT_DIR, filename), el)


if __name__ == "__main__":
    print("Generating test invoices...")
    invoice_01()
    invoice_02()
    invoice_03()
    invoice_04()
    invoice_05()
    _courier_invoice("06a_duplicate_original.pdf", BLUE)
    _courier_invoice("06b_duplicate_resubmit.pdf", colors.HexColor("#dc2626"), resubmission_note=True)

    # Rasterize invoice 02 into an image-only PDF (zero embedded text) to test Tesseract OCR.
    try:
        import pypdfium2 as pdfium
        src = os.path.join(OUT_DIR, "02_scanned_style_invoice.pdf")
        dst = os.path.join(OUT_DIR, "07_scanned_image_invoice.pdf")
        doc = pdfium.PdfDocument(src)
        imgs = []
        for page in doc:
            imgs.append(page.render(scale=250 / 72).to_pil().convert("RGB"))
            page.close()
        doc.close()
        imgs[0].save(dst, "PDF", resolution=250.0, save_all=True, append_images=imgs[1:])
        print("  Created: 07_scanned_image_invoice.pdf (image-only OCR test)")
    except Exception as exc:
        print(f"  Skipped 07_scanned_image_invoice.pdf: {exc}")

    print("Done.")
