const TOLERANCE = 0.02;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function runChecks(data, sessionInvoices, currentId) {
  const warnings = [];
  const { vendor, invoice, lineItems, financial } = data;

  if (!vendor.name?.value || vendor.name.status === 'Missing') {
    warnings.push({ id: 'w1', text: 'Vendor name could not be identified.' });
  } else if (vendor.name.status === 'Uncertain') {
    warnings.push({ id: 'w1u', text: `Vendor name is uncertain: "${vendor.name.value}". Please verify against the original document.` });
  }

  if (!invoice.invoiceNumber?.value || invoice.invoiceNumber.status === 'Missing') {
    warnings.push({ id: 'w2', text: 'Invoice number is missing.' });
  } else if (invoice.invoiceNumber.status === 'Uncertain') {
    warnings.push({ id: 'w2u', text: `Invoice number is uncertain: "${invoice.invoiceNumber.value}".` });
  }

  if (!invoice.invoiceDate?.value || invoice.invoiceDate.status === 'Missing') {
    warnings.push({ id: 'w3', text: 'Invoice date is missing.' });
  } else if (invoice.invoiceDate.status === 'Uncertain') {
    warnings.push({ id: 'w3u', text: `Invoice date is uncertain: "${invoice.invoiceDate.value}".` });
  }

  if (financial.grandTotal?.value == null || financial.grandTotal.status === 'Missing') {
    warnings.push({ id: 'w4', text: 'Grand total is missing.' });
  } else if (financial.grandTotal.status === 'Uncertain') {
    warnings.push({ id: 'w4u', text: `Grand total is uncertain: "${financial.grandTotal.value}".` });
  }

  const uncertainFields = [];
  const checkUncertain = (label, field) => {
    if (field?.status === 'Uncertain') uncertainFields.push(label);
  };
  checkUncertain('Vendor Name', vendor.name);
  checkUncertain('Invoice Number', invoice.invoiceNumber);
  checkUncertain('Invoice Date', invoice.invoiceDate);
  checkUncertain('Grand Total', financial.grandTotal);
  if (uncertainFields.length > 0) {
    warnings.push({
      id: 'w5',
      text: `The following fields were marked uncertain and need manual verification: ${uncertainFields.join(', ')}.`,
    });
  }

  const allLineTotals = lineItems.map((l) => l.lineTotal);
  const hasAllLineTotals = allLineTotals.length > 0 && allLineTotals.every((t) => t != null);
  if (hasAllLineTotals && financial.subtotal?.value != null) {
    const sumOfLines = round2(allLineTotals.reduce((acc, t) => acc + t, 0));
    const stated = round2(financial.subtotal.value);
    if (Math.abs(sumOfLines - stated) > TOLERANCE) {
      warnings.push({
        id: 'w6',
        text: `Line item totals sum to ${sumOfLines}, but the stated subtotal is ${stated}. There may be a calculation error or missing line items.`,
      });
    }
  }

  const sub = financial.subtotal?.value;
  const tax = financial.tax?.value ?? 0;
  const disc = financial.discount?.value ?? 0;
  const ship = financial.shipping?.value ?? 0;
  const grand = financial.grandTotal?.value;
  if (sub != null && grand != null) {
    const calculated = round2(sub + tax + ship - disc);
    if (Math.abs(calculated - round2(grand)) > TOLERANCE) {
      warnings.push({
        id: 'w7',
        text: `The grand total (${grand}) does not match the calculated total from available components: subtotal ${sub} + tax ${tax} + shipping ${ship} − discount ${disc} = ${calculated}.`,
      });
    }
  }

  const invDate = invoice.invoiceDate?.value;
  const dueDate = invoice.dueDate?.value;
  if (invDate && dueDate) {
    const id = new Date(invDate);
    const dd = new Date(dueDate);
    if (!Number.isNaN(id.getTime()) && !Number.isNaN(dd.getTime()) && dd < id) {
      warnings.push({
        id: 'w8',
        text: `Due date (${dueDate}) is before invoice date (${invDate}). This is likely an error.`,
      });
    }
  }

  if (invoice.invoiceNumber?.value && vendor.name?.value) {
    const normName = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
    const thisNum = invoice.invoiceNumber.value.trim().toUpperCase();
    const thisName = normName(vendor.name.value);
    const thisTotal = financial.grandTotal?.value;

    for (const prev of sessionInvoices) {
      if (prev.id === currentId) continue;
      const prevNum = prev.data.invoice.invoiceNumber?.value?.trim().toUpperCase();
      const prevName = normName(prev.data.vendor.name?.value ?? '');
      const prevTotal = prev.data.financial.grandTotal?.value;

      if (prevNum === thisNum && prevName === thisName) {
        const amountMatch = prevTotal != null && thisTotal != null && Math.abs(prevTotal - thisTotal) <= TOLERANCE;
        warnings.push({
          id: amountMatch ? 'dup-exact' : 'dup-mismatch',
          isDuplicate: true,
          text: amountMatch
            ? `DUPLICATE DETECTED: Invoice number "${thisNum}" from "${vendor.name.value}" was already uploaded this session (filename: ${prev.filename}). The invoice total matches exactly (${thisTotal}). This may indicate a duplicate payment risk.`
            : `POSSIBLE DUPLICATE: Invoice number "${thisNum}" from "${vendor.name.value}" matches a previously uploaded invoice (${prev.filename}), but the totals differ (this: ${thisTotal}, previous: ${prevTotal}). This may be an amended invoice or a data error.`,
        });
      }
    }
  }

  const uncertainLines = lineItems.filter((l) => l.status === 'Uncertain' || l.status === 'Missing');
  if (uncertainLines.length > 0) {
    warnings.push({
      id: 'w-line',
      text: `${uncertainLines.length} line item(s) could not be read clearly and may be incomplete.`,
    });
  }

  if (data._meta?.ocrUnavailable) {
    warnings.push({
      id: 'w-ocr-missing',
      text: 'This PDF appears to be a scanned document with no selectable text, and local Tesseract OCR is not installed. Please install Tesseract or enter the fields manually.',
    });
  } else if (data._meta && data._meta.templateMatched === false) {
    warnings.push({
      id: 'w-no-template',
      text: 'Invoice layout was not recognized by any invoice2data template. Fields were parsed via local regex fallback and must be reviewed carefully (including missing fields).',
    });
  }

  return warnings;
}

