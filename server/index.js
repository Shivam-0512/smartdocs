import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { extractInvoice } from './extractor.js';
import { validateExtractedInvoice } from './validation.js';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({ origin: ['http://localhost:5173', 'http://localhost:4173'] }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are accepted.'));
    }
  },
});

app.post('/api/extract', upload.single('invoice'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No PDF file received.' });
    }

    const header = req.file.buffer.subarray(0, 5).toString('ascii');
    if (header !== '%PDF-') {
      return res.status(400).json({ error: 'Invalid PDF file.' });
    }

    const raw = await extractInvoice(req.file.buffer);
    const validated = validateExtractedInvoice(raw);

    return res.json({ success: true, data: validated });
  } catch (err) {
    console.error('[/api/extract] Error:', err.message);
    return res.status(500).json({ error: err.message || 'Extraction failed.' });
  }
});

app.use((err, _req, res, _next) => {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'File too large. Maximum upload size is 20 MB.' });
  }
  if (err && err.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(400).json({ error: 'Unexpected file field. Use field name "invoice".' });
  }
  return res.status(400).json({ error: err?.message || 'Upload error.' });
});

app.listen(PORT, () => console.log(`Invoice Reader server running on http://localhost:${PORT}`));
