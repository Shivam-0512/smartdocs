import { useState } from 'react';

function statusClass(status, verified) {
  if (verified) return 'status-verified';
  if (!status) return '';
  return `status-${status.toLowerCase()}`;
}

function StatusDot({ status, verified }) {
  const cls = verified ? 'verified' : (status || 'missing').toLowerCase();
  return <span className={`status-dot ${cls}`} title={verified ? 'Verified' : status} />;
}

function EditableField({ label, fieldData, onChange, onVerify, verified, fullWidth }) {
  const { value, page, excerpt, status } = fieldData ?? { value: null, page: null, excerpt: null, status: 'Missing' };
  const sc = statusClass(status, verified);

  return (
    <div className="field-group" style={fullWidth ? { gridColumn: '1 / -1' } : {}}>
      <div className="field-label">
        <StatusDot status={status} verified={verified} />
        {label}
        {page != null && (
          <span style={{ marginLeft: 'auto', fontSize: 10, color: 'var(--gray-400)', fontWeight: 400 }}>
            p.{page}
          </span>
        )}
      </div>
      <input
        type="text"
        className={`field-input ${sc}`}
        value={value ?? ''}
        placeholder={status === 'Missing' ? 'Not found in document' : ''}
        onChange={(e) => onChange(e.target.value)}
      />
      {excerpt && (
        <div className="field-excerpt" title={excerpt}>
          <span>Source: </span>"{excerpt}"
        </div>
      )}
      <button
        className={`field-verify-btn${verified ? ' verified' : ''}`}
        onClick={onVerify}
        type="button"
      >
        {verified ? '✓ Verified' : 'Mark verified'}
      </button>
    </div>
  );
}

const FINANCIAL_FIELDS = [
  ['currency', 'Currency', false],
  ['subtotal', 'Subtotal', true],
  ['tax', 'Tax', true],
  ['discount', 'Discount', true],
  ['shipping', 'Shipping / Additional', true],
  ['grandTotal', 'Grand Total', true],
  ['amountDue', 'Amount Due', true],
];

