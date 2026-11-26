const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export async function exportReport(rows) {
  if (!window.JSZip)
    await new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = '/vendor/jszip.min.js';
      s.onload = ok;
      s.onerror = no;
      document.head.append(s);
    });
  const zip = new window.JSZip(),
    sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    pkg = 'http://schemas.openxmlformats.org/package/2006/relationships';
  zip.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<Relationships xmlns="' +
      pkg +
      '"><Relationship Id="rId1" Type="' +
      rel +
      '/officeDocument" Target="xl/workbook.xml"/></Relationships>'
  );
  zip.file(
    'xl/workbook.xml',
    '<workbook xmlns="' +
      sheet +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="Báo cáo" sheetId="1" r:id="rId1"/></sheets></workbook>'
  );
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<Relationships xmlns="' +
      pkg +
      '"><Relationship Id="rId1" Type="' +
      rel +
      '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
  );
  const cells = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map((v, j) => {
            const ref = String.fromCharCode(65 + j) + (i + 1);
            return typeof v === 'number'
              ? '<c r="' + ref + '"><v>' + v + '</v></c>'
              : '<c r="' + ref + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>';
          })
          .join('') +
        '</row>'
    )
    .join('');
  zip.file(
    'xl/worksheets/sheet1.xml',
    '<worksheet xmlns="' +
      sheet +
      '"><cols><col min="1" max="1" width="36" customWidth="1"/><col min="2" max="2" width="24" customWidth="1"/></cols><sheetData>' +
      cells +
      '</sheetData></worksheet>'
  );
  const url = URL.createObjectURL(await zip.generateAsync({ type: 'blob' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'CoVaKhoi-BaoCao.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
