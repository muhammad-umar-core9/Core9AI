const fs = require('fs');
const path = require('path');
const { format } = require('date-fns');
const db = require('./db');
require('dotenv').config();

const FRAMES_BASE_PATH = process.env.FRAMES_BASE_PATH;
const LOGS_BASE_PATH = process.env.LOGS_BASE_PATH;

// Helper functions (copied from server.js)
const shouldIgnoreFile = (filename) => filename.startsWith('.') || filename === 'Thumbs.db';

const countAlertsInDateRange = (type, status, date) => {
  const basePath = path.join(FRAMES_BASE_PATH, type, date, status);
  if (!fs.existsSync(basePath)) return 0;
  return fs.readdirSync(basePath).filter(item => {
    const itemPath = path.join(basePath, item);
    return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
  }).length;
};

function getAlertsFromLogs(type, date) {
  let totalFetched = null;
  let totalDownloaded = null;
  const categoryPath = path.join(LOGS_BASE_PATH, type, date);
  if (!fs.existsSync(categoryPath)) return { totalFetched: 0, totalDownloaded: 0 };
  const files = fs.readdirSync(categoryPath);
  const logFile = files.find(file => file === `${type}.log`);
  if (logFile) {
    const logPath = path.join(categoryPath, logFile);
    const content = fs.readFileSync(logPath, 'utf8');
    const lines = content.split('\n').filter(line => line.trim());
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (totalFetched === null && line.includes('Total alerts found:')) {
        const match = line.match(/Total alerts found: (\d+)/);
        if (match) totalFetched = parseInt(match[1]);
      }
      if (totalDownloaded === null && line.includes('Total alerts downloaded:')) {
        const match = line.match(/Total alerts downloaded: (\d+)/);
        if (match) totalDownloaded = parseInt(match[1]);
      }
      if (totalFetched !== null && totalDownloaded !== null) break;
    }
  }
  return {
    totalFetched: totalFetched !== null ? totalFetched : 0,
    totalDownloaded: totalDownloaded !== null ? totalDownloaded : 0
  };
}

function archiveOldFolders() {
  db.init();
  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setDate(today.getDate() - process.env.RECENT_DAYS);
  cutoff.setHours(0, 0, 0, 0);

  // For each type (category)
  const typesPath = FRAMES_BASE_PATH;
  if (!fs.existsSync(typesPath)) return;
  const types = fs.readdirSync(typesPath).filter(item => {
    const itemPath = path.join(typesPath, item);
    return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
  });

  types.forEach(type => {
    const typePath = path.join(typesPath, type);
    // Date folders
    const dateFolders = fs.readdirSync(typePath).filter(item => {
      const itemPath = path.join(typePath, item);
      return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
    });
    dateFolders.forEach(dateFolder => {
      const folderDate = new Date(dateFolder);
      folderDate.setHours(0, 0, 0, 0);
      if (folderDate < cutoff) {
        // Archive this date for this type
        const valid_alerts = countAlertsInDateRange(type, 'valid', dateFolder);
        const invalid_alerts = countAlertsInDateRange(type, 'invalid', dateFolder);
        const total_alerts = valid_alerts + invalid_alerts;
        const { totalFetched, totalDownloaded } = getAlertsFromLogs(type, dateFolder);
    
        const summary = {
          date: dateFolder,
          type,
          total_alerts,
          valid_alerts,
          invalid_alerts,
          total_alerts_fetched: totalFetched,
          total_alerts_downloaded: totalDownloaded,
          createdAt: new Date().toISOString(),
        };
        db.insertSummary(summary);
        // Delete the folder
        const toDelete = path.join(typePath, dateFolder);
        fs.rmSync(toDelete, { recursive: true, force: true });
        console.log(`Archived and deleted: ${toDelete}`);
      }
    });
  });
}

if (require.main === module) {
  archiveOldFolders();
} 