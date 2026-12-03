// ============================================================
// 5A8 雨勢及雪勢與對流關係 — 設定與科學模型
// ============================================================

window.APP_CONFIG = {
  // 班別選項
  CLASSES: ['5K', '5C'],

  // 學號範圍
  MIN_STUDENT_NO: 1,
  MAX_STUDENT_NO: 35,

  // 教師後台密碼
  TEACHER_PASSWORD: 'kcobaps1',

  // 目標 Google Sheets 網址與試算表 ID
  GOOGLE_SHEET_ID: '1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0',
  GOOGLE_SHEET_URL: 'https://docs.google.com/spreadsheets/d/1KVizXLHAxhfVQ42Op3mg7_B44aOaCmH5kAgpyHyovQ0/edit?gid=0#gid=0',
  TARGET_SHEET_NAME: '5A8_雨雪與對流紀錄',

  // Google Apps Script Web App URL
  // 老師完成部署後，可直接貼到此處（全班同學無需個別設定），亦可於教師後台內動態設定
  DEFAULT_GAS_WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbz8g9iOi2XwnjifLnSCdiK10NUYi7cFdu8EPh9Edm4XiLGBmue75AcJBwsUDMB6r0Oi0Q/exec',

  // 本機儲存鍵名
  STORAGE_KEYS: {
    SESSION: 'convection5a8_session',
    RECORDS: 'convection5a8_records',
    SUBMISSIONS: 'convection5a8_submissions',
    GAS_URL: 'convection5a8_gas_url'
  }
};

/**
 * 科學探究物理模型：
 * 根據對流強度 (1-10級) 與高空溫度模式 ('rain' = 16°C / 'snow' = -6°C)
 * 計算空中碰撞合併頻率 (次/分鐘)、雨點/雪花直徑 (mm)、上升氣流速度與天氣現象描述。
 */
window.SCIENCE_MODEL = {
  MODES: {
    rain: {
      id: 'rain',
      label: '16°C 降雨',
      tempText: '16°C',
      tempValue: 16,
      precipName: '雨點',
      chartTitle: '雨勢與對流關係觀測圖表（16°C 降雨）',
      unitFreq: '次/分',
      unitSize: 'mm',
      maxFreq: 120,
      maxDiameter: 6.0,
      colorPrimary: '#2563eb',
      colorLight: '#60a5fa',
      colorBg: '#eff6ff',
      // 各級別（1-10）對應的基準物理參數
      levels: [
        null, // index 0 unused
        { freq: 10, diameter: 0.6, updraft: 0.8,  intensityLabel: '毛毛細雨',   cloudHeight: 1.0, cloudDarkness: 0.08 },
        { freq: 18, diameter: 1.0, updraft: 1.5,  intensityLabel: '微雨',       cloudHeight: 1.2, cloudDarkness: 0.16 },
        { freq: 27, diameter: 1.5, updraft: 2.3,  intensityLabel: '小雨',       cloudHeight: 1.45, cloudDarkness: 0.24 },
        { freq: 37, diameter: 2.0, updraft: 3.2,  intensityLabel: '輕中雨',     cloudHeight: 1.7, cloudDarkness: 0.33 },
        { freq: 48, diameter: 2.5, updraft: 4.3,  intensityLabel: '中雨',       cloudHeight: 2.0, cloudDarkness: 0.43 },
        { freq: 60, diameter: 3.1, updraft: 5.5,  intensityLabel: '較大雨勢',   cloudHeight: 2.3, cloudDarkness: 0.54 },
        { freq: 72, diameter: 3.6, updraft: 6.8,  intensityLabel: '大雨',       cloudHeight: 2.65, cloudDarkness: 0.65 },
        { freq: 84, diameter: 4.1, updraft: 8.2,  intensityLabel: '強降雨',     cloudHeight: 3.0, cloudDarkness: 0.76 },
        { freq: 96, diameter: 4.6, updraft: 9.8,  intensityLabel: '暴雨',       cloudHeight: 3.35, cloudDarkness: 0.87 },
        { freq: 108, diameter: 5.2, updraft: 11.5, intensityLabel: '傾盆大暴雨', cloudHeight: 3.7, cloudDarkness: 0.96 }
      ]
    },
    snow: {
      id: 'snow',
      label: '-6°C 降雪',
      tempText: '-6°C',
      tempValue: -6,
      precipName: '雪花',
      chartTitle: '雪勢與對流關係觀測圖表（-6°C 降雪）',
      unitFreq: '次/分',
      unitSize: 'mm',
      maxFreq: 120,
      maxDiameter: 11.0,
      colorPrimary: '#0891b2',
      colorLight: '#67e8f9',
      colorBg: '#ecfeff',
      levels: [
        null,
        { freq: 6,  diameter: 1.2, updraft: 0.7,  intensityLabel: '零星細雪', cloudHeight: 1.0, cloudDarkness: 0.05 },
        { freq: 13, diameter: 2.0, updraft: 1.3,  intensityLabel: '微雪',     cloudHeight: 1.18, cloudDarkness: 0.12 },
        { freq: 21, diameter: 2.8, updraft: 2.0,  intensityLabel: '小雪',     cloudHeight: 1.4, cloudDarkness: 0.20 },
        { freq: 30, diameter: 3.7, updraft: 2.9,  intensityLabel: '輕中雪',   cloudHeight: 1.65, cloudDarkness: 0.28 },
        { freq: 40, diameter: 4.6, updraft: 3.9,  intensityLabel: '中雪',     cloudHeight: 1.92, cloudDarkness: 0.37 },
        { freq: 51, diameter: 5.6, updraft: 5.0,  intensityLabel: '較大雪勢', cloudHeight: 2.2, cloudDarkness: 0.47 },
        { freq: 63, diameter: 6.6, updraft: 6.2,  intensityLabel: '大雪',     cloudHeight: 2.5, cloudDarkness: 0.57 },
        { freq: 75, diameter: 7.6, updraft: 7.6,  intensityLabel: '強降雪',   cloudHeight: 2.85, cloudDarkness: 0.68 },
        { freq: 87, diameter: 8.7, updraft: 9.1,  intensityLabel: '暴雪',     cloudHeight: 3.2, cloudDarkness: 0.78 },
        { freq: 100, diameter: 9.8, updraft: 10.8, intensityLabel: '鵝毛大雪', cloudHeight: 3.55, cloudDarkness: 0.88 }
      ]
    }
  },

  getData(mode, level) {
    const m = this.MODES[mode] || this.MODES.rain;
    const lv = Math.max(1, Math.min(10, Math.round(level)));
    const entry = m.levels[lv];
    return {
      mode: m.id,
      level: lv,
      tempText: m.tempText,
      precipName: m.precipName,
      freq: entry.freq,
      diameter: entry.diameter,
      updraft: entry.updraft,
      intensityLabel: entry.intensityLabel,
      cloudHeight: entry.cloudHeight,
      cloudDarkness: entry.cloudDarkness,
      convectionDesc: lv <= 3 ? '微弱對流' : lv <= 6 ? '中等對流' : lv <= 8 ? '強烈對流' : '極強對流'
    };
  }
};