export default function ReviewStatus({ data, sessionInvoices, currentId }) {
  const warnings = runChecks(data, sessionInvoices, currentId);
  const isOk = warnings.length === 0;
  const meta = data._meta;

  return (
    <div className={`status-banner ${isOk ? 'ok' : 'warning'}`}>
      <div className="status-banner-header">
        <div className="status-banner-icon">
          {isOk ? (
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          ) : (
            <svg width="20" height="20" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          )}
        </div>
        <div>
          <div className="status-banner-title">
            {isOk ? 'NO OBVIOUS ISSUE DETECTED' : 'NEEDS HUMAN REVIEW'}
          </div>
          <div className="status-banner-desc">
            {isOk
              ? 'All required fields are present and validation checks passed. The invoice is ready for clerk review — it has not been automatically approved.'
              : `${warnings.length} issue${warnings.length !== 1 ? 's' : ''} detected. A clerk must review this invoice before it can be approved.`}
            {meta?.templateName && (
              <span> ({meta.usedOcr ? 'OCR + ' : ''}template: {meta.templateName})</span>
            )}
          </div>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="warnings-list">
          {warnings.map((w) => (
            <div className="warning-item" key={w.id}>
              <div className="warning-item-icon">
                {w.isDuplicate ? (
                  <svg width="16" height="16" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                ) : (
                  <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
              </div>
              <div className="warning-item-text">
                {w.isDuplicate && <span className="dup-badge">DUPLICATE</span>}
                {w.text}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
