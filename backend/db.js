const path = require('path');
const Database = require('better-sqlite3');

const dbPath = path.join(__dirname, 'alert_archive.db');
const db = new Database(dbPath);

// Migration: Convert date column to DATE type if not already
const migrateDateColumn = () => {
  // SQLite does not enforce strict types, but we can ensure all values are in YYYY-MM-DD format
  db.prepare(`UPDATE alert_summaries SET date = substr(date, 1, 10) WHERE length(date) > 10`).run();
};

// Initialize the table if it doesn't exist
const init = () => {
  db.prepare(`CREATE TABLE IF NOT EXISTS alert_summaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date DATE NOT NULL,
    type TEXT NOT NULL,
    total_alerts INTEGER,
    valid_alerts INTEGER,
    invalid_alerts INTEGER,
    total_alerts_fetched INTEGER,
    total_alerts_downloaded INTEGER,
    createdAt TEXT NOT NULL
  )`).run();
  
  // Create table for accuracy reports
  db.prepare(`CREATE TABLE IF NOT EXISTS accuracy_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_safety_hazard INTEGER NOT NULL,
    report_data TEXT NOT NULL,
    edit_core9_data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(start_date, end_date, is_safety_hazard)
  )`).run();

  // Saved Core9 edit counts only (from dataTeam), before/without full report generation
  db.prepare(`CREATE TABLE IF NOT EXISTS accuracy_edit_inputs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_safety_hazard INTEGER NOT NULL,
    edit_core9_data TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(start_date, end_date, is_safety_hazard)
  )`).run();
  
  migrateDateColumn();
};

// Insert a summary
const insertSummary = (summary) => {
  const stmt = db.prepare(`INSERT INTO alert_summaries (
    date, type, total_alerts, valid_alerts, invalid_alerts, total_alerts_fetched, total_alerts_downloaded, createdAt
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  stmt.run(
    summary.date.slice(0, 10), // Ensure only YYYY-MM-DD is stored
    summary.type,
    summary.total_alerts,
    summary.valid_alerts,
    summary.invalid_alerts,
    summary.total_alerts_fetched,
    summary.total_alerts_downloaded,
    summary.createdAt
  );
};

// Query summaries by date range and type (cast date to DATE for comparison)
const getSummaries = (type, startDate, endDate) => {
  const stmt = db.prepare(`SELECT * FROM alert_summaries WHERE lower(type) = lower(?) AND date(date) >= date(?) AND date(date) <= date(?) ORDER BY date ASC`);
  return stmt.all(type, startDate, endDate);
};

// Insert accuracy report
const insertAccuracyReport = (startDate, endDate, isSafetyHazard, reportData, editCore9Data) => {
  const stmt = db.prepare(`INSERT OR REPLACE INTO accuracy_reports (
    start_date, end_date, is_safety_hazard, report_data, edit_core9_data, created_at
  ) VALUES (?, ?, ?, ?, ?, ?)`);
  stmt.run(
    startDate.slice(0, 10),
    endDate.slice(0, 10),
    isSafetyHazard ? 1 : 0,
    JSON.stringify(reportData),
    JSON.stringify(editCore9Data),
    new Date().toISOString()
  );
};

// Get accuracy report by exact date range and type match
// Only returns report if BOTH start_date and end_date match exactly
const getAccuracyReport = (startDate, endDate, isSafetyHazard) => {
  // Ensure dates are in YYYY-MM-DD format for exact comparison
  const startDateStr = startDate.slice(0, 10);
  const endDateStr = endDate.slice(0, 10);
  
  // Use direct string comparison for exact match (no date() function)
  const stmt = db.prepare(`SELECT * FROM accuracy_reports 
    WHERE start_date = ? AND end_date = ? AND is_safety_hazard = ?
    ORDER BY created_at DESC LIMIT 1`);
  const result = stmt.get(startDateStr, endDateStr, isSafetyHazard ? 1 : 0);
  if (result) {
    return {
      ...result,
      report_data: JSON.parse(result.report_data),
      edit_core9_data: JSON.parse(result.edit_core9_data)
    };
  }
  return null;
};

// Get all accuracy reports
const getAllAccuracyReports = () => {
  const stmt = db.prepare(`SELECT * FROM accuracy_reports ORDER BY created_at DESC`);
  const results = stmt.all();
  return results.map(result => ({
    ...result,
    report_data: JSON.parse(result.report_data),
    edit_core9_data: JSON.parse(result.edit_core9_data)
  }));
};

// Get all reports within a date range (reports that fall within the selected range)
const getReportsInDateRange = (startDate, endDate, isSafetyHazard) => {
  const startDateStr = startDate.slice(0, 10);
  const endDateStr = endDate.slice(0, 10);
  
  // Find reports where the report's date range overlaps with the selected range
  // A report overlaps if: report_start <= selected_end AND report_end >= selected_start
  const stmt = db.prepare(`SELECT * FROM accuracy_reports 
    WHERE is_safety_hazard = ? 
    AND start_date <= ? 
    AND end_date >= ?
    ORDER BY start_date ASC, end_date ASC`);
  const results = stmt.all(isSafetyHazard ? 1 : 0, endDateStr, startDateStr);
  return results.map(result => ({
    ...result,
    report_data: JSON.parse(result.report_data),
    edit_core9_data: JSON.parse(result.edit_core9_data)
  }));
};

// Delete accuracy report
const deleteAccuracyReport = (startDate, endDate, isSafetyHazard) => {
  const startDateStr = startDate.slice(0, 10);
  const endDateStr = endDate.slice(0, 10);
  const stmt = db.prepare(`DELETE FROM accuracy_reports WHERE start_date = ? AND end_date = ? AND is_safety_hazard = ?`);
  stmt.run(startDateStr, endDateStr, isSafetyHazard ? 1 : 0);
};

const upsertAccuracyEditInputs = (startDate, endDate, isSafetyHazard, editCore9Data) => {
  const stmt = db.prepare(`INSERT OR REPLACE INTO accuracy_edit_inputs (
    start_date, end_date, is_safety_hazard, edit_core9_data, updated_at
  ) VALUES (?, ?, ?, ?, ?)`);
  stmt.run(
    startDate.slice(0, 10),
    endDate.slice(0, 10),
    isSafetyHazard ? 1 : 0,
    JSON.stringify(editCore9Data),
    new Date().toISOString()
  );
};

const getAccuracyEditInputs = (startDate, endDate, isSafetyHazard) => {
  const startDateStr = startDate.slice(0, 10);
  const endDateStr = endDate.slice(0, 10);
  const stmt = db.prepare(`SELECT * FROM accuracy_edit_inputs 
    WHERE start_date = ? AND end_date = ? AND is_safety_hazard = ?`);
  const result = stmt.get(startDateStr, endDateStr, isSafetyHazard ? 1 : 0);
  if (result) {
    return {
      ...result,
      edit_core9_data: JSON.parse(result.edit_core9_data)
    };
  }
  return null;
};

module.exports = {
  init,
  insertSummary,
  getSummaries,
  insertAccuracyReport,
  getAccuracyReport,
  getAllAccuracyReports,
  getReportsInDateRange,
  deleteAccuracyReport,
  upsertAccuracyEditInputs,
  getAccuracyEditInputs,
}; 