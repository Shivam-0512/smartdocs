import { useState, useCallback, useRef } from 'react';

const MAX_SIZE = 20 * 1024 * 1024; // 20 MB

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PdfUploader({ onExtract, loading }) {
  const [file, setFile] = useState(null);
  const [objectUrl, setObjectUrl] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  const handleFile = useCallback((f) => {
    setError('');
    if (!f) return;
    if (f.type !== 'application/pdf') {
      setError('Only PDF files are accepted. Please select a valid PDF.');
      return;
    }
    if (f.size > MAX_SIZE) {
      setError(`File is too large (${formatSize(f.size)}). Maximum size is 20 MB.`);
      return;
    }
    // Revoke previous object URL to avoid memory leaks
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const url = URL.createObjectURL(f);
    setFile(f);
    setObjectUrl(url);
  }, [objectUrl]);

  const handleRemove = () => {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    setFile(null);
    setObjectUrl(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    handleFile(f);
  };

  const handleExtract = () => {
    if (file) onExtract(file, objectUrl);
  };

  return (
    <div className="upload-wrapper">
      <div className="upload-heading">
        <h2>Upload Invoice PDF</h2>
        <p>Upload a supplier invoice to extract key information locally for clerk review.</p>
      </div>

      {!file ? (
        <div
          className={`dropzone${dragOver ? ' drag-over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
          aria-label="Upload PDF"
        >
          <svg className="dropzone-icon" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <h3>Drag & drop your invoice PDF here</h3>
          <p>or <span className="browse-link">browse files</span></p>
          <p style={{ marginTop: 8, fontSize: 12, color: 'var(--gray-300)' }}>PDF only · Max 20 MB</p>
        </div>
      ) : (
        <div className="file-selected">
          <svg className="file-selected-icon" width="32" height="32" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <div className="file-selected-info">
            <div className="file-selected-name">{file.name}</div>
            <div className="file-selected-size">{formatSize(file.size)} · PDF</div>
          </div>
          <button className="btn-remove" onClick={handleRemove} disabled={loading}>
            Remove
          </button>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        style={{ display: 'none' }}
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {error && <div className="error-banner">{error}</div>}

      <button
        className="btn-extract"
        onClick={handleExtract}
        disabled={!file || loading}
      >
        {loading ? (
          <>
            <span className="spinner" style={{ width: 18, height: 18, borderWidth: 2 }} />
            Extracting…
          </>
        ) : (
          <>
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            Extract Invoice
          </>
        )}
      </button>

      <div className="privacy-note">
        <strong>Local processing notice:</strong> Uploaded PDFs are processed locally on this server
        using <code>invoice2data</code> templates (and local Tesseract OCR for scanned PDFs). No external
        AI or cloud OCR API is used, and temporary files are deleted immediately after extraction.
      </div>
    </div>
  );
}