export default function InvoiceDetails({ data, onChange }) {
  const [verified, setVerified] = useState({});

  function toggleVerify(key) {
    setVerified((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function updateField(section, key, newValue) {
    onChange({
      ...data,
      [section]: {
        ...data[section],
        [key]: { ...data[section][key], value: newValue },
      },
    });
  }

  function updateLineItem(index, key, newValue) {
    const items = [...data.lineItems];
    items[index] = { ...items[index], [key]: newValue };
    onChange({ ...data, lineItems: items });
  }

  function updateFinancial(key, newValue) {
    const parsed = newValue === '' ? null : parseFloat(newValue);
    onChange({
      ...data,
      financial: {
        ...data.financial,
        [key]: { ...data.financial[key], value: Number.isNaN(parsed) ? null : parsed },
      },
    });
  }

  const { vendor, invoice, lineItems, financial } = data;

  return (
    <div className="details-panel">
      <div className="section-card">
        <div className="section-header">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
          Vendor Details
        </div>
        <div className="section-body">
          <EditableField
            label="Company Name" fieldData={vendor.name}
            onChange={(v) => updateField('vendor', 'name', v)}
            onVerify={() => toggleVerify('vendor.name')} verified={verified['vendor.name']}
          />
          <EditableField
            label="Phone" fieldData={vendor.phone}
            onChange={(v) => updateField('vendor', 'phone', v)}
            onVerify={() => toggleVerify('vendor.phone')} verified={verified['vendor.phone']}
          />
          <EditableField
            label="Email" fieldData={vendor.email}
            onChange={(v) => updateField('vendor', 'email', v)}
            onVerify={() => toggleVerify('vendor.email')} verified={verified['vendor.email']}
          />
          <EditableField
            label="Address" fieldData={vendor.address}
            onChange={(v) => updateField('vendor', 'address', v)}
            onVerify={() => toggleVerify('vendor.address')} verified={verified['vendor.address']}
            fullWidth
          />
        </div>
      </div>

      <div className="section-card">
        <div className="section-header">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
          Invoice Details
        </div>
        <div className="section-body">
          <EditableField
            label="Invoice Number" fieldData={invoice.invoiceNumber}
            onChange={(v) => updateField('invoice', 'invoiceNumber', v)}
            onVerify={() => toggleVerify('invoice.invoiceNumber')} verified={verified['invoice.invoiceNumber']}
          />
          <EditableField
            label="PO Number" fieldData={invoice.purchaseOrderNumber}
            onChange={(v) => updateField('invoice', 'purchaseOrderNumber', v)}
            onVerify={() => toggleVerify('invoice.purchaseOrderNumber')} verified={verified['invoice.purchaseOrderNumber']}
          />
          <EditableField
            label="Invoice Date" fieldData={invoice.invoiceDate}
            onChange={(v) => updateField('invoice', 'invoiceDate', v)}
            onVerify={() => toggleVerify('invoice.invoiceDate')} verified={verified['invoice.invoiceDate']}
          />
          <EditableField
            label="Due Date" fieldData={invoice.dueDate}
            onChange={(v) => updateField('invoice', 'dueDate', v)}
            onVerify={() => toggleVerify('invoice.dueDate')} verified={verified['invoice.dueDate']}
          />
          <EditableField
            label="Payment Terms" fieldData={invoice.paymentTerms}
            onChange={(v) => updateField('invoice', 'paymentTerms', v)}
            onVerify={() => toggleVerify('invoice.paymentTerms')} verified={verified['invoice.paymentTerms']}
            fullWidth
          />
        </div>
      </div>

      <div className="section-card">
        <div className="section-header">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 6h16M4 10h16M4 14h16M4 18h16" />
          </svg>
          Line Items
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="line-items-table">
            <thead>
              <tr>
                <th style={{ width: '40%' }}>Description</th>
                <th>Qty</th>
                <th>Unit Price</th>
                <th>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ color: 'var(--gray-400)', fontStyle: 'italic', textAlign: 'center', padding: 20 }}>
                    No line items found in the invoice.
                  </td>
                </tr>
              ) : lineItems.map((item, i) => (
                <tr key={i} className={`row-${(item.status || 'found').toLowerCase()}`}>
                  <td>
                    <input
                      type="text"
                      value={item.description ?? ''}
                      placeholder="—"
                      onChange={(e) => updateLineItem(i, 'description', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      value={item.quantity ?? ''}
                      placeholder="—"
                      style={{ width: 60 }}
                      onChange={(e) => updateLineItem(i, 'quantity', e.target.value === '' ? null : parseFloat(e.target.value))}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      value={item.unitPrice ?? ''}
                      placeholder="—"
                      style={{ width: 90 }}
                      onChange={(e) => updateLineItem(i, 'unitPrice', e.target.value === '' ? null : parseFloat(e.target.value))}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      value={item.lineTotal ?? ''}
                      placeholder="—"
                      style={{ width: 90 }}
                      onChange={(e) => updateLineItem(i, 'lineTotal', e.target.value === '' ? null : parseFloat(e.target.value))}
                    />
                  </td>
                  <td>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: item.status === 'Found' ? 'var(--green-light)' : item.status === 'Uncertain' ? 'var(--amber-light)' : 'var(--red-light)',
                        color: item.status === 'Found' ? 'var(--green)' : item.status === 'Uncertain' ? 'var(--amber)' : 'var(--red)',
                      }}
                    >
                      {item.status || 'Unknown'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="section-card">
        <div className="section-header">
          <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          Financial Summary
        </div>
        <div className="financial-grid" style={{ padding: 12 }}>
          {FINANCIAL_FIELDS.map(([key, label, isNumeric]) => {
            const f = financial[key];
            const sc = f?.status === 'Uncertain' ? 'status-uncertain' : f?.status === 'Missing' ? 'status-missing' : '';
            return (
              <div className="financial-row" key={key}>
                <div className="financial-row-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <StatusDot status={f?.status} verified={false} />
                  {label}
                  {f?.page != null && (
                    <span style={{ fontSize: 10, color: 'var(--gray-400)' }}>p.{f.page}</span>
                  )}
                </div>
                <div className="financial-row-value">
                  <input
                    type={isNumeric ? 'number' : 'text'}
                    className={sc}
                    value={f?.value ?? ''}
                    placeholder={f?.status === 'Missing' ? '—' : ''}
                    onChange={(e) => isNumeric ? updateFinancial(key, e.target.value) : updateField('financial', key, e.target.value)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
