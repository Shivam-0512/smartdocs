export default function PdfPreview({ objectUrl, filename }) {
  if (!objectUrl) return null;

  return (
    <div className="card pdf-preview-panel">
      <div className="pdf-preview-header">
        <div className="pdf-preview-title">
          <svg width="16" height="16" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Original Invoice
          <span className="pdf-preview-filename">{filename}</span>
        </div>
      </div>
      <iframe
        src={objectUrl}
        className="pdf-iframe"
        title="Invoice PDF Preview"
      />
    </div>
  );
}
