const { parse } = require('csv-parse/sync');

// Turns any normal Google Sheets URL into a CSV export URL.
// Sheet must be shared as "Anyone with the link" (Viewer) — same
// requirement the old Code.gs README already had for openByUrl().
function toCsvExportUrl(sheetUrl, gid) {
  const m = String(sheetUrl).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!m) throw new Error('Ye ek valid Google Sheets URL nahi lag raha.');
  const id = m[1];
  const gidPart = gid ? `&gid=${encodeURIComponent(gid)}` : '';
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gidPart}`;
}

// tabName here is treated as a gid (numeric tab id) if provided; plain
// tab-name lookups aren't possible without Google's API/service account,
// so leave tabName blank to just read the first/default tab.
async function readGoogleSheetAsRows(sheetUrl, tabName) {
  const csvUrl = toCsvExportUrl(sheetUrl, tabName);
  const res = await fetch(csvUrl);
  if (!res.ok) {
    throw new Error(
      'Google Sheet open nahi ho payi — sheet ko "Anyone with the link" (Viewer) share karein. HTTP ' + res.status
    );
  }
  const csvText = await res.text();
  const records = parse(csvText, { columns: true, skip_empty_lines: true });
  return records;
}

module.exports = { readGoogleSheetAsRows };
