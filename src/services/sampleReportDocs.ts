export interface SampleLabSheetSpec {
  reportTitle: string;
  patientName: string;
  fileNumber: string;
  department: string;
  collectedDate: string;
  labTech: string;
  assignedDoctor: string;
  specimenType: string;
  rows: Array<{
    test: string;
    result: string;
    unit: string;
    reference: string;
    flag: "NORMAL" | "ABNORMAL" | "CRITICAL" | "REVIEW";
  }>;
  labNote: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Generates an inline SVG data URI representing a realistic, high-legibility hospital laboratory report sheet
 * for the pre-seeded prototype records so doctors can inspect the source document alongside AI extraction.
 */
export function buildSampleLabReportDataUrl(spec: SampleLabSheetSpec): string {
  const rowHeight = 36;
  const startY = 236;
  const height = startY + spec.rows.length * rowHeight + 135;

  const rowsMarkup = spec.rows
    .map((row, idx) => {
      const y = startY + idx * rowHeight;
      const bg = idx % 2 === 0 ? "#ffffff" : "#f7fbf8";
      const flagColor =
        row.flag === "CRITICAL"
          ? "#b91c1c"
          : row.flag === "ABNORMAL"
          ? "#b58500"
          : row.flag === "REVIEW"
          ? "#475569"
          : "#15803d";

      return `
        <rect x="36" y="${y}" width="728" height="${rowHeight}" fill="${bg}" stroke="#e2ece6" stroke-width="1"/>
        <text x="48" y="${y + 23}" font-family="Public Sans, Arial, sans-serif" font-size="12.5" font-weight="600" fill="#14211a">${escapeXml(row.test)}</text>
        <text x="315" y="${y + 23}" font-family="JetBrains Mono, monospace" font-size="12.5" font-weight="600" fill="${flagColor}">${escapeXml(row.result)}</text>
        <text x="430" y="${y + 23}" font-family="Public Sans, Arial, sans-serif" font-size="12" fill="#47554d">${escapeXml(row.unit)}</text>
        <text x="530" y="${y + 23}" font-family="JetBrains Mono, monospace" font-size="11.5" fill="#47554d">${escapeXml(row.reference)}</text>
        <text x="692" y="${y + 23}" font-family="Public Sans, Arial, sans-serif" font-size="11" font-weight="700" fill="${flagColor}">${escapeXml(row.flag)}</text>
      `;
    })
    .join("");

  const noteY = startY + spec.rows.length * rowHeight + 24;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}">
    <rect width="800" height="${height}" fill="#ffffff"/>
    <rect x="20" y="20" width="760" height="${height - 40}" fill="#ffffff" stroke="#cfe0d6" stroke-width="1.5"/>

    <rect x="20" y="20" width="760" height="72" fill="#f2f9f5"/>
    <line x1="20" y1="92" x2="780" y2="92" stroke="#cfe0d6" stroke-width="1"/>

    <text x="40" y="50" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="#15492f">CENTRAL CLINICAL DIAGNOSTICS LABORATORY</text>
    <text x="40" y="72" font-family="Public Sans, Arial, sans-serif" font-size="12" fill="#47554d">NABL / CLIA Accredited Reference Sheet · Fictional Prototype Specimen Document</text>
    <text x="760" y="52" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="11.5" font-weight="600" fill="#1e7347">FILE: ${escapeXml(spec.fileNumber)}</text>
    <text x="760" y="72" text-anchor="end" font-family="Public Sans, Arial, sans-serif" font-size="11.5" fill="#47554d">${escapeXml(spec.collectedDate)}</text>

    <text x="40" y="122" font-family="Plus Jakarta Sans, Arial, sans-serif" font-size="15" font-weight="700" fill="#14211a">${escapeXml(spec.reportTitle)}</text>

    <rect x="36" y="136" width="728" height="58" fill="#fafdfb" stroke="#dce8e0" stroke-width="1"/>
    <text x="48" y="158" font-family="Public Sans, Arial, sans-serif" font-size="11.5" fill="#64746b">PATIENT NAME</text>
    <text x="48" y="178" font-family="Public Sans, Arial, sans-serif" font-size="13" font-weight="600" fill="#14211a">${escapeXml(spec.patientName)}</text>

    <text x="245" y="158" font-family="Public Sans, Arial, sans-serif" font-size="11.5" fill="#64746b">DEPARTMENT</text>
    <text x="245" y="178" font-family="Public Sans, Arial, sans-serif" font-size="13" font-weight="600" fill="#14211a">${escapeXml(spec.department)}</text>

    <text x="430" y="158" font-family="Public Sans, Arial, sans-serif" font-size="11.5" fill="#64746b">ASSIGNED CLINICIAN</text>
    <text x="430" y="178" font-family="Public Sans, Arial, sans-serif" font-size="13" font-weight="600" fill="#14211a">${escapeXml(spec.assignedDoctor)}</text>

    <text x="635" y="158" font-family="Public Sans, Arial, sans-serif" font-size="11.5" fill="#64746b">SPECIMEN</text>
    <text x="635" y="178" font-family="Public Sans, Arial, sans-serif" font-size="12.5" font-weight="600" fill="#14211a">${escapeXml(spec.specimenType)}</text>

    <rect x="36" y="206" width="728" height="30" fill="#1e7347"/>
    <text x="48" y="225" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#ffffff">TEST ANALYTE</text>
    <text x="315" y="225" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#ffffff">RESULT</text>
    <text x="430" y="225" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#ffffff">UNIT</text>
    <text x="530" y="225" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#ffffff">REFERENCE RANGE</text>
    <text x="692" y="225" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#ffffff">FLAG</text>

    ${rowsMarkup}

    <rect x="36" y="${noteY}" width="728" height="62" fill="#f7fbf8" stroke="#dce8e0" stroke-width="1"/>
    <text x="48" y="${noteY + 21}" font-family="Public Sans, Arial, sans-serif" font-size="11.5" font-weight="700" fill="#15492f">LABORATORY TECHNOLOGIST VERIFICATION</text>
    <text x="48" y="${noteY + 42}" font-family="Public Sans, Arial, sans-serif" font-size="12" fill="#334139">${escapeXml(spec.labNote)} — Verified by ${escapeXml(spec.labTech)}</text>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
