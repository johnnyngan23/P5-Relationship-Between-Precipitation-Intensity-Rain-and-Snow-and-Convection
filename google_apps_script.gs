/**
 * ============================================================
 * 5A8 雨勢及雪勢與對流關係 — Google Apps Script 後端
 * 試算表 ID：1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0
 * 功能：
 *  1. 自動於試算表建立新工作表「5A8_雨雪與對流紀錄」
 *  2. 接收學生上載的班別 (5K/5C)、學號、實驗數值及兩頁 PNG 圖表（自動切片以避開儲存格字數上限）
 *  3. 供「教師後台系統」(密碼：kcobaps1) 讀取全班所有同學的 PNG 圖表並放大作解說
 * ============================================================
 */

const SPREADSHEET_ID = '1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0';
const DEFAULT_SHEET_NAME = '5A8_雨雪與對流紀錄';
const TEACHER_PASSWORD = 'kcobaps1';
const CHUNK_SIZE = 45000; // Google Sheets 單一儲存格上限 50,000 字元，切為 45,000 安全儲存

const HEADERS = [
  '上載時間',
  '班別',
  '學號',
  '降雨紀錄數',
  '降雪紀錄數',
  '降雨數據(JSON)',
  '降雪數據(JSON)',
  '雨點圖表PNG_1',
  '雨點圖表PNG_2',
  '雨點圖表PNG_3',
  '雪花圖表PNG_1',
  '雪花圖表PNG_2',
  '雪花圖表PNG_3'
];

function getOrCreateSheet_(sheetName) {
  const name = sheetName || DEFAULT_SHEET_NAME;
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold')
      .setBackground('#1d4ed8')
      .setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1, 5, 130);
    // 隱藏冗長的 Base64 圖片資料欄寬，讓老師直接在試算表檢視數據更整齊
    sheet.setColumnWidths(8, 6, 80);
  }
  return sheet;
}

function splitChunks_(str, count) {
  const s = str || '';
  const chunks = [];
  for (let i = 0; i < count; i++) {
    chunks.push(s.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
  }
  return chunks;
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * 接收學生上載數據與兩頁 PNG 圖表
 */
function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const data = JSON.parse(raw);

    const sheetName = data.sheetName || DEFAULT_SHEET_NAME;
    const sheet = getOrCreateSheet_(sheetName);

    const className = String(data.className || '').trim();
    const studentNo = Number(data.studentNo || 0);
    const timestamp = data.timestamp || Utilities.formatDate(new Date(), 'Asia/Hong_Kong', 'yyyy/MM/dd HH:mm:ss');

    if (!className || !studentNo) {
      return jsonResponse_({ ok: false, error: '缺少班別或學號' });
    }

    const rainChunks = splitChunks_(data.rainChartPng, 3);
    const snowChunks = splitChunks_(data.snowChartPng, 3);

    const rowData = [
      timestamp,
      className,
      studentNo,
      Number(data.rainCount || 0),
      Number(data.snowCount || 0),
      JSON.stringify(data.rainRecords || {}),
      JSON.stringify(data.snowRecords || {}),
      rainChunks[0],
      rainChunks[1],
      rainChunks[2],
      snowChunks[0],
      snowChunks[1],
      snowChunks[2]
    ];

    // 檢查同一班別與學號是否已有紀錄；若有則直接更新該列，避免重複
    const lastRow = sheet.getLastRow();
    let targetRow = -1;
    if (lastRow >= 2) {
      const existing = sheet.getRange(2, 2, lastRow - 1, 2).getValues();
      for (let i = 0; i < existing.length; i++) {
        if (String(existing[i][0]).trim() === className && Number(existing[i][1]) === studentNo) {
          targetRow = i + 2;
          break;
        }
      }
    }

    if (targetRow > 0) {
      sheet.getRange(targetRow, 1, 1, rowData.length).setValues([rowData]);
    } else {
      sheet.appendRow(rowData);
    }

    return jsonResponse_({
      ok: true,
      sheetName: sheet.getName(),
      updated: targetRow > 0
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

/**
 * 供教師後台讀取所有同學上載的 PNG 與實驗數據
 */
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    const password = params.password || '';
    if (password !== TEACHER_PASSWORD) {
      return jsonResponse_({ ok: false, error: '教師密碼不正確' });
    }

    const sheetName = params.sheetName || DEFAULT_SHEET_NAME;
    const sheet = getOrCreateSheet_(sheetName);
    const lastRow = sheet.getLastRow();

    if (lastRow < 2) {
      return jsonResponse_({ ok: true, sheetName: sheet.getName(), items: [] });
    }

    const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
    const items = values
      .filter((row) => row[1] && row[2])
      .map((row) => {
        let rainRecords = {};
        let snowRecords = {};
        try { rainRecords = JSON.parse(row[5] || '{}'); } catch (ex) {}
        try { snowRecords = JSON.parse(row[6] || '{}'); } catch (ex) {}

        return {
          timestamp: String(row[0] || ''),
          className: String(row[1] || ''),
          studentNo: Number(row[2] || 0),
          rainCount: Number(row[3] || 0),
          snowCount: Number(row[4] || 0),
          rainRecords: rainRecords,
          snowRecords: snowRecords,
          rainChartPng: String(row[7] || '') + String(row[8] || '') + String(row[9] || ''),
          snowChartPng: String(row[10] || '') + String(row[11] || '') + String(row[12] || '')
        };
      });

    return jsonResponse_({
      ok: true,
      sheetName: sheet.getName(),
      items: items
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}
