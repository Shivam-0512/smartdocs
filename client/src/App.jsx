import { useEffect, useRef, useState } from 'react';
import PdfUploader from './components/PdfUploader.jsx';
import PdfPreview from './components/PdfPreview.jsx';
import InvoiceDetails from './components/InvoiceDetails.jsx';
import ReviewStatus from './components/ReviewStatus.jsx';

let nextId = 0;

export default function App() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentInvoice, setCurrentInvoice] = useState(null);
  const [sessionInvoices, setSessionInvoices] = useState([]);
  const prevObjUrl = useRef(null);

  useEffect(() => () => {
    if (prevObjUrl.current) {
      URL.revokeObjectURL(prevObjUrl.current);
    }
  }, []);

  async function handleExtract(file, objectUrl) {
    setLoading(true);
    setError('');
    setCurrentInvoice(null);

    if (prevObjUrl.current && prevObjUrl.current !== objectUrl) {
      URL.revokeObjectURL(prevObjUrl.current);
    }
    prevObjUrl.current = objectUrl;

    const formData = new FormData();
    formData.append('invoice', file);

    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        body: formData,
      });

      let json;
      try {
        json = await res.json();
      } catch {
        throw new Error('Unable to reach extraction server. Ensure the backend is running.');
      }

      if (!res.ok || !json.success) {
        throw new Error(json.error || `Server error (${res.status})`);
      }

      const id = ++nextId;
      setCurrentInvoice({ id, filename: file.name, objectUrl, data: json.data });
      setSessionInvoices((prev) => [...prev, { id, filename: file.name, data: json.data }]);
    } catch (err) {
      setError(err.message || 'Extraction failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function handleDataChange(newData) {
    if (!currentInvoice) return;
    const updated = { ...currentInvoice, data: newData };
    setCurrentInvoice(updated);
    setSessionInvoices((prev) =>
      prev.map((inv) => (inv.id === updated.id ? { ...inv, data: newData } : inv))
    );
  }

  function handleDownloadJson() {
    if (!currentInvoice) return;
    const blob = new Blob([JSON.stringify(currentInvoice.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${currentInvoice.filename.replace(/\.pdf$/i, '')}_extracted.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleNewInvoice() {
    if (prevObjUrl.current) {
      URL.revokeObjectURL(prevObjUrl.current);
      prevObjUrl.current = null;
    }
    setCurrentInvoice(null);
    setError('');
  }

  return (
    <>
      <header className="app-header">
        <div className="app-header-logo">
          <svg width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <span className="app-header-title">Invoice Reader</span>
          <span className="app-header-subtitle">Template-based invoice extraction</span>
        </div>
        <span className="app-header-pill">City Council</span>
      </header>

      <main className="app-main">
        {!currentInvoice && !loading && (
          <>
            {error && (
              <div className="error-banner" style={{ maxWidth: 640, margin: '0 auto 20px' }}>
                {error}
              </div>
            )}
            <PdfUploader onExtract={handleExtract} loading={loading} />
            {sessionInvoices.length > 0 && (
              <p className="session-counter" style={{ textAlign: 'center', marginTop: 24 }}>
                {sessionInvoices.length} invoice{sessionInvoices.length !== 1 ? 's' : ''} processed this session
              </p>
            )}
          </>
        )}

        {loading && (
          <div className="loading-wrapper">
            <div className="spinner" />
            <div className="loading-text">Extracting invoice data…</div>
            <div className="loading-sub">
              Extracting invoice fields locally using invoice2data. This usually takes a few seconds.
            </div>
          </div>
        )}

        {currentInvoice && !loading && (
          <>
            <div className="review-toolbar">
              <div className="review-toolbar-left">
                <button className="btn-secondary" onClick={handleNewInvoice}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M15 19l-7-7 7-7" />
                  </svg>
                  New Invoice
                </button>
                <span className="session-counter">
                  {sessionInvoices.length} uploaded this session
                </span>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <div className="legend">
                  <div className="legend-item"><span className="status-dot found" /> Found</div>
                  <div className="legend-item"><span className="status-dot uncertain" /> Uncertain</div>
                  <div className="legend-item"><span className="status-dot missing" /> Missing</div>
                  <div className="legend-item"><span className="status-dot verified" /> Verified</div>
                </div>
                <button className="btn-primary" onClick={handleDownloadJson}>
                  <svg width="14" height="14" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download JSON
                </button>
              </div>
            </div>

            <div style={{ marginBottom: 20 }}>
              <ReviewStatus
                data={currentInvoice.data}
                sessionInvoices={sessionInvoices}
                currentId={currentInvoice.id}
              />
            </div>

            <div className="review-layout">
              <PdfPreview objectUrl={currentInvoice.objectUrl} filename={currentInvoice.filename} />
              <InvoiceDetails key={currentInvoice.id} data={currentInvoice.data} onChange={handleDataChange} />
            </div>
          </>
        )}
      </main>
    </>
  );
}
