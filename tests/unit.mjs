// Logic unit tests — extracts the REAL functions from src/main.ts and
// worker/index.ts (brace matching) and executes them in a sandbox.
// Run with: npm test
import { readFileSync } from 'node:fs';

const mainSrc = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const workerSrc = readFileSync(new URL('../worker/index.ts', import.meta.url), 'utf8');

// Slice a function/const block starting at marker, brace-balanced.
// String/template/regex contents are skipped naively (balanced braces in
// regex quantifiers like \d{1,7} cancel out).
function extract(src, marker) {
  const start = src.indexOf(marker);
  if (start < 0) throw new Error(`marker not found: ${marker}`);
  const braceStart = src.indexOf('{', start);
  let depth = 0;
  let inStr = null;
  let esc = false;
  for (let i = braceStart; i < src.length; i++) {
    const ch = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { inStr = ch; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
  }
  throw new Error(`unterminated block for: ${marker}`);
}

function extractLines(src, startMarker, endMarker) {
  const a = src.indexOf(startMarker);
  const b = a < 0 ? -1 : src.indexOf(endMarker, a);
  if (a < 0 || b < 0) throw new Error(`lines not found: ${startMarker}`);
  return src.slice(a, b + endMarker.length);
}

// Worker KAM sync phone normalization (inline lines in syncMerchantKamSheet)
const cellNormLines = extractLines(
  workerSrc,
  "let norm = rawPhone.replace(/\\D/g, '');",
  "norm = '0' + norm;"
);
const cellNorm = new Function('rawPhone', cellNormLines + '\nreturn norm;');

// Worker Merchant Status mapper (strip TS annotations for eval)
const mapStatusSrc = extract(workerSrc, 'const mapMerchantStatus =')
  .replace('(raw: unknown): string', '(raw)');

const catalogStub = [
  { lifecycle_status: 'active', category_name: 'Payment Issue', subcategory_name: 'Invoice Generated But Payment Not Disbursed', when_to_select: 'invoice generated but payment not disbursed payout pending', resolution_rule: 'share utr reference' },
  { lifecycle_status: 'active', category_name: 'Delivery Delay', subcategory_name: 'Parcel Stuck at Hub', when_to_select: 'parcel stuck at hub no scan', resolution_rule: 'escalate to hub' },
  { lifecycle_status: 'inactive', category_name: 'Old Thing', subcategory_name: 'Legacy Sub', when_to_select: 'legacy thing', resolution_rule: '' },
];

const code = [
  'const ISSUE_TAXONOMY_CATALOG = ' + JSON.stringify(catalogStub) + ';',
  extract(mainSrc, 'function normPhoneDigits'),
  extract(mainSrc, 'function parseFallbackImport'),
  extract(mainSrc, 'function suggestCategories'),
  extract(mainSrc, 'function waPhoneDigits'),
  mapStatusSrc + ';',
  'return { normPhoneDigits, parseFallbackImport, suggestCategories, waPhoneDigits, mapMerchantStatus };',
].join('\n');

const F = new Function(code)();

let passed = 0;
let failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a === e) passed++;
  else { failed++; console.error(`FAIL ${label}\n  expected: ${e}\n  actual:   ${a}`); }
}
function ok(cond, label) {
  if (cond) passed++;
  else { failed++; console.error(`FAIL ${label}`); }
}

// --- normPhoneDigits (site-wide frontend normalization, DB stores 01 format)
eq(F.normPhoneDigits('+8801712345678'), '01712345678', 'norm +8801 -> 01');
eq(F.normPhoneDigits('8801712345678'), '01712345678', 'norm 8801 -> 01');
eq(F.normPhoneDigits('01712345678'), '01712345678', 'norm keeps 01');
eq(F.normPhoneDigits(' +880 1712-345678 '), '01712345678', 'norm strips punctuation + 8801');
eq(F.normPhoneDigits('1712345678'), '1712345678', 'norm leaves bare 1xxxxxxxxx');
eq(F.normPhoneDigits(''), '', 'norm empty');
eq(F.normPhoneDigits(null), '', 'norm null');

// --- Worker KAM sheet cell normalization
eq(cellNorm('8801712345678'), '01712345678', 'cell 8801 13-digit -> 01');
eq(cellNorm('+880 1712 345678'), '01712345678', 'cell formatted +880 -> 01');
eq(cellNorm('1712345678'), '01712345678', 'cell 10-digit 1x -> 01');
eq(cellNorm('01712345678'), '01712345678', 'cell keeps 01');
eq(cellNorm('12345'), '12345', 'cell short stays short (skipped by caller)');

// --- Worker Merchant Status mapping (KAM_Merchants column F)
eq(F.mapMerchantStatus('Existing Merchant '), 'Existing Merchant', 'status trailing space');
eq(F.mapMerchantStatus('existing merchant'), 'Existing Merchant', 'status lowercase existing');
eq(F.mapMerchantStatus('Funnel Update'), 'Existing Merchant', 'status funnel -> Existing');
eq(F.mapMerchantStatus('New Merchant'), 'New Merchant', 'status new');
eq(F.mapMerchantStatus('Regular update'), 'New Merchant', 'status regular -> New');
eq(F.mapMerchantStatus(''), '', 'status blank');
eq(F.mapMerchantStatus(null), '', 'status null');
eq(F.mapMerchantStatus('something else'), '', 'status unknown -> blank');

// --- WhatsApp number conversion (wa.me needs international format)
eq(F.waPhoneDigits('01712345678'), '8801712345678', 'wa 01 -> 8801');
eq(F.waPhoneDigits('+8801712345678'), '8801712345678', 'wa +8801 stays');
eq(F.waPhoneDigits('8801712345678'), '8801712345678', 'wa 8801 stays');
eq(F.waPhoneDigits('1712345678'), '1712345678', 'wa bare 10-digit unchanged (invalid < 11)');

// --- Fallback importer parser (Admin paste/file import)
const parsed = F.parseFallbackImport([
  'Business Name\tPhone\tTrips',
  'Dhaka Glow Traders | 01799887766 | 120',
  'No Phone Shop | 123',
  'Comma Mart, +8801812345678, 0',
  'BadLineWithoutAnything',
].join('\n'));
eq(parsed.rows.length, 2, 'importer row count');
eq(parsed.invalid, 2, 'importer invalid count');
eq(parsed.rows[0], { bizName: 'Dhaka Glow Traders', phone: '01799887766', completedTrips: 120 }, 'importer pipe row');
eq(parsed.rows[1].phone, '01812345678', 'importer +880 phone normalized');
eq(parsed.rows[1].completedTrips, 0, 'importer zero trips');

// --- Category suggester (P13)
eq(F.suggestCategories('short', '', ''), [], 'suggester short text -> []');
const sugg = F.suggestCategories('merchant says invoice generated but payment not disbursed since yesterday, payout pending urgently', '', '');
ok(Array.isArray(sugg) && sugg.length >= 1, 'suggester returns suggestions');
ok(JSON.stringify(sugg).toLowerCase().includes('invoice generated'), 'suggester top hit is invoice/payment');
ok(!JSON.stringify(sugg).toLowerCase().includes('legacy sub'), 'suggester skips inactive catalog entries');

console.log(`unit tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
