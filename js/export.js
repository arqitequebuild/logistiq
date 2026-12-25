/**
 * export.js
 * ---------
 * Provides two export actions for a seller's batch:
 *
 *  1. exportCSV    — downloads the batch as a .csv file (works offline).
 *  2. printManifest — opens a print dialog with a formatted rider manifest.
 *
 * Both functions are pure side-effects on the browser (download / print).
 * They never mutate state or touch localStorage.
 *
 * Plug-in note: A future Google Sheets export (Brick 4) can be added
 * here as exportToSheets(batch) without changing existing functions.
 */

import { STATUS } from './schema.js';

// ── CSV Export ────────────────────────────────────────────────
/**
 * Columns included in the CSV export (in order).
 * @type {Array<{header: string, key: keyof import('./schema.js').Order}>}
 */
const CSV_COLUMNS = [
  { header: 'Order ID',     key: 'id'         },
  { header: 'Buyer Name',   key: 'buyerName'  },
  { header: 'Phone',        key: 'phone'      },
  { header: 'Barangay',     key: 'barangay'   },
  { header: 'Purok/Sitio',  key: 'purokSitio' },
  { header: 'Landmark',     key: 'landmark'   },
  { header: 'COD Amount',   key: 'codAmount'  },
  { header: 'Items',        key: 'items'      },
  { header: 'Status',       key: 'status'     },
  { header: 'Lat',          key: 'lat'        },
  { header: 'Lng',          key: 'lng'        },
  { header: 'Created At',   key: 'createdAt'  },
];

/**
 * Exports an array of Orders as a downloadable CSV file.
 * Triggers a browser file download immediately.
 *
 * @param {import('./schema.js').Order[]} batch
 * @param {string} [filename] - Defaults to "logistiq_batch_<date>.csv"
 * @returns {void}
 */
export function exportCSV(batch, filename) {
  if (!batch || batch.length === 0) {
    alert('No orders to export yet.');
    return;
  }

  const header = CSV_COLUMNS.map(col => escapeCSV(col.header)).join(',');

  const rows = batch.map(order =>
    CSV_COLUMNS.map(({ key }) => {
      const val = order[key];
      // Items is an array — join with semicolons for CSV compatibility
      if (Array.isArray(val)) return escapeCSV(val.join('; '));
      if (val === null || val === undefined) return '';
      return escapeCSV(String(val));
    }).join(',')
  );

  const csvContent = [header, ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);

  const dateStr = new Date().toISOString().slice(0, 10);
  const name    = filename ?? `logistiq_batch_${dateStr}.csv`;

  const link    = document.createElement('a');
  link.href     = url;
  link.download = name;
  link.style.display = 'none';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  // Free the object URL after a short delay
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Escapes a value for safe inclusion in a CSV cell.
 * Wraps in double-quotes if the value contains commas, quotes, or newlines.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeCSV(value) {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

// ── Print Manifest ────────────────────────────────────────────
/**
 * Opens the browser print dialog with a formatted rider manifest.
 * The manifest is injected into a hidden <div> that is revealed only
 * during printing (via CSS @media print in styles.css).
 *
 * @param {import('./schema.js').Order[]} batch
 * @returns {void}
 */
export function printManifest(batch) {
  if (!batch || batch.length === 0) {
    alert('No orders to print yet.');
    return;
  }

  // Build the manifest HTML
  const dateStr = new Date().toLocaleString('en-PH', {
    dateStyle: 'long',
    timeStyle: 'short',
  });

  const rows = batch.map((order, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${esc(order.buyerName)}</td>
      <td>${esc(order.phone)}</td>
      <td>${esc([order.purokSitio, order.barangay].filter(Boolean).join(', '))}</td>
      <td>${esc(order.landmark)}</td>
      <td>₱${order.codAmount ?? 0}</td>
      <td>${esc(Array.isArray(order.items) ? order.items.join(', ') : '')}</td>
      <td>${esc(order.status)}</td>
    </tr>
  `).join('');

  const manifestHTML = `
    <div id="logistiq-manifest">
      <h1>📦 Logistiq – Rider Manifest</h1>
      <p>Printed: ${dateStr} · ${batch.length} order(s)</p>
      <table border="1" cellpadding="6" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:12px;">
        <thead>
          <tr>
            <th>#</th><th>Buyer</th><th>Phone</th><th>Address</th>
            <th>Landmark</th><th>COD</th><th>Items</th><th>Status</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <p style="margin-top:1em;font-size:11px;color:#666;">
        Rider signature: _________________________ &nbsp; Date: _____________
      </p>
    </div>
  `;

  // Inject into DOM (hidden via CSS until print)
  let container = document.getElementById('logistiq-manifest');
  if (container) container.remove();

  const wrapper = document.createElement('div');
  wrapper.innerHTML = manifestHTML;
  wrapper.style.display = 'none'; // hidden; @media print makes it visible
  document.body.appendChild(wrapper);

  window.print();
}

/**
 * Simple HTML escape to prevent XSS in the manifest.
 *
 * @param {string} str
 * @returns {string}
 */
function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
