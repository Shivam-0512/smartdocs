import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXTRACT_SCRIPT = path.join(__dirname, 'extract.py');
const PYTHON_CMD = process.env.PYTHON_PATH || 'python';
const EXTRACTION_TIMEOUT_MS = 60_000;

export async function extractInvoice(pdfBuffer) {
  const tempPath = path.join(os.tmpdir(), `invoice-${randomUUID()}.pdf`);
  await fs.writeFile(tempPath, pdfBuffer);

  try {
    const stdout = await runPythonExtractor(tempPath);
    let parsed;
    try {
      parsed = JSON.parse(stdout);
    } catch {
      throw new Error('Local invoice extractor returned invalid JSON output.');
    }

    if (parsed && parsed.error) {
      throw new Error(parsed.error);
    }

    return parsed;
  } finally {
    await fs.unlink(tempPath).catch(() => {});
  }
}

function runPythonExtractor(tempPdfPath) {
  return new Promise((resolve, reject) => {
    // Force UTF-8 so non-ASCII currency symbols (e.g. £) are not mangled by Windows cp1252.
    const child = spawn(PYTHON_CMD, [EXTRACT_SCRIPT, tempPdfPath], {
      shell: false,
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUTF8: '1',
        PYTHONIOENCODING: 'utf-8',
      },
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill();
        reject(new Error('Invoice extraction timed out.'));
      }
    }, EXTRACTION_TIMEOUT_MS);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        reject(new Error(`Failed to start Python extractor (${PYTHON_CMD}): ${err.message}`));
      }
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (settled) return;
      settled = true;

      if (code !== 0) {
        try {
          const errObj = JSON.parse(stdout.trim());
          if (errObj?.error) {
            return reject(new Error(errObj.error));
          }
        } catch {
          // Non-JSON stdout; fall through to stderr message.
        }
        return reject(new Error(stderr.trim() || `Python extractor exited with code ${code}.`));
      }

      resolve(stdout.trim());
    });
  });
}
