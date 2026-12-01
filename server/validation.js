const VALID_STATUSES = new Set(['Found', 'Uncertain', 'Missing']);

function normaliseField(raw) {
  if (!raw || typeof raw !== 'object') {
    return { value: null, page: null, excerpt: null, status: 'Missing' };
  }
  return {
    value: raw.value ?? null,
    page: typeof raw.page === 'number' ? raw.page : null,
    excerpt: typeof raw.excerpt === 'string' ? raw.excerpt : null,
    status: VALID_STATUSES.has(raw.status) ? raw.status : 'Uncertain',
  };
}

function normaliseLineItem(raw) {
  if (!raw || typeof raw !== 'object') {
    return { description: null, quantity: null, unitPrice: null, lineTotal: null, status: 'Uncertain' };
  }
  return {
    description: raw.description ?? null,
    quantity: typeof raw.quantity === 'number' ? raw.quantity : null,
    unitPrice: typeof raw.unitPrice === 'number' ? raw.unitPrice : null,
    lineTotal: typeof raw.lineTotal === 'number' ? raw.lineTotal : null,
    status: VALID_STATUSES.has(raw.status) ? raw.status : 'Uncertain',
  };
}

export function validateExtractedInvoice(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Extractor returned data in an unexpected format.');
  }

  const vendor = raw.vendor ?? {};
  const invoice = raw.invoice ?? {};
  const financial = raw.financial ?? {};
  const lineItems = Array.isArray(raw.lineItems) ? raw.lineItems : [];
  const meta = raw._meta && typeof raw._meta === 'object' ? raw._meta : {};

  return {
    vendor: {
      name: normaliseField(vendor.name),
      address: normaliseField(vendor.address),
      email: normaliseField(vendor.email),
      phone: normaliseField(vendor.phone),
    },
    invoice: {
      invoiceNumber: normaliseField(invoice.invoiceNumber),
      purchaseOrderNumber: normaliseField(invoice.purchaseOrderNumber),
      invoiceDate: normaliseField(invoice.invoiceDate),
      dueDate: normaliseField(invoice.dueDate),
      paymentTerms: normaliseField(invoice.paymentTerms),
    },
    lineItems: lineItems.map(normaliseLineItem),
    financial: {
      currency: normaliseField(financial.currency),
      subtotal: normaliseField(financial.subtotal),
      tax: normaliseField(financial.tax),
      discount: normaliseField(financial.discount),
      shipping: normaliseField(financial.shipping),
      grandTotal: normaliseField(financial.grandTotal),
      amountDue: normaliseField(financial.amountDue),
    },
    _meta: {
      templateMatched: Boolean(meta.templateMatched),
      templateName: typeof meta.templateName === 'string' ? meta.templateName : null,
      extractionMethod: typeof meta.extractionMethod === 'string' ? meta.extractionMethod : 'unknown',
      usedOcr: Boolean(meta.usedOcr),
      ocrAvailable: Boolean(meta.ocrAvailable),
      ocrUnavailable: Boolean(meta.ocrUnavailable),
      note: typeof meta.note === 'string' ? meta.note : null,
    },
  };
}
