const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const { format } = require('date-fns');
const { exec } = require('child_process');
const { promisify } = require('util');
const cron = require('node-cron');
const axios = require('axios');
const yaml = require('js-yaml');
const multer = require('multer');
require('dotenv').config();
const db = require('./db'); // Add this at the top with other requires
const { ca } = require('date-fns/locale');
const XLSX = require('xlsx');

const execAsync = promisify(exec);
const app = express();
const PORT = process.env.PORT || 3001;

// Add these environment variables at the top of the file with other env variables
const PROCESSED_BY = process.env.PROCESSED_BY ;
const THIRD_PARTY_API_URL = process.env.THIRD_PARTY_API_URL;

// Enable CORS for all routes
app.use(cors({
  origin: "*",
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Add JSON parsing middleware
app.use(express.json());

// Define paths from environment variables
const FRAMES_BASE_PATH = process.env.FRAMES_BASE_PATH;
const LOGS_BASE_PATH = process.env.LOGS_BASE_PATH;
const Command_path = process.env.COMMAND_PATH;
const DOCUMENTATION_URL = process.env.DOCUMENTATION_URL;
const DRIVER_PATH = process.env.DRIVER_PATH;
const YAML_FILE = process.env.COMMAND_PATH;

// Validate required environment variables
if (!FRAMES_BASE_PATH || !LOGS_BASE_PATH || !Command_path || !DOCUMENTATION_URL) {
  console.error('Missing required environment variables. Please check your .env file.');
  process.exit(1);
}

// Configure multer for file uploads - use memory storage to avoid cross-filesystem issues
const upload = multer({ 
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024 // 10MB limit
  },
  fileFilter: function (req, file, cb) {
    // Check if file is an image
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Serve static files from the frames directory
app.use('/Output', express.static(FRAMES_BASE_PATH));

// Serve processed alerts (videos) if available
const alertsProcessedPath = Command_path ? path.join(Command_path, 'alerts_processed') : null;
if (alertsProcessedPath && fs.existsSync(alertsProcessedPath)) {
  app.use('/alerts_processed', express.static(alertsProcessedPath));
}

// Serve static files from the driver directory if DRIVER_PATH is set
if (DRIVER_PATH) {
  app.use('/drivers', express.static(DRIVER_PATH));
}

// Helper function to check if a file should be ignored
const shouldIgnoreFile = (filename) => {
  return filename.startsWith('.') || filename === 'Thumbs.db';
};

// Helper function to parse date and time from filename parts
const parseDateTime = (datePart, timePart) => {
  if (!datePart || !timePart) return null;
  
  try {
    // Parse date (YYYYMMDD)
    const year = parseInt(datePart.substring(0, 4));
    const month = parseInt(datePart.substring(4, 6)) - 1; // Months are 0-based
    const day = parseInt(datePart.substring(6, 8));
    
    // Parse time (HHMMSS)
    const hours = parseInt(timePart.substring(0, 2));
    const minutes = parseInt(timePart.substring(2, 4));
    const seconds = parseInt(timePart.substring(4, 6));
    
    // Use Date.UTC() to create date in UTC timezone (no local timezone offset)
    // This ensures the timestamp represents exactly the time values provided
    const date = new Date(Date.UTC(year, month, day, hours, minutes, seconds));
    return Math.floor(date.getTime() / 1000); // Convert to Unix timestamp
  } catch (error) {
    console.error('Error parsing date time:', error);
    return null;
  }
};

// Helper function to extract time from first image filename
const getTimeFromFirstImage = (alertFolderPath) => {
  try {
    const files = fs.readdirSync(alertFolderPath)
      .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif)$/i.test(file));
    
    if (files.length === 0) return null;
    
    const firstImage = files[0];
    const parts = firstImage.split('_');
    const datePart = parts[1];
    const timePart = parts[2] ? parts[2].split('.')[0] : null;
    
    return parseDateTime(datePart, timePart);
  } catch (error) {
    console.error('Error extracting time from first image:', error);
    return null;
  }
};

// Helper function to get time from info.txt file
const getTimeFromInfoTxt = (alertFolderPath) => {
  try {
    const infoFilePath = path.join(alertFolderPath, 'info.txt');
    if (!fs.existsSync(infoFilePath)) return null;
    
    const infoContent = fs.readFileSync(infoFilePath, 'utf8');
    const lines = infoContent.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('alert_date_time=')) {
        const value = line.split('=')[1]?.trim();
        if (value) {
          // Parse date string as UTC to avoid timezone conversion
          // Format: "2024-01-15 10:01:00" or "2024-01-15T10:01:00"
          let dateStr = value.replace(' ', 'T');
          
          // Check if date string already has timezone info (Z, +HH:mm, -HH:mm)
          const hasTimezone = dateStr.endsWith('Z') || 
                              /[+-]\d{2}:?\d{2}$/.test(dateStr) ||
                              /[+-]\d{4}$/.test(dateStr);
          
          // If no timezone info, append 'Z' to parse as UTC
          if (!hasTimezone) {
            dateStr = dateStr + 'Z';
          }
          
          const parsed = new Date(dateStr);
          if (!isNaN(parsed.getTime())) {
            // Return Unix timestamp in seconds (already in UTC)
            return Math.floor(parsed.getTime() / 1000);
          }
        }
      }
    }
    return null;
  } catch (error) {
    console.error('Error extracting time from info.txt:', error);
    return null;
  }
};

// Helper function to get driver_id from info.txt file
const getDriverIdFromInfoTxt = (alertFolderPath) => {
  try {
    const infoFilePath = path.join(alertFolderPath, 'info.txt');
    if (!fs.existsSync(infoFilePath)) return null;
    
    const infoContent = fs.readFileSync(infoFilePath, 'utf8');
    const lines = infoContent.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (line.startsWith('driver_id=')) {
        const value = line.split('=')[1]?.trim();
        if (value) {
          return value;
        }
      }
    }
    return null;
  } catch (error) {
    console.error('Error extracting driver_id from info.txt:', error);
    return null;
  }
};

// Helper function to check if time is within range
const isTimeInRange = (timestamp, startTime, endTime) => {
  if (!timestamp || !startTime || !endTime) return true;
  
  // Use UTC methods to avoid timezone conversion
  const date = new Date(timestamp * 1000);
  const hour = date.getUTCHours();
  const minute = date.getUTCMinutes();
  const alertTime = hour * 60 + minute;

  console.log(alertTime, "alertTime in range (UTC)", hour, minute);
  
  const [startHour, startMin] = startTime.split(':').map(Number);
  const [endHour, endMin] = endTime.split(':').map(Number);
  const startTimeMinutes = startHour * 60 + startMin;
  const endTimeMinutes = endHour * 60 + endMin;
  
  return alertTime >= startTimeMinutes && alertTime <= endTimeMinutes;
};

// Helper function to get latest timestamp from files in a folder
const getLatestTimestamp = (files, folderPath) => {
  let latestTimestamp = 0;
  files.forEach(file => {
    const parts = file.split('_');
    const datePart = parts[1];
    const timePart = parts[2] ? parts[2].split('.')[0] : null;
    const timestamp = parseDateTime(datePart, timePart);
    if (timestamp && timestamp > latestTimestamp) {
      latestTimestamp = timestamp;
    }
  });
  return latestTimestamp;
};


// Helper function to calculate average confidence from files
const calculateAverageConfidence = (files) => {
  let totalConfidence = 0;
  let validConfidenceCount = 0;

  files.forEach(file => {
    const parts = file.split('_');
    if (parts.length >= 5) {
      const confidence = parseFloat(parts[4]);
      if (!isNaN(confidence)) {
        totalConfidence += confidence;
        validConfidenceCount++;
      }
    }
  });

  return validConfidenceCount > 0 ? (totalConfidence / validConfidenceCount).toFixed(2) : 0;
};

// Helper to check if a date is within the last 7 days
function isWithinLast7Days(dateStr) {
  const today = new Date();
  const date = new Date(dateStr);
  const diff = (today - date) / (1000 * 60 * 60 * 24);
  return diff < 1000 && diff >= 0;
}

// API endpoint to get list of image folders
app.get('/api/image-folders', (req, res) => {
  const { type, status, page = 1, limit = 30, date } = req.query;
  
  // if (date && !isWithinLast7Days(date)) {
  //   return res.json({ folders: [], total: 0, totalPages: 0 });
  // }
  
  if (!type || !status) {
    return res.status(400).json({ error: 'Type and status are required' });
  }
  
  const basePath = path.join(FRAMES_BASE_PATH, type, status);
  
  try {
    if (!fs.existsSync(basePath)) {
      console.log(`Directory not found: ${basePath}`);
      return res.json({ folders: [], total: 0, totalPages: 0 });
    }
    
    const folders = fs.readdirSync(basePath)
      .filter(item => {
        const itemPath = path.join(basePath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      });

    const folderInfo = folders.map(folder => {
      const folderPath = path.join(basePath, folder);
      const files = fs.readdirSync(folderPath)
        .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif)$/i.test(file));
      return {
        id: folder,
        imageCount: files.length,
        latestTimestamp: getLatestTimestamp(files, folderPath)
      };
    })
    .sort((a, b) => b.latestTimestamp - a.latestTimestamp);
    
    const totalFolders = folderInfo.length;
    const totalPages = Math.ceil(totalFolders / limit);
    const startIndex = (page - 1) * limit;
    const paginatedFolders = folderInfo.slice(startIndex, startIndex + limit);
    
    console.log(`Found ${totalFolders} folders in ${basePath}, returning page ${page}`);
    res.json({
      folders: paginatedFolders,
      total: totalFolders,
      totalPages: totalPages
    });
  } catch (error) {
    console.error('Error reading directory:', error);
    res.status(500).json({ error: 'Failed to read directory' });
  }
});

// API endpoint to get images from a specific folder
app.get('/api/folder-images', (req, res) => {
  const { type, status, folderId, date, driverId } = req.query;
  
  // if (date && !isWithinLast7Days(date)) {
  //   return res.json({ folders: [], total: 0, totalPages: 0 });
  // }
  
  if (!type || !status || !folderId || !date) {
    return res.status(400).json({ error: 'Type, status, folderId, and date are required' });
  }
  
  const folderPath = path.join(FRAMES_BASE_PATH, type, date, status, folderId);
  console.log('Looking for images in folder:', folderPath);
  
  try {
    if (!fs.existsSync(folderPath)) {
      console.log(`Directory not found: ${folderPath}`);
      return res.json([]);
    }
    
    const files = fs.readdirSync(folderPath);
    console.log('Found files in folder:', files);
    
    const imageFiles = files
      .filter(file => !shouldIgnoreFile(file))
      .filter(file => /\.(jpg|jpeg|png|gif)$/i.test(file))
      .map(file => {
        // Extract alertId, date and time from filename (format: alertid_YYYYMMDD_HHMMSS)
        const parts = file.split('_');
        const alertId = parts[0];
        const datePart = parts[1];
        const timePart = parts[2] ? parts[2].split('.')[0] : null;
        const timestamp = parseDateTime(datePart, timePart);
        
        // Extract part[3] for sorting
        const sortValue = parseInt(parts[3]) || 0;
        
        const imageInfo = {
          path: `/Output/${type}/${date}/${status}/${folderId}/${file}`,
          alertId,
          timestamp,
          filename: file,
          sortValue: sortValue
        };

        // Add class information for fatigue type with valid status
        if (type === 'fatigue' || type === 'distraction' || type === 'smoking') {
          const classfit = parts[6] || '';
          imageInfo.class = classfit.split('.')[0] || '';
        }
        
        return imageInfo;
      });
    
    // Sort by sortValue in ascending order
    imageFiles.sort((a, b) => a.sortValue - b.sortValue);
    
    // Remove sortValue from response
    const sortedImageFiles = imageFiles.map(item => {
      const { sortValue, ...imageInfo } = item;
      return imageInfo;
    });
    
    // Search for driver image if driverId is provided
    let driverPath = null;
    if (driverId && process.env.DRIVER_PATH && driverId !== 'Unknown') {
      try {
        const driverFolderPath = path.join(process.env.DRIVER_PATH, driverId);
        if (fs.existsSync(driverFolderPath)) {
          const driverFiles = fs.readdirSync(driverFolderPath)
            .filter(file => !shouldIgnoreFile(file))
            .filter(file => /\.(jpg|jpeg|png|gif)$/i.test(file));
          
          if (driverFiles.length > 0) {
            // Get the first image from driver folder
            const firstDriverImage = driverFiles[0];
            driverPath = `/drivers/${driverId}/${firstDriverImage}`;
          }
        }
      } catch (error) {
        console.error('Error reading driver folder:', error);
      }
    }
    
    console.log(`Found ${sortedImageFiles.length} images in ${folderPath}`);

    // Find associated video
    let videoPath = null;
    if (alertsProcessedPath) {
      const alertVideoFolder = path.join(alertsProcessedPath, type=="distraction" ? "distracted" : type, date, folderId);
      try {
        if (fs.existsSync(alertVideoFolder)) {
          const videoFile = fs.readdirSync(alertVideoFolder)
            .filter(file => !shouldIgnoreFile(file))
            .find(file => file.toLowerCase().endsWith('.mp4'));
          if (videoFile) {
            videoPath = `/alerts_processed/${type=="distraction" ? "distracted" : type}/${date}/${folderId}/${videoFile}`;
          }
        }
      } catch (error) {
        console.error('Error locating video file:', error);
      }
    }
    
    // Get timestamp from first image (or use current time if no images)
    const timestamp = sortedImageFiles.length > 0 ? sortedImageFiles[0].timestamp : Math.floor(Date.now() / 1000);
    
    // Return response with both image files and driver path
    res.json({
      imageInfo: sortedImageFiles,
      driverPath: driverPath,
      timestamp: timestamp,
      videoPath: videoPath
    });
  } catch (error) {
    console.error('Error reading directory:', error);
    res.status(500).json({ error: 'Failed to read directory' });
  }
});

// API endpoint to get images by date range
app.get('/api/images/date-range', (req, res) => {
  const { type, status, startDate, endDate, detectionsFilter, class: classFilter, ids, startTime, endTime, fleet } = req.query;
  const numericPage = Math.max(1, parseInt(req.query.page, 10) || 1);
  const numericLimit = Math.max(1, parseInt(req.query.limit, 10) || 30);
  const fleetFilters = Array.isArray(fleet)
    ? fleet.map((f) => String(f).trim()).filter(Boolean)
    : (typeof fleet === 'string'
      ? fleet.split(',').map((f) => f.trim()).filter(Boolean)
      : []);

  if (!type || !status) {
    return res.status(400).json({ error: 'Type and status are required' });
  }

  // Parse ids if provided
  let idSet = null;
  if (ids) {
    idSet = new Set(ids.split(',').map(id => id.trim()).filter(Boolean));
  }

  const basePath = path.join(FRAMES_BASE_PATH, type);

  try {
    if (!fs.existsSync(basePath)) {
      console.log(`Directory not found: ${basePath}`);
      return res.json({ folders: [], total: 0, totalPages: 0 });
    }

    // Parse the date range
    const startDateTime = new Date(startDate);
    startDateTime.setHours(0, 0, 0, 0);
    const endDateTime = new Date(endDate);
    endDateTime.setHours(23, 59, 59, 999);

    // Get all date folders
    const dateFolders = fs.readdirSync(basePath)
      .filter(item => {
        const itemPath = path.join(basePath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      })
      .filter(dateFolder => {
        const folderDate = new Date(dateFolder);
        return folderDate >= startDateTime && folderDate <= endDateTime;
      });

    let allFolders = [];
    for (const dateFolder of dateFolders) {
      const statusPath = path.join(basePath, dateFolder, status);
      if (!fs.existsSync(statusPath)) {
        continue;
      }
      const alertFolders = fs.readdirSync(statusPath)
        .filter(item => {
          const itemPath = path.join(statusPath, item);
          return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
        });
      for (const alertFolder of alertFolders) {
        // If ids filter is present, skip if not in set
        if (idSet && !idSet.has(alertFolder)) {
          continue;
        }
        const alertFolderPath = path.join(statusPath, alertFolder);
        
        // Check for both images and text files
        const allFiles = fs.readdirSync(alertFolderPath)
          .filter(file => !shouldIgnoreFile(file));
        
        const imageFiles = allFiles.filter(file => /\.(jpg|jpeg|png|gif)$/i.test(file));
        const textFiles = allFiles.filter(file => /\.(txt)$/i.test(file));
        
        // For invalid status, check for missing.txt and corrupt.txt
        let hasMissingTxt = false;
        let hasCorruptTxt = false;
        let hasPartialTxt = false;
        let attachmentType = null;
        
        if (status === 'invalid') {
          hasMissingTxt = textFiles.includes('missing.txt');
          hasCorruptTxt = textFiles.includes('corrupt.txt');
          hasPartialTxt = textFiles.includes('partial.txt');
          
          if (hasMissingTxt) {
            attachmentType = 'missing attachment';
          } else if (hasCorruptTxt) {
            attachmentType = 'corrupt attachment';
          } else if (hasPartialTxt) {
            attachmentType = 'partial attachment';
          }
        }
        
        // Process folder if it has images OR if it's invalid status with text files
        if (imageFiles.length > 0 || (status === 'invalid' && (hasMissingTxt || hasCorruptTxt || hasPartialTxt))) {
          // Apply time filtering if time parameters are provided
          if (startTime && endTime) {
            // Try to get timestamp from images first
            let alertTimestamp = getTimeFromFirstImage(alertFolderPath);
            
            // If no timestamp from images, try to get it from info.txt (for missing/corrupt/partial alerts)
            if (!alertTimestamp) {
              alertTimestamp = getTimeFromInfoTxt(alertFolderPath);
            }
            
            console.log(alertTimestamp, "alertTimestamp");
            console.log(startTime, "startTime");
            console.log(endTime, "endTime");
            
            // If we have a timestamp, check if it's within the time range
            // If timestamp exists and is not in range, skip this alert
            if (alertTimestamp && !isTimeInRange(alertTimestamp, startTime, endTime)) {
              continue; // Skip this alert if it's not within the time range
            }
            // If no timestamp found from either source, we still include it (edge case)
            // This handles alerts that might not have proper timestamp info
          }
          
          let previewImage = null;
          let detectionsValue = 0;
          let imageCount = imageFiles.length;

          if (imageFiles.length > 0) {
            // Get the first image as preview
            previewImage = imageFiles[0];
            // Get detections from filename
            const detections = previewImage.split('_')[5] || '0';
            detectionsValue = parseInt(detections) || 0;
            // Apply detections filter if specified
            if (detectionsFilter === 'zero' && detectionsValue !== 0) {
              continue;
            }
            if (detectionsFilter === 'non-zero' && detectionsValue === 0) {
              continue;
            }
            previewImage = `/Output/${type}/${dateFolder}/${status}/${alertFolder}/${previewImage}`;
          }

          // Read info.txt once to optionally extract alert_date_time, driver_id, and fleet_name
          let alertTimestampSeconds = null;
          let driverIdFromInfo = '';
          let fleetNameFromInfo = '';
          const infoFilePathEarly = path.join(alertFolderPath, 'info.txt');
          if (fs.existsSync(infoFilePathEarly)) {
            try {
              const infoContent = fs.readFileSync(infoFilePathEarly, 'utf8');
              const lines = infoContent.split('\n');
              for (const rawLine of lines) {
                const line = rawLine.trim();
                if (line.startsWith('alert_date_time=')) {
                  const value = line.split('=')[1]?.trim();
                  if (value) {
                    // Parse date string as UTC to avoid timezone conversion
                    // Format: "2024-01-15 10:01:00" or "2024-01-15T10:01:00"
                    let dateStr = value.replace(' ', 'T');
                    
                    // Check if date string already has timezone info (Z, +HH:mm, -HH:mm)
                    const hasTimezone = dateStr.endsWith('Z') || 
                                        /[+-]\d{2}:?\d{2}$/.test(dateStr) ||
                                        /[+-]\d{4}$/.test(dateStr);
                    
                    // If no timezone info, append 'Z' to parse as UTC
                    if (!hasTimezone) {
                      dateStr = dateStr + 'Z';
                    }
                    
                    const parsed = new Date(dateStr);
                    if (!isNaN(parsed.getTime())) {
                      alertTimestampSeconds = Math.floor(parsed.getTime() / 1000);
                    }
                  }
                } else if (line.startsWith('driver_id=')) {
                  driverIdFromInfo = line.split('=')[1] || '';
                } else if (line.startsWith('fleet_name=')) {
                  fleetNameFromInfo = line.split('=')[1]?.trim() || '';
                }
              }
            } catch (readErr) {
              console.error(`Error reading early info.txt for ${alertFolder}:`, readErr);
            }
          }
          
          // Apply fleet filter if provided
          if (fleetFilters.length > 0) {
            if (fleetNameFromInfo && !fleetFilters.includes(fleetNameFromInfo)) {
              continue; // Skip this alert if fleet doesn't match
            } else if (!fleetNameFromInfo) {
              // If no fleet_name in info.txt and fleet filter is active, skip this alert
              continue;
            }
          }

          console.log(imageFiles.length, "imageFilesLength");

          // Determine latestTimestamp
          const latestTimestampValue = imageFiles.length > 0
            ? getLatestTimestamp(imageFiles, alertFolderPath)
            : (alertTimestampSeconds !== null ? alertTimestampSeconds : Math.floor(Date.now() / 1000));

          const folderData = {
            id: alertFolder,
            imageCount: imageCount,
            latestTimestamp: latestTimestampValue,
            date: dateFolder,
            previewImage: previewImage,
            avgConfidence: imageFiles.length > 0 ? calculateAverageConfidence(imageFiles) : 0,
            detections: detectionsValue,
            attachmentType: attachmentType
          };
          // Add class parameter for fatigue type with valid/invalid status
          if (type === 'fatigue' || type === 'distraction' || type === 'abnormal') {
            // Fatigue: valid = 0,1; invalid = 2,3,4
            // Distraction: valid = 1,2; invalid = 0,3,4
            if (type === 'fatigue') {
              if (imageFiles.length > 0) {
                let classfit = imageFiles[0].split('_')[6] ;
                if (classfit !== undefined){
                folderData.class = classfit.split('.')[0] ;
                if (status === 'valid') {
                  if (classFilter && classFilter !== 'all') {
                    if (folderData.class !== classFilter) continue;
                    if (folderData.class !== '0' && folderData.class !== '1' && folderData.class !== '5-0' && folderData.class !== '6-0' && folderData.class !== '5-1' && folderData.class !== '6-1' ) continue;
                  } else {
                    if (folderData.class !== '0' && folderData.class !== '1' && folderData.class !== '5-0' && folderData.class !== '6-0' && folderData.class !== '5-1' && folderData.class !== '6-1') continue;
                  }
                } else if (status === 'invalid') {
                  // Handle attachment type filtering for invalid status
                  if (classFilter && classFilter !== 'all') {
                    if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                    if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                    if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                    if (classFilter === 'with images' && attachmentType !== null) continue;
                    if (classFilter !== 'with images' && classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment' && folderData.class !== classFilter) continue;
                    // Only apply class validation if we're not filtering for "with images"
                    if (classFilter !== 'with images' && attachmentType === null && folderData.class !== '2' && folderData.class !== '3' && folderData.class !== '4' ) continue;
                  } else {
                    // For 'all' filter, include all invalid cases (including attachment types)
                  }
                }
              }
                } else if (status === 'invalid') {
                  // For folders with only text files, set class based on attachment type
                  if (attachmentType === 'missing attachment') {
                    folderData.class = 'missing attachment';
                  } else if (attachmentType === 'corrupt attachment') {
                    folderData.class = 'corrupt attachment';
                  } else if (attachmentType === 'partial attachment') {
                    folderData.class = 'partial attachment';
                  }
                  
                  // Apply class filter for attachment types
                  if (classFilter && classFilter !== 'all') {
                    if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                    if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                    if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                    if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                    if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
                  }
                }
              } else if (type === 'distraction') {
                if (imageFiles.length > 0) {
                  let classfit = imageFiles[0].split('_')[6] ;
                  if (classfit !== undefined) {
           
                  folderData.class = classfit.split('.')[0] ;
                  if (status === 'valid') {
                    if (classFilter && classFilter !== 'all') {
                      if (folderData.class !== classFilter) continue;
                      if (folderData.class !== '1' && folderData.class !== '2' && folderData.class !== '3-1' && folderData.class !== '3-2' && folderData.class !== '5-1' && folderData.class !== '5-2') continue;
                    } else {
                      if (folderData.class !== '1' && folderData.class !== '2' && folderData.class !== '3-1' && folderData.class !== '3-2' && folderData.class !== '5-1' && folderData.class !== '5-2') continue;
                    }
                  } else if (status === 'invalid') {
                    // Handle attachment type filtering for invalid status
                    if (classFilter && classFilter !== 'all') {
                      if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                      if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                      if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                      if (classFilter === 'with images' && attachmentType !== null) continue;
                      if (classFilter !== 'with images' && classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment' && folderData.class !== classFilter) continue;
                      // Only apply class validation if we're not filtering for "with images"
                      if (classFilter !== 'with images' && attachmentType === null && folderData.class !== '0' && folderData.class !== '4' ) continue;
                    } else {
                      // For 'all' filter, include all invalid cases (including attachment types)
                    }
                  }
                  }
                } else if (status === 'invalid') {
                  // For folders with only text files, set class based on attachment type
                  if (attachmentType === 'missing attachment') {
                    folderData.class = 'missing attachment';
                  } else if (attachmentType === 'corrupt attachment') {
                    folderData.class = 'corrupt attachment';
                  } else if (attachmentType === 'partial attachment') {
                    folderData.class = 'partial attachment';
                  }
                  
                  // Apply class filter for attachment types
                  if (classFilter && classFilter !== 'all') {
                    if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                    if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                    if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                    if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                    if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
                  }
                }
              }
              else if (type === 'abnormal') {
                if (imageFiles.length > 0) {
                  let classfit = imageFiles[0].split('_')[6] ;
                  if (classfit !== undefined) {
           
                  folderData.class = classfit.split('.')[0] ;
                  if (status === 'valid') {
                    if (classFilter && classFilter !== 'all') {
                      if (folderData.class !== classFilter) continue;
                      if (folderData.class !== '2' && folderData.class !== '2-1' && folderData.class !== '3' && folderData.class !== '5' && folderData.class !== '4'  && folderData.class !== '6' && folderData.class !== '7' && folderData.class !== '8') continue;
                    } else {
                      if (folderData.class !== '2' && folderData.class !== '2-1' && folderData.class !== '3' && folderData.class !== '4'  && folderData.class !== '5' && folderData.class !== '6' && folderData.class !== '7' && folderData.class !== '8') continue;
                    }
                  } else if (status === 'invalid') {
                    // Handle attachment type filtering for invalid status
                    if (classFilter && classFilter !== 'all') {
                      if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                      if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                      if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                      if (classFilter === 'with images' && attachmentType !== null) continue;
                      if (classFilter !== 'with images' && classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment' && folderData.class !== classFilter) continue;
                      // Only apply class validation if we're not filtering for "with images"
                      if (classFilter !== 'with images' && attachmentType === null && folderData.class !== '0' && folderData.class !== '2-2' ) continue;
                    } else {
                      // For 'all' filter, include all invalid cases (including attachment types)
                    }
                  }
                  }
                } else if (status === 'invalid') {
                  // For folders with only text files, set class based on attachment type
                  if (attachmentType === 'missing attachment') {
                    folderData.class = 'missing attachment';
                  } else if (attachmentType === 'corrupt attachment') {
                    folderData.class = 'corrupt attachment';
                  } else if (attachmentType === 'partial attachment') {
                    folderData.class = 'partial attachment';
                  }
                  
                  // Apply class filter for attachment types
                  if (classFilter && classFilter !== 'all') {
                    if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                    if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                    if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                    if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                    if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
                  }
                }
              }
            }  else {

              console.log("coming here in smoking")
            // Handle other types (seatbelt, etc.) for invalid status with attachment types
            if (status === 'invalid') {
              if (imageFiles.length > 0) {
                // For folders with images, set class to "with images"
                folderData.class = 'with images';
                
                // Apply class filter for folders with images
                if (classFilter && classFilter !== 'all') {
                  if (classFilter === 'with images') {
                    // Include this folder - it has images
                  } else if (classFilter === 'missing attachment' || classFilter === 'corrupt attachment' || classFilter === 'partial attachment') {
                    continue; // Skip folders with images when filtering for attachment types
                  } else {
                    continue; // Skip for other specific class filters
                  }
                }
              } else {
                // For folders with only text files, set class based on attachment type
                if (attachmentType === 'missing attachment') {
                  folderData.class = 'missing attachment';
                } else if (attachmentType === 'corrupt attachment') {
                  folderData.class = 'corrupt attachment';
                } else if (attachmentType === 'partial attachment') {
                  folderData.class = 'partial attachment';
                }
                
                // Apply class filter for attachment types
                if (classFilter && classFilter !== 'all') {
                  if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                  if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                  if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                  if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                  if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
                }
              }
            }
          }
          
          // Read driver_id from info.txt file
          let driverId = '';
          const infoFilePath = path.join(alertFolderPath, 'info.txt');
          if (driverIdFromInfo) {
            driverId = driverIdFromInfo;
          } else if (fs.existsSync(infoFilePath)) {
            try {
              const infoContent = fs.readFileSync(infoFilePath, 'utf8');
              const lines = infoContent.split('\n');
              for (const rawLine of lines) {
                const trimmedLine = rawLine.trim();
                if (trimmedLine.startsWith('driver_id=')) {
                  driverId = trimmedLine.split('=')[1] || '';
                  break;
                }
              }
            } catch (readError) {
              console.error(`Error reading info.txt for ${alertFolder}:`, readError);
              driverId = '';
            }
          }
          
          // Add driver_id to folderData
          folderData.driverId = driverId;
          
          // Add fleet_name to folderData
          folderData.fleetName = fleetNameFromInfo || '';
          
          allFolders.push(folderData);
        }
      }
    }
    allFolders.sort((a, b) => a.latestTimestamp - b.latestTimestamp);
    const totalFolders = allFolders.length;
    const totalPages = Math.ceil(totalFolders / numericLimit);
    const startIndex = (numericPage - 1) * numericLimit;
    const paginatedFolders = allFolders.slice(startIndex, startIndex + numericLimit);
    console.log(`Found ${totalFolders} folders with images or text files in date range, returning page ${numericPage}`);
    res.json({
      folders: paginatedFolders,
      total: totalFolders,
      totalPages: totalPages
    });
  } catch (error) {
    console.error('Error reading directory:', error);
    res.status(500).json({ error: 'Failed to read directory' });
  }
});

// Helper function to count alerts for a single date
const countAlertsInDate = (type, status, date) => {
  const basePath = path.join(FRAMES_BASE_PATH, type, date, status);
  if (!fs.existsSync(basePath)) return 0;
  return fs.readdirSync(basePath).filter(item => {
    const itemPath = path.join(basePath, item);
    return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
  }).length;
};

// Helper function to count alerts for a single date with time filtering
const countAlertsInDateWithTimeFilter = (type, status, date, startTime, endTime) => {
  const basePath = path.join(FRAMES_BASE_PATH, type, date, status);
  if (!fs.existsSync(basePath)) return 0;
  
  const alertFolders = fs.readdirSync(basePath).filter(item => {
    const itemPath = path.join(basePath, item);
    return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
  });
  
  let count = 0;
  for (const alertFolder of alertFolders) {
    const alertFolderPath = path.join(basePath, alertFolder);
    
    // Try to get timestamp from images first
    let alertTimestamp = getTimeFromFirstImage(alertFolderPath);
    
    // If no timestamp from images, try to get it from info.txt (for missing/corrupt/partial alerts)
    if (!alertTimestamp) {
      alertTimestamp = getTimeFromInfoTxt(alertFolderPath);
    }
    
    // If we have a timestamp, check if it's within the time range
    // If no timestamp found, we still count it (edge case - handles alerts without proper timestamp)
    if (!alertTimestamp || isTimeInRange(alertTimestamp, startTime, endTime)) {
      count++;
    }
  }
  
  return count;
};

/** YYYY-MM-DD as local calendar day (avoids UTC shift from new Date('2025-12-21')). */
function parseLocalDateStr(dateStr) {
  const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
function toYYYYMMDDLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Helper function to count alerts in a date range (inclusive)
const countAlertsInDateRange = (type, status, startDate, endDate) => {
  console.log(startDate, endDate,"startDate, endDate")
  let total = 0;
  let d = parseLocalDateStr(startDate);
  const end = parseLocalDateStr(endDate);
  while (d <= end) {
    const dateStr = toYYYYMMDDLocal(d);
    total += countAlertsInDate(type, status, dateStr);
    d.setDate(d.getDate() + 1);
  }
  console.log(total,"total")
  return total;
};

function getAlertsFromLogs(type, startDate, endDate) {
  let totalFetched = 0;
  let totalDownloaded = 0;

  try {
    const categoryPath = path.join(LOGS_BASE_PATH, type);
    console.log(categoryPath,"categoryPath")
    if (!fs.existsSync(categoryPath)) {
      console.log(`Category directory not found: ${categoryPath}`);
      return { totalFetched, totalDownloaded };
    }

    const startStr = String(startDate).slice(0, 10);
    const endStr = String(endDate).slice(0, 10);

    // Get all date folders within the range (folder names are YYYY-MM-DD; compare as strings)
    const dateFolders = fs.readdirSync(categoryPath)
      .filter(item => {
        const itemPath = path.join(categoryPath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      })
      .filter(dateFolder => /^\d{4}-\d{2}-\d{2}$/.test(dateFolder) && dateFolder >= startStr && dateFolder <= endStr);
      console.log(dateFolders,"dateFolders")

    // Process each date folder
    for (const dateFolder of dateFolders) {
      const dateFolderPath = path.join(categoryPath, dateFolder);
      const files = fs.readdirSync(dateFolderPath);
      const logFile = files.find(file => file === `${type}.log`);
      console.log(logFile,"logFile")
      if (logFile) {
        const logPath = path.join(dateFolderPath, logFile);
        const content = fs.readFileSync(logPath, 'utf8');
        const lines = content.split('\n').filter(line => line.trim());

        // Process each line to find all instances and sum them up
        for (const line of lines) {
          if (line.includes('Total alerts found:')) {
            const match = line.match(/Total alerts found: (\d+)/);
            if (match) {
              totalFetched += parseInt(match[1]);
            }
          }
          if (line.includes('Total alerts downloaded:')) {
            const match = line.match(/Total alerts downloaded: (\d+)/);
            if (match) {
              totalDownloaded += parseInt(match[1]);
            }
          }
        }
      }
    }

    return { totalFetched, totalDownloaded };
  } catch (error) {
    console.error('Error reading log files:', error);
    return { totalFetched, totalDownloaded };
  }
}

function getLastAlertsFromLogs(type, startDate, endDate) {
  let totalFetched = null;
  let totalDownloaded = null;

  try {
    const categoryPath = path.join(LOGS_BASE_PATH, type);
    if (!fs.existsSync(categoryPath)) {
      return { totalFetched: 0, totalDownloaded: 0 };
    }

    // Parse the date range
    const startDateTime = new Date(startDate);
    startDateTime.setHours(0, 0, 0, 0);
    const endDateTime = new Date(endDate);
    endDateTime.setHours(23, 59, 59, 999);

    // Get all date folders within the range
    const dateFolders = fs.readdirSync(categoryPath)
      .filter(item => {
        const itemPath = path.join(categoryPath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      })
      .filter(dateFolder => {
        const folderDate = new Date(dateFolder);
        return folderDate >= startDateTime && folderDate <= endDateTime;
      });

    // Process each date folder
    for (const dateFolder of dateFolders) {
      const dateFolderPath = path.join(categoryPath, dateFolder);
      const files = fs.readdirSync(dateFolderPath);
      const logFile = files.find(file => file === `${type}.log`);
      if (logFile) {
        const logPath = path.join(dateFolderPath, logFile);
        const content = fs.readFileSync(logPath, 'utf8');
        const lines = content.split('\n').filter(line => line.trim());
        // Find last instance in this log file
        for (let i = lines.length - 1; i >= 0; i--) {
          const line = lines[i];
          if (totalFetched === null && line.includes('Total alerts found:')) {
            const match = line.match(/Total alerts found: (\d+)/);
            if (match) {
              totalFetched = parseInt(match[1]);
            }
          }
          if (totalDownloaded === null && line.includes('Total alerts downloaded:')) {
            const match = line.match(/Total alerts downloaded: (\d+)/);
            if (match) {
              totalDownloaded = parseInt(match[1]);
            }
          }
          if (totalFetched !== null && totalDownloaded !== null) break;
        }
      }
    }
    return {
      totalFetched: totalFetched !== null ? totalFetched : 0,
      totalDownloaded: totalDownloaded !== null ? totalDownloaded : 0
    };
  } catch (error) {
    console.error('Error reading log files:', error);
    return { totalFetched: 0, totalDownloaded: 0 };
  }
}

// Update alert-summary endpoint
app.get('/api/alert-summary', async (req, res) => {
  const { type, startDate, endDate, startTime, endTime } = req.query;
  if (!type || !startDate || !endDate) {
    return res.status(400).json({ error: 'Type, startDate, and endDate are required' });
  }
  try {
    db.init();
    const today = new Date();
    const cutoff = new Date(today);
    cutoff.setDate(today.getDate() - process.env.RECENT_DAYS);
    cutoff.setHours(0, 0, 0, 0);
    const start = new Date(startDate);
    const end = new Date(endDate);
    // Calculate folder and db ranges
    // Folders: from max(start, cutoff) to end
    // DB: from start to min(end, cutoff - 1 day)
    let folderStart = start > cutoff ? start : cutoff;
    let dbEnd = end < cutoff ? end : new Date(cutoff.getTime() - 24*60*60*1000);
    let folderData = { total_alerts: 0, valid_alerts: 0, invalid_alerts: 0, total_alerts_fetched: 0, total_alerts_downloaded: 0 };
    let dbData = { total_alerts: 0, valid_alerts: 0, invalid_alerts: 0, total_alerts_fetched: 0, total_alerts_downloaded: 0 };
    // Folder data (last 7 days)
    if (end >= cutoff) {
      let currentStartDate = folderStart;
      let currentEndDate = end;
      let currentValidAlerts = 0, currentInvalidAlerts = 0, currentTotalAlerts = 0, totalFetched = 0, totalDownloaded = 0;
      let d = new Date(currentStartDate);
      while (d <= currentEndDate) {
        const dateStr = d.toISOString().slice(0, 10);
        
        // Apply time filtering to folder counts if time parameters are provided
        if (startTime && endTime) {
          const validCount = countAlertsInDateWithTimeFilter(type, 'valid', dateStr, startTime, endTime);
          const invalidCount = countAlertsInDateWithTimeFilter(type, 'invalid', dateStr, startTime, endTime);
          currentValidAlerts += validCount;
          currentInvalidAlerts += invalidCount;
        } else {
          currentValidAlerts += countAlertsInDate(type, 'valid', dateStr);
          currentInvalidAlerts += countAlertsInDate(type, 'invalid', dateStr);
        }
        
        const logStats = getAlertsFromLogs(type, dateStr, dateStr);
        totalFetched += logStats.totalFetched;
        totalDownloaded += logStats.totalDownloaded;
        d.setDate(d.getDate() + 1);
      }
      console.log(currentValidAlerts,currentValidAlerts,"Valid -- invalid Alerts")
      currentTotalAlerts = currentValidAlerts + currentInvalidAlerts;
      folderData = {
        total_alerts: currentTotalAlerts,
        valid_alerts: currentValidAlerts,
        invalid_alerts: currentInvalidAlerts,
        total_alerts_fetched: totalFetched,
        total_alerts_downloaded: totalDownloaded
      };
    }
    // DB data (older than 7 days)
    if (start < cutoff) {
      const dbStartStr = start.toISOString().slice(0, 10);
      const dbEndStr = dbEnd.toISOString().slice(0, 10);
      console.log('DB query:', type, dbStartStr, dbEndStr);
      const dbSummaries = db.getSummaries(type, dbStartStr, dbEndStr);
      console.log('DB summaries:', dbSummaries);
      dbSummaries.forEach(row => {
        dbData.total_alerts += row.total_alerts;
        dbData.valid_alerts += row.valid_alerts;
        dbData.invalid_alerts += row.invalid_alerts;
        dbData.total_alerts_fetched += row.total_alerts_fetched;
        dbData.total_alerts_downloaded += row.total_alerts_downloaded;
      });
    }
    // Combine
    const result = {
      total_alerts: folderData.total_alerts + dbData.total_alerts,
      valid_alerts: folderData.valid_alerts + dbData.valid_alerts,
      invalid_alerts: folderData.invalid_alerts + dbData.invalid_alerts,
      total_alerts_fetched: folderData.total_alerts_fetched + dbData.total_alerts_fetched,
      total_alerts_downloaded: folderData.total_alerts_downloaded + dbData.total_alerts_downloaded,
      date: { start: startDate, end: endDate },
      type,
      createdAt: new Date().toISOString()
    };
    res.json(result);
  } catch (error) {
    console.error('Error getting alert summary:', error);
    res.status(500).json({ error: 'Failed to get alert summary' });
  }
});

// Helper function to count entries in Excel file
const countExcelEntries = (date, type, isSafetyHazard = true) => {
  try {
    // For Safety Hazard: read invalid.xlsx (invalid → valid moves)
    // For False Positive: read valid.xlsx (valid → invalid moves)
    const fileName = isSafetyHazard ? 'invalid.xlsx' : 'valid.xlsx';
    const excelFilePath = path.join('posting', date, type, fileName);
    if (!fs.existsSync(excelFilePath)) {
      return 0;
    }
    const workbook = XLSX.readFile(excelFilePath);
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(worksheet);
    return data.length;
  } catch (error) {
    console.error(`Error reading Excel file for ${type} on ${date}:`, error);
    return 0;
  }
};

const countExcelEntriesInDateRange = (startDate, endDate, type, isSafetyHazard = true) => {
  let total = 0;
  let d = parseLocalDateStr(startDate);
  const end = parseLocalDateStr(endDate);
  while (d <= end) {
    const dateStr = toYYYYMMDDLocal(d);
    total += countExcelEntries(dateStr, type, isSafetyHazard);
    d.setDate(d.getDate() + 1);
  }
  return total;
};

// Helper function to generate accuracy report data
const generateAccuracyReportData = (startDate, endDate, editCore9Map, isSafetyHazardFlag) => {
  const alertTypes = ['phone', 'seatbelt', 'smoking', 'fatigue', 'distraction', 'abnormal'];
  const reportData = [];
  let totalAlerts = 0;
  let totalAlertsFetched = 0;
  let totalMarkedByModel = 0;
  let totalEditAITeam = 0;
  let totalEditCore9 = 0;
  let totalAfterEditCount = 0;

  // Process each alert type
  const RECENT_DAYS = parseInt(process.env.RECENT_DAYS || '20', 10);
  for (const type of alertTypes) {
      // Get summary data using the same logic as alert-summary API
      const today = new Date();
      const cutoff = new Date(today);
      cutoff.setDate(today.getDate() - RECENT_DAYS);
      cutoff.setHours(0, 0, 0, 0);
      
      // Local calendar dates (query must match selected day, not UTC-shifted day)
      const start = parseLocalDateStr(startDate);
      start.setHours(0, 0, 0, 0);
      const end = parseLocalDateStr(endDate);
      end.setHours(23, 59, 59, 999);
      
      let folderData = { total_alerts: 0, valid_alerts: 0, invalid_alerts: 0, total_alerts_fetched: 0, total_alerts_downloaded: 0 };
      let dbData = { total_alerts: 0, valid_alerts: 0, invalid_alerts: 0, total_alerts_fetched: 0, total_alerts_downloaded: 0 };
      
      // Folder data (recent days - accumulate across date range)
      const folderEnd = end >= cutoff ? end : cutoff;
      if (folderEnd >= cutoff && start <= folderEnd) {
        const folderStart = start >= cutoff ? start : cutoff;
        console.log(folderStart, folderEnd,"folderStart, folderEnd")
        const folderStartStr = toYYYYMMDDLocal(folderStart);
        const folderEndStr = toYYYYMMDDLocal(folderEnd);
        const validCount = countAlertsInDateRange(type, 'valid', folderStartStr, folderEndStr);
        const invalidCount = countAlertsInDateRange(type, 'invalid', folderStartStr, folderEndStr);
        const logStats = getAlertsFromLogs(type, folderStartStr, folderEndStr);
        
        folderData = {
          total_alerts: validCount + invalidCount,
          valid_alerts: validCount,
          invalid_alerts: invalidCount,
          total_alerts_fetched: logStats.totalFetched,
          total_alerts_downloaded: logStats.totalDownloaded
        };
      }
      
      // DB data (older than recent days - accumulate across date range)
      if (start < cutoff) {
        const dbStart = start;
        const dbEnd = end < cutoff ? end : new Date(cutoff.getTime() - 1);
        const dbStartStr = toYYYYMMDDLocal(dbStart);
        const dbEndStr = toYYYYMMDDLocal(dbEnd);
        const dbSummaries = db.getSummaries(type, dbStartStr, dbEndStr);
        dbSummaries.forEach(row => {
          dbData.total_alerts += row.total_alerts;
          dbData.valid_alerts += row.valid_alerts;
          dbData.invalid_alerts += row.invalid_alerts;
          dbData.total_alerts_fetched += row.total_alerts_fetched;
          dbData.total_alerts_downloaded += row.total_alerts_downloaded;
        });
      }
      
      // Combine folder and DB data
      const total_alerts = folderData.total_alerts + dbData.total_alerts;
      const valid_alerts = folderData.valid_alerts + dbData.valid_alerts;
      const invalid_alerts = folderData.invalid_alerts + dbData.invalid_alerts;
      // Keep total_alerts_fetched in sync with total_alerts so both counts are the same
      const total_alerts_fetched = total_alerts;
      const total_alerts_downloaded = folderData.total_alerts_downloaded + dbData.total_alerts_downloaded;
      
      // Count Edit_AI_Team from Excel files across date range
      const editAITeam = countExcelEntriesInDateRange(startDate, endDate, type, isSafetyHazardFlag);
      const editCore9 = editCore9Map[type];
      
      // For Safety Hazard: use valid_alerts, for False Positive: use invalid_alerts
      let markedByModel = isSafetyHazardFlag ? valid_alerts : invalid_alerts;
      markedByModel = markedByModel + editAITeam;
      
      // Calculate metrics
      const accuracyAITeam = (editAITeam + editCore9) > 0 
        ? ((editAITeam / (editAITeam + editCore9)) * 100).toFixed(2)
        : '0.00';
      
      const afterEditCount = Math.max(0, markedByModel - editAITeam - editCore9);
      const modelAccuracy = markedByModel > 0 
        ? ((afterEditCount / markedByModel) * 100).toFixed(1)
        : '0.0';
      
      // Format type label
      const typeLabels = {
        phone: 'Phone',
        seatbelt: 'Seatbelt',
        smoking: 'Smoking',
        fatigue: 'Fatigue',
        distraction: 'Distracted',
        abnormal: 'Abnormal'
      };
      
      reportData.push({
        type: typeLabels[type],
        total_alerts_fetched,
        total_alerts,
        marked_by_model: markedByModel,
        edit_ai_team: editAITeam,
        accuracy_ai_team: parseFloat(accuracyAITeam),
        edit_core9: editCore9,
        after_edit_count: afterEditCount,
        model_accuracy: parseFloat(modelAccuracy)
      });
      
      // Accumulate totals (totalAlertsFetched kept same as totalAlerts)
      totalAlerts += total_alerts;
      totalAlertsFetched += total_alerts;
      totalMarkedByModel += markedByModel;
      totalEditAITeam += editAITeam;
      totalEditCore9 += editCore9;
      totalAfterEditCount += afterEditCount;
    }
    
    // Calculate totals
    const totalAccuracyAITeam = (totalEditAITeam + totalEditCore9) > 0
      ? ((totalEditAITeam / (totalEditAITeam + totalEditCore9)) * 100).toFixed(2)
      : '0.00';
    
    const totalModelAccuracy = totalMarkedByModel > 0
      ? ((totalAfterEditCount / totalMarkedByModel) * 100).toFixed(1)
      : '0.0';
    
    return {
      reportData,
      totals: {
        totalAlerts,
        totalAlertsFetched,
        totalMarkedByModel,
        totalEditAITeam,
        totalEditCore9,
        totalAfterEditCount,
        totalAccuracyAITeam: parseFloat(totalAccuracyAITeam),
        totalModelAccuracy: parseFloat(totalModelAccuracy)
      },
      markedByModelLabel: isSafetyHazardFlag ? 'SH Marked by Model' : 'FP Marked by Model',
      modelAccuracyLabel: isSafetyHazardFlag ? 'Accuracy of Model (SH)' : 'Accuracy of Model (FP)'
    };
};

// API endpoint for accuracy report - returns JSON data and saves to database
app.get('/api/accuracy-report', async (req, res) => {
  const { startDate, endDate, edit_core9_phone, edit_core9_seatbelt, edit_core9_smoking, edit_core9_fatigue, edit_core9_distraction, edit_core9_abnormal, isSafetyHazard } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  // Parse isSafetyHazard flag (default to true for backward compatibility)
  const isSafetyHazardFlag = isSafetyHazard === 'false' ? false : true;

  try {
    db.init();
    const editCore9Map = {
      phone: parseInt(edit_core9_phone || '0', 10),
      seatbelt: parseInt(edit_core9_seatbelt || '0', 10),
      smoking: parseInt(edit_core9_smoking || '0', 10),
      fatigue: parseInt(edit_core9_fatigue || '0', 10),
      distraction: parseInt(edit_core9_distraction || '0', 10),
      abnormal: parseInt(edit_core9_abnormal || '0', 10),
    };

    // Check if report already exists
    const existingReport = db.getAccuracyReport(startDate, endDate, isSafetyHazardFlag);
    const isUpdate = existingReport !== null;
    
    // Generate report data with new editCore9 values
    const reportResult = generateAccuracyReportData(startDate, endDate, editCore9Map, isSafetyHazardFlag);
    
    // Do not create/save report when both total alerts counts are 0
    const totalAlertsFetched = reportResult.totals.totalAlertsFetched ?? 0;
    const totalAlerts = reportResult.totals.totalAlerts ?? 0;
    const hasNoAlerts = totalAlertsFetched === 0 && totalAlerts === 0;
    
    if (!hasNoAlerts) {
      // Save to database (INSERT OR REPLACE will update if exists)
      db.insertAccuracyReport(startDate, endDate, isSafetyHazardFlag, reportResult.reportData, editCore9Map);
    } else if (isUpdate) {
      // If it's an update but now has no alerts, delete the existing record
      db.deleteAccuracyReport(startDate, endDate, isSafetyHazardFlag);
    }
    
    // Return JSON response
    res.json({
      success: true,
      isUpdate,
      startDate,
      endDate,
      isSafetyHazard: isSafetyHazardFlag,
      reportData: reportResult.reportData,
      totals: reportResult.totals,
      markedByModelLabel: reportResult.markedByModelLabel,
      modelAccuracyLabel: reportResult.modelAccuracyLabel
    });
  } catch (error) {
    console.error('Error generating accuracy report:', error);
    res.status(500).json({ error: 'Failed to generate accuracy report' });
  }
});

// API endpoint to download accuracy report as Excel
app.get('/api/accuracy-report/download', async (req, res) => {
  const { startDate, endDate, edit_core9_phone, edit_core9_seatbelt, edit_core9_smoking, edit_core9_fatigue, edit_core9_distraction, edit_core9_abnormal, isSafetyHazard } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  const isSafetyHazardFlag = isSafetyHazard === 'false' ? false : true;

  try {
    db.init();
    const editCore9Map = {
      phone: parseInt(edit_core9_phone || '0', 10),
      seatbelt: parseInt(edit_core9_seatbelt || '0', 10),
      smoking: parseInt(edit_core9_smoking || '0', 10),
      fatigue: parseInt(edit_core9_fatigue || '0', 10),
      distraction: parseInt(edit_core9_distraction || '0', 10),
      abnormal: parseInt(edit_core9_abnormal || '0', 10),
    };

    // Generate report data
    const reportResult = generateAccuracyReportData(startDate, endDate, editCore9Map, isSafetyHazardFlag);
    
    // Create Excel workbook
    const workbook = XLSX.utils.book_new();
    
    // Format dates for display
    const formatDateForDisplay = (dateStr) => {
      const date = new Date(dateStr);
      const day = String(date.getDate()).padStart(2, '0');
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    };
    
    // Prepare data for Excel
    const excelData = [
      [`Date Range: ${formatDateForDisplay(startDate)} - ${formatDateForDisplay(endDate)}`],
      [`Report Type: ${isSafetyHazardFlag ? 'Safety Hazard' : 'False Positive'}`],
      [], // Empty row
      ['Alert Type', 'Total Alerts', 'Total Processed by Model', reportResult.markedByModelLabel, 'Edit by AI Team', 'Accuracy of AI Team', 'Edit by Core9 Team', 'After Edit Count', reportResult.modelAccuracyLabel]
    ];
    
    // Add data rows
    reportResult.reportData.forEach(row => {
      excelData.push([
        row.type,
        row.total_alerts_fetched,
        row.total_alerts,
        row.marked_by_model,
        row.edit_ai_team,
        `${row.accuracy_ai_team}%`,
        row.edit_core9,
        row.after_edit_count,
        `${row.model_accuracy}%`
      ]);
    });
    
    // Add totals row
    excelData.push([
      'Total',
      reportResult.totals.totalAlertsFetched,
      reportResult.totals.totalAlerts,
      reportResult.totals.totalMarkedByModel,
      reportResult.totals.totalEditAITeam,
      `${reportResult.totals.totalAccuracyAITeam}%`,
      reportResult.totals.totalEditCore9,
      reportResult.totals.totalAfterEditCount,
      `${reportResult.totals.totalModelAccuracy}%`
    ]);
    
    // Create worksheet
    const worksheet = XLSX.utils.aoa_to_sheet(excelData);
    
    // Merge cells for date range and report type headers
    if (!worksheet['!merges']) worksheet['!merges'] = [];
    worksheet['!merges'].push(
      { s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }, // Merge date range row
      { s: { r: 1, c: 0 }, e: { r: 1, c: 8 } }  // Merge report type row
    );
    
    // Set column widths
    const colWidths = [
      { wch: 12 }, { wch: 12 }, { wch: 22 }, { wch: 18 },
      { wch: 15 }, { wch: 18 }, { wch: 18 }, { wch: 15 }, { wch: 22 }
    ];
    worksheet['!cols'] = colWidths;
    
    // Add worksheet to workbook
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Accuracy Report');
    
    // Generate Excel file buffer
    const excelBuffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    
    // Set response headers
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=accuracy_report_${startDate}_${endDate}.xlsx`);
    
    // Send Excel file
    res.send(excelBuffer);
  } catch (error) {
    console.error('Error generating accuracy report Excel:', error);
    res.status(500).json({ error: 'Failed to generate accuracy report Excel' });
  }
});

// API endpoint to get saved accuracy report (exact match)
app.get('/api/accuracy-report/saved', async (req, res) => {
  const { startDate, endDate, isSafetyHazard } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  try {
    db.init();
    const isSafetyHazardFlag = isSafetyHazard === 'false' ? false : true;
    const savedReport = db.getAccuracyReport(startDate, endDate, isSafetyHazardFlag);
    
    if (savedReport) {
      res.json({
        success: true,
        report: savedReport
      });
    } else {
      res.json({
        success: false,
        message: 'No saved report found for the specified date range and type'
      });
    }
  } catch (error) {
    console.error('Error retrieving saved accuracy report:', error);
    res.status(500).json({ error: 'Failed to retrieve saved report' });
  }
});

// Saved Core9 edit counts (dataTeam) — same date range + SH/FP key as accuracy reports
app.get('/api/accuracy-edit-inputs', async (req, res) => {
  const { startDate, endDate, isSafetyHazard } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }
  try {
    db.init();
    const isSafetyHazardFlag = isSafetyHazard === 'false' ? false : true;
    const row = db.getAccuracyEditInputs(startDate, endDate, isSafetyHazardFlag);
    if (row) {
      res.json({ success: true, editCore9: row.edit_core9_data });
    } else {
      res.json({ success: false, message: 'No saved edit inputs for this range' });
    }
  } catch (error) {
    console.error('Error retrieving accuracy edit inputs:', error);
    res.status(500).json({ error: 'Failed to retrieve edit inputs' });
  }
});

app.post('/api/accuracy-edit-inputs', async (req, res) => {
  const { startDate, endDate, isSafetyHazard, editCore9 } = req.body || {};
  if (!startDate || !endDate || editCore9 === undefined || editCore9 === null) {
    return res.status(400).json({ error: 'startDate, endDate, and editCore9 are required' });
  }
  try {
    db.init();
    const isSafetyHazardFlag = isSafetyHazard === false ? false : true;
    const existing = db.getAccuracyEditInputs(startDate, endDate, isSafetyHazardFlag);
    if (existing) {
      return res.status(409).json({
        error: 'Edit counts already exist for this date range and type. Updates are not allowed.'
      });
    }
    const keys = ['phone', 'seatbelt', 'smoking', 'fatigue', 'distraction', 'abnormal'];
    const normalized = {};
    for (const k of keys) {
      const v = editCore9[k];
      const n = typeof v === 'number' ? v : parseInt(String(v), 10);
      normalized[k] = !isNaN(n) && n >= 0 ? Math.floor(n) : 0;
    }
    db.upsertAccuracyEditInputs(startDate, endDate, isSafetyHazardFlag, normalized);
    res.json({ success: true, editCore9: normalized });
  } catch (error) {
    console.error('Error saving accuracy edit inputs:', error);
    res.status(500).json({ error: 'Failed to save edit inputs' });
  }
});

// Get actual alert counts for a single day (all alert types), using same folder/DB logic as accuracy report
// Returns total, safetyHazard, falsePositive, and per-category counts (phone, seatbelt, etc.)
const getActualCountsForDay = (dateStr) => {
  const RECENT_DAYS = parseInt(process.env.RECENT_DAYS || '20', 10);
  const alertTypes = ['phone', 'seatbelt', 'smoking', 'fatigue', 'distraction', 'abnormal'];
  let valid = 0;
  let invalid = 0;
  const byCategory = { phone: 0, seatbelt: 0, smoking: 0, fatigue: 0, distraction: 0, abnormal: 0 };
  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setDate(today.getDate() - RECENT_DAYS);
  cutoff.setHours(0, 0, 0, 0);
  const dayDate = parseLocalDateStr(dateStr);

  for (const type of alertTypes) {
    let typeValid = 0;
    let typeInvalid = 0;
    if (dayDate >= cutoff) {
      typeValid = countAlertsInDateRange(type, 'valid', dateStr, dateStr);
      typeInvalid = countAlertsInDateRange(type, 'invalid', dateStr, dateStr);
    } else {
      const dbSummaries = db.getSummaries(type, dateStr, dateStr);
      dbSummaries.forEach(row => {
        typeValid += row.valid_alerts || 0;
        typeInvalid += row.invalid_alerts || 0;
      });
    }
    valid += typeValid;
    invalid += typeInvalid;
    byCategory[type] = typeValid + typeInvalid;
  }
  const total = valid + invalid;
  return { date: dateStr, total, safetyHazard: valid, falsePositive: invalid, ...byCategory };
};

// Parse YYYY-MM-DD as local calendar date (avoids timezone shifting)
// const parseLocalDate = (dateStr) => {
//   const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
//   return new Date(y, m - 1, d);
// };

// Get actual counts for each calendar day in [startDate, endDate] (inclusive)
// Uses local date parsing so 2025-12-19 to 2025-12-21 returns exactly 19, 20, 21
const getDailyActualCounts = (startDate, endDate) => {
  const start = parseLocalDate(startDate);
  const end = parseLocalDate(endDate);
  const actualCounts = [];
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (d <= endDay) {
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    actualCounts.push(getActualCountsForDay(dateStr));
    d.setDate(d.getDate() + 1);
  }
  return actualCounts;
};

// API endpoint to get actual daily counts for the selected date range (for graph by calendar day)
app.get('/api/accuracy-report/daily-counts', async (req, res) => {
  const { startDate, endDate } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }
  try {
    db.init();
    const actualCounts = getDailyActualCounts(startDate, endDate);
    res.json({ success: true, actualCounts });
  } catch (error) {
    console.error('Error retrieving daily counts:', error);
    res.status(500).json({ error: 'Failed to retrieve daily counts' });
  }
});

// API endpoint to get all reports within a date range
app.get('/api/accuracy-report/in-range', async (req, res) => {
  const { startDate, endDate, isSafetyHazard } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }

  try {
    db.init();
    const isSafetyHazardFlag = isSafetyHazard === 'false' ? false : true;
    const reports = db.getReportsInDateRange(startDate, endDate, isSafetyHazardFlag);
    
    res.json({
      success: true,
      reports: reports
    });
  } catch (error) {
    console.error('Error retrieving reports in date range:', error);
    res.status(500).json({ error: 'Failed to retrieve reports' });
  }
});

const RECENT_DAYS = parseInt(process.env.RECENT_DAYS || '20', 10);
// Helper to parse YYYY-MM-DD as a local date
function parseLocalDate(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

app.get('/api/alert-time-series', async (req, res) => {
  const { type, startDate, endDate, startTime, endTime } = req.query;
  const basePath = path.join(FRAMES_BASE_PATH, type);
  try {
    const startDay = parseLocalDate(startDate);
    const endDay = parseLocalDate(endDate);
    startDay.setHours(0, 0, 0, 0);
    endDay.setHours(0, 0, 0, 0);
    const isSingleDay = startDay.getTime() === endDay.getTime();
    let timeSeriesData = [];
    const today = new Date();
    const cutoff = new Date(today);
    cutoff.setDate(today.getDate() - RECENT_DAYS);
    cutoff.setHours(0, 0, 0, 0);
    db.init();
    if (isSingleDay) {
      // Only support hourly data from folders (not DB)
      const dateFolder = format(startDay, 'yyyy-MM-dd');
      if (startDay >= cutoff) {
        const validPath = path.join(basePath, dateFolder, 'valid');
        const invalidPath = path.join(basePath, dateFolder, 'invalid');
        const hourlyCounts = {};
        for (let hour = 0; hour < 24; hour++) {
          const hourStr = hour.toString().padStart(2, '0');
          hourlyCounts[hourStr] = { valid: new Set(), invalid: new Set() };
        }
        if (fs.existsSync(validPath)) {
          const alertFolders = fs.readdirSync(validPath)
            .filter(item => {
              const itemPath = path.join(validPath, item);
              return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
            });
          for (const alertFolder of alertFolders) {
            const alertPath = path.join(validPath, alertFolder);
            const files = fs.readdirSync(alertPath)
              .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif)$/i.test(file));
            if (files.length > 0) {
              const file = files[0];
              const parts = file.split('_');
              if (parts.length >= 3) {
                const timePart = parts[2].split('.')[0];
                const hour = timePart.substring(0, 2);
                
                // Apply time filtering if time parameters are provided
                if (startTime && endTime) {
                  const alertTimestamp = getTimeFromFirstImage(alertPath);
                  if (alertTimestamp && !isTimeInRange(alertTimestamp, startTime, endTime)) {
                    continue; // Skip this alert if it's not within the time range
                  }
                }
                
                hourlyCounts[hour].valid.add(alertFolder);
              }
            }
          }
        }
        if (fs.existsSync(invalidPath)) {
          const alertFolders = fs.readdirSync(invalidPath)
            .filter(item => {
              const itemPath = path.join(invalidPath, item);
              return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
            });
          for (const alertFolder of alertFolders) {
            const alertPath = path.join(invalidPath, alertFolder);
            const files = fs.readdirSync(alertPath)
              .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif)$/i.test(file));
            if (files.length > 0) {
              const file = files[0];
              const parts = file.split('_');
              if (parts.length >= 3) {
                const timePart = parts[2].split('.')[0];
                const hour = timePart.substring(0, 2);
                
                // Apply time filtering if time parameters are provided
                if (startTime && endTime) {
                  const alertTimestamp = getTimeFromFirstImage(alertPath);
                  if (alertTimestamp && !isTimeInRange(alertTimestamp, startTime, endTime)) {
                    continue; // Skip this alert if it's not within the time range
                  }
                }
                
                hourlyCounts[hour].invalid.add(alertFolder);
              }
            }
          }
        }
        for (let hour = 0; hour < 24; hour++) {
          const hourStr = hour.toString().padStart(2, '0');
          const validCount = hourlyCounts[hourStr].valid.size;
          const invalidCount = hourlyCounts[hourStr].invalid.size;
          timeSeriesData.push({
            time: `${hourStr}:00`,
            total: validCount + invalidCount,
            valid: validCount,
            invalid: invalidCount
          });
        }
      } else {
        for (let hour = 0; hour < 24; hour++) {
          const hourStr = hour.toString().padStart(2, '0');
          timeSeriesData.push({
            time: `${hourStr}:00`,
            total: 0,
            valid: 0,
            invalid: 0
          });
        }
      }
    } else {
      // Daily data for multiple days
      let currentDate = new Date(startDay);
      while (currentDate <= endDay) {
        const dateStr = format(currentDate, 'yyyy-MM-dd');
        if (currentDate >= cutoff) {
          const validPath = path.join(basePath, dateStr, 'valid');
          const invalidPath = path.join(basePath, dateStr, 'invalid');
          const validAlertIds = new Set();
          const invalidAlertIds = new Set();
          if (fs.existsSync(validPath)) {
            const alertFolders = fs.readdirSync(validPath)
              .filter(item => {
                const itemPath = path.join(validPath, item);
                return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
              });
            alertFolders.forEach(alertId => validAlertIds.add(alertId));
          }
          if (fs.existsSync(invalidPath)) {
            const alertFolders = fs.readdirSync(invalidPath)
              .filter(item => {
                const itemPath = path.join(invalidPath, item);
                return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
              });
            alertFolders.forEach(alertId => invalidAlertIds.add(alertId));
          }
          timeSeriesData.push({
            time: format(currentDate, 'MMM dd'),
            total: validAlertIds.size + invalidAlertIds.size,
            valid: validAlertIds.size,
            invalid: invalidAlertIds.size
          });
        } else {
          // Read from DB
          const dbSummaries = db.getSummaries(type, dateStr, dateStr);
          let valid = 0, invalid = 0, total = 0;
          if (dbSummaries.length > 0) {
            valid = dbSummaries[0].valid_alerts;
            invalid = dbSummaries[0].invalid_alerts;
            total = dbSummaries[0].total_alerts;
          }
          timeSeriesData.push({
            time: format(currentDate, 'MMM dd'),
            total,
            valid,
            invalid
          });
        }
        currentDate.setDate(currentDate.getDate() + 1);
      }
    }
    res.json(timeSeriesData);
  } catch (error) {
    console.error('Error fetching time series data:', error);
    res.status(500).json({ error: 'Failed to fetch time series data' });
  }
});

// API endpoint to get logs by date range
app.get('/api/logs/date-range', async(req, res) => {
  const { startDate, endDate, category = 'seatbelt' } = req.query;
  const numericPage = Math.max(1, parseInt(req.query.page, 10) || 1);
  const numericLimit = Math.max(1, parseInt(req.query.limit, 10) || 30);

  try {
    const categoryPath = path.join(LOGS_BASE_PATH, category);
    if (!fs.existsSync(categoryPath)) {
      console.log(`Category directory not found: ${categoryPath}`);
      return res.json({ logs: [], total: 0, totalPages: 0 });
    }

    // Parse the date range
    const startDateTime = new Date(startDate);
    startDateTime.setHours(0, 0, 0, 0);

    const endDateTime = new Date(endDate);
    endDateTime.setHours(23, 59, 59, 999);

    // Get all date folders
    const dateFolders = fs.readdirSync(categoryPath)
      .filter(item => {
        const itemPath = path.join(categoryPath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      })
      .filter(dateFolder => {
        const folderDate = new Date(dateFolder);
        return folderDate >= startDateTime && folderDate <= endDateTime;
      });

    const logs = await Promise.all(dateFolders.map(async dateFolder => {
      const dateFolderPath = path.join(categoryPath, dateFolder);
      const files = fs.readdirSync(dateFolderPath);
      
      // Find both the main log and retry log files
      const mainLogFile = files.find(file => file === `${category}.log`);
      const retryLogFile = files.find(file => file === `retry_${category}.log`);
      
      const logEntries = [];
      
      // Process main log file first
      if (mainLogFile) {
        const logPath = path.join(dateFolderPath, mainLogFile);
        const content = fs.readFileSync(logPath, 'utf8');
        const lines = content.split('\n').filter(line => line.trim());
        const lastThreeLines = lines.slice(-3).join('\n');

        logEntries.push({
          filename: mainLogFile,
          path: path.join(categoryPath, dateFolder, mainLogFile),
          lastThreeLines
        });
      }
      
      // Process retry log file second
      if (retryLogFile) {
        const logPath = path.join(dateFolderPath, retryLogFile);
        const content = fs.readFileSync(logPath, 'utf8');
        const lines = content.split('\n').filter(line => line.trim());
        const lastThreeLines = lines.slice(-3).join('\n');

        logEntries.push({
          filename: retryLogFile,
          path: path.join(categoryPath, dateFolder, retryLogFile),
          lastThreeLines
        });
      }

      return {
        date: dateFolder,
        logs: logEntries
      };
    }));

    const totalLogs = logs.length;
    const totalPages = Math.ceil(totalLogs / numericLimit);
    const startIndex = (numericPage - 1) * numericLimit;
    const paginatedLogs = logs.slice(startIndex, startIndex + numericLimit);

    res.json({
      logs: paginatedLogs,
      total: totalLogs,
      totalPages: totalPages
    });

  } catch (error) {
    console.error('Error reading logs directory:', error);
    res.status(500).json({ error: 'Failed to read logs directory' });
  }
});

// API endpoint to get log content
app.get('/api/logs/content', (req, res) => {
  const { date, category = 'seatbelt', filename } = req.query;

  if (!date || !filename) {
    return res.status(400).json({ error: 'Date and filename are required' });
  }

  const dateFolderPath = path.join(LOGS_BASE_PATH, category, date);

  try {
    if (!fs.existsSync(dateFolderPath)) {
      return res.status(404).json({ error: 'Date folder not found' });
    }

    const logPath = path.join(dateFolderPath, filename);

    if (!fs.existsSync(logPath)) {
      return res.status(404).json({ error: 'Log file not found' });
    }

    const content = fs.readFileSync(logPath, 'utf8');
    res.json({ content });
  } catch (error) {
    console.error('Error reading log file:', error);
    res.status(500).json({ error: 'Failed to read log file' });
  }
});

// API endpoint to get available categories
app.get('/api/logs/categories', (req, res) => {
  try {
    if (!fs.existsSync(LOGS_BASE_PATH)) {
      return res.json({ categories: [] });
    }

    const categories = fs.readdirSync(LOGS_BASE_PATH)
      .filter(item => {
        const itemPath = path.join(LOGS_BASE_PATH, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      });

    res.json({ categories });
  } catch (error) {
    console.error('Error reading categories:', error);
    res.status(500).json({ error: 'Failed to read categories' });
  }
});

// Add this helper function to get class labels
const getClassLabel = (type, newStatus, classValue) => {
  const classOptions = {
    'fatigue': {
      'valid': [
        { value: '0', label: 'Drowsy' },
        { value: '1', label: 'Yawning' },
        { value: '5-0', label: 'Drowsy-GPS Fluctuation' },
        { value: '5-1', label: 'Yawning-GPS Fluctuation' },
        { value: '6-0', label: 'Drowsy-Very low speed' },
        { value: '6-1', label: 'Yawning-Very low speed' },
      ],
      'invalid': [
        { value: '2', label: 'Normal' },
        { value: '3', label: 'Looking down' },
        { value: '4', label: 'Using phone' }
      ]
    },
    'distraction': {
      'valid': [
        { value: '1', label: 'Distracted Left' },
        { value: '2', label: 'Distracted Right' },
        { value: '3-1', label: 'Distracted Left-GPS Fluctuation' },
        { value: '3-2', label: 'Distracted Right-GPS Fluctuation' },
        { value: '5-1', label: 'Distracted Left-Very Low Speed' },
        { value: '5-2', label: 'Distracted Right-Very Low Speed' },
      ],
      'invalid': [
        { value: '0', label: 'Not Distracted' },
        { value: '4', label: 'Distracted Low Speed' },
        { value: 'missing attachment', label: 'Missing Attachment' }
      ]
    },
    'abnormal': {
      'valid': [
        { value: '2', label: 'Looking Back' },
        { value: '2-1', label: 'Looking Back-GPS Fluctuation' },
        { value: '3', label: 'Looking Back-Low Speed' },
        { value: '4', label: 'Camera Misalignment/Driver not Present' },
        { value: '5', label: 'Face out of Frame' },
        { value: '6', label: 'Hand on Face' },
        { value: '7', label: 'Eat & Drink' },
        { value: '8', label: 'Hanging Object' }
      ],
      'invalid': [
        { value: '0', label: 'Not Abnormal Behavior' },
        { value: '2-2', label: 'Looking Back-Very Low Speed' },
        
      ]
    }
  };

  const options = classOptions[type]?.[newStatus] || [];
  const option = options.find(opt => opt.value === classValue);
  return option ? option.label : classValue;
};

// Add this helper function to create/append Excel file
const createOrAppendExcelFile = (type, date, newStatus, alertId, classValue, dateTime, driverId = null, isUpdate = false) => {
  try {
    const excelDir = path.join('posting', date, type);
    const excelFileName = isUpdate ? `update_${newStatus}.xlsx` : `${newStatus}.xlsx`;
    const excelFilePath = path.join(excelDir, excelFileName);
    
    // Create directory if it doesn't exist
    if (!fs.existsSync(excelDir)) {
      fs.mkdirSync(excelDir, { recursive: true });
    }
    
    let workbook;
    let worksheet;
    let data = [];
    
    // Check if file exists
    if (fs.existsSync(excelFilePath)) {
      // Read existing file
      workbook = XLSX.readFile(excelFilePath);
      worksheet = workbook.Sheets[workbook.SheetNames[0]];
      data = XLSX.utils.sheet_to_json(worksheet);
    } else {
      // Create new workbook
      workbook = XLSX.utils.book_new();
    }
    
    // Get class label - use the classValue directly for non-fatigue/distraction types
    let classLabel;
    if (type === 'fatigue' || type === 'distraction' || type === 'abnormal') {
      classLabel = getClassLabel(type, newStatus, classValue);
    } else {
      // For other types, use simple mapping
      classLabel = getSimpleClassLabel(type, newStatus, classValue);
    }
    
    // Format current timestamp as dd/mm/yyyy hh:mm:ss
    const now = new Date();
    const day = String(now.getDate()).padStart(2, '0');
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const year = now.getFullYear();
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const formattedTimestamp = `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
    
    // Add new entry
    const newEntry = {
      'VaId': alertId,
      'Class': classLabel,
      'Date': dateTime,
      'Type': type,
      'Status': newStatus,
      'Timestamp': formattedTimestamp
    };
    
    // Add driverId if provided
    if (driverId) {
      newEntry['driverId'] = driverId;
    }
    
    data.push(newEntry);
    
    // Create new worksheet with updated data
    worksheet = XLSX.utils.json_to_sheet(data);
    
    // Add worksheet to workbook
    if (workbook.SheetNames.length === 0) {
      workbook.SheetNames.push('Sheet1');
    }
    workbook.Sheets[workbook.SheetNames[0]] = worksheet;
    
    // Write file
    XLSX.writeFile(workbook, excelFilePath);
    
    console.log(`Excel file updated: ${excelFilePath}`);
  } catch (error) {
    console.error('Error creating/updating Excel file:', error);
    // Don't fail the move operation if Excel update fails
  }
};

// Add this helper function for simple class labels
const getSimpleClassLabel = (type, newStatus, classValue) => {
  const simpleLabels = {
    'smoking': {
      'valid': { '0': 'Safety Hazard' },
      'invalid': { '1': 'False Positive' }
    },
    'seatbelt': {
      'valid': { '0': 'No Seatbelt' },
      'invalid': { '1': 'Wearing Seatbelt' }
    },
    'abnormal': {
      'valid': { '0': 'Safety Hazard' },
      'invalid': { '1': 'False Positive' }
    },
    'phone': {
      'valid': { '0': 'Using Phone' },
      'invalid': { '1': 'Not Using Phone' }
    }
  };

  return simpleLabels[type]?.[newStatus]?.[classValue] || 'Unknown';
};

// Modify the move-alert API to include all types
app.post('/api/move-alert', (req, res) => {
  const { alertId, date, type, newStatus, newClass, dateTime } = req.body;
  
  if (!alertId || !date || !type || !newStatus) {
    return res.status(400).json({ error: 'AlertId, date, type, and newStatus are required' });
  }

  if (!['valid', 'invalid'].includes(newStatus)) {
    return res.status(400).json({ error: 'newStatus must be either "valid" or "invalid"' });
  }

  const currentStatus = newStatus === 'valid' ? 'invalid' : 'valid';
  const sourcePath = path.join(FRAMES_BASE_PATH, type, date, currentStatus, alertId);
  const targetPath = path.join(FRAMES_BASE_PATH, type, date, newStatus, alertId);

  try {
    // Check if source folder exists
    if (!fs.existsSync(sourcePath)) {
      return res.status(404).json({ error: 'Source alert folder not found' });
    }

    // Create target directory if it doesn't exist
    const targetDir = path.join(FRAMES_BASE_PATH, type, date, newStatus);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // Check if target already exists
    if (fs.existsSync(targetPath)) {
      // If target exists, simply delete the source
      fs.rmSync(sourcePath, { recursive: true, force: true });
      console.log(`Alert ${alertId} already exists in target, deleted from source ${currentStatus}`);
      res.json({ 
        success: true, 
        message: `Alert already exists in target, deleted from source ${currentStatus}` 
      });
    } else {
      // Extract driver_id from info.txt BEFORE moving (from source path)
      let driverId = null;
      try {
        driverId = getDriverIdFromInfoTxt(sourcePath);
      } catch (driverIdError) {
        console.error('Error extracting driver_id:', driverIdError);
        // Continue without driverId
      }
      
      // Move the folder
      fs.renameSync(sourcePath, targetPath);
      
      // If newClass is provided, rename all image files to update the class value
      if (newClass && (type === 'fatigue' || type === 'distraction' || type === 'abnormal')) {
        try {
          const files = fs.readdirSync(targetPath)
            .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file));
          
          for (const file of files) {
            const filePath = path.join(targetPath, file);
            const parts = file.split('_');
            
            // Update the class value at index 6 (0-based)
            if (parts.length > 6) {
              // Get the current class and extension
              const classWithExtension = parts[6] || '';
              const extension = classWithExtension.substring(classWithExtension.lastIndexOf('.'));
              
              // Replace with new class value
              parts[6] = newClass + extension;
              
              const newFileName = parts.join('_');
              const newFilePath = path.join(targetPath, newFileName);
              fs.renameSync(filePath, newFilePath);
            }
          }
          
          console.log(`Updated class values to ${newClass} for alert ${alertId}`);
        } catch (classError) {
          console.error('Error updating class values:', classError);
          // Don't fail the move operation if class update fails
        }
      }
      
      // Create/append Excel file for all alert types
      if (type === 'fatigue' || type === 'distraction' || type === 'abnormal') {
        // For fatigue, distraction, and abnormal, use the newClass parameter
        createOrAppendExcelFile(type, date, newStatus, alertId, newClass, dateTime, driverId);
      } else {
        // For other types (smoking, seatbelt, phone), use default class values
        const defaultClass = getDefaultClassForType(type, newStatus);
        createOrAppendExcelFile(type, date, newStatus, alertId, defaultClass, dateTime, driverId);
      }
      
      console.log(`Successfully moved alert ${alertId} from ${currentStatus} to ${newStatus}`);
      res.json({ 
        success: true, 
        message: `Alert moved successfully from ${currentStatus} to ${newStatus}` 
      });
    }
  } catch (error) {
    console.error('Error moving alert:', error);
    res.status(500).json({ error: 'Failed to move alert' });
  }
});

// API endpoint to update alert class without moving it
app.post('/api/update-alert-class', (req, res) => {
  const { alertId, date, type, status, newClass } = req.body;
  
  if (!alertId || !date || !type || !status || !newClass) {
    return res.status(400).json({ error: 'AlertId, date, type, status, and newClass are required' });
  }

  if (!['valid', 'invalid'].includes(status)) {
    return res.status(400).json({ error: 'status must be either "valid" or "invalid"' });
  }

  // Only allow class updates for fatigue, distraction, and abnormal
  if (type !== 'fatigue' && type !== 'distraction' && type !== 'abnormal') {
    return res.status(400).json({ error: 'Class updates are only supported for fatigue, distraction, and abnormal types' });
  }

  const alertFolderPath = path.join(FRAMES_BASE_PATH, type, date, status, alertId);

  try {
    // Check if alert folder exists
    if (!fs.existsSync(alertFolderPath)) {
      return res.status(404).json({ error: 'Alert folder not found' });
    }

    // Extract dateTime from alert folder (from info.txt or first image)
    let dateTime = null;
    try {
      // First try to get from info.txt
      const infoFilePath = path.join(alertFolderPath, 'info.txt');
      if (fs.existsSync(infoFilePath)) {
        const infoContent = fs.readFileSync(infoFilePath, 'utf8');
        const lines = infoContent.split('\n');
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (line.startsWith('alert_date_time=')) {
            const value = line.split('=')[1]?.trim();
            if (value) {
              dateTime = value; // Use the value as-is (format: "2024-01-15 10:01:00" or "2024-01-15T10:01:00")
              break;
            }
          }
        }
      }
      
      // If not found in info.txt, try to extract from first image filename
      if (!dateTime) {
        const files = fs.readdirSync(alertFolderPath)
          .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file));
        
        if (files.length > 0) {
          const firstImage = files[0];
          const parts = firstImage.split('_');
          const datePart = parts[1]; // Format: YYYYMMDD
          const timePart = parts[2] ? parts[2].split('.')[0] : null; // Format: HHMMSS
          
          if (datePart && timePart) {
            // Format as "YYYY-MM-DD HH:MM:SS"
            const year = datePart.substring(0, 4);
            const month = datePart.substring(4, 6);
            const day = datePart.substring(6, 8);
            const hour = timePart.substring(0, 2);
            const minute = timePart.substring(2, 4);
            const second = timePart.substring(4, 6);
            dateTime = `${month}/${day}/${year} ${hour}:${minute}:${second}`;
          }
        }
      }
    } catch (dateTimeError) {
      console.error('Error extracting dateTime:', dateTimeError);
      // Continue without dateTime - Excel entry will still be created
    }

    // Update class value in all image filenames
    try {
      const files = fs.readdirSync(alertFolderPath)
        .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file));
      
      let updatedCount = 0;
      for (const file of files) {
        const filePath = path.join(alertFolderPath, file);
        const parts = file.split('_');
        
        // Update the class value at index 6 (0-based)
        if (parts.length > 6) {
          // Get the current class and extension
          const classWithExtension = parts[6] || '';
          const extension = classWithExtension.substring(classWithExtension.lastIndexOf('.'));
          
          // Replace with new class value
          parts[6] = newClass + extension;
          
          const newFileName = parts.join('_');
          const newFilePath = path.join(alertFolderPath, newFileName);
          
          // Only rename if the filename actually changed
          if (file !== newFileName) {
            fs.renameSync(filePath, newFilePath);
            updatedCount++;
          }
        }
      }
      
      console.log(`Updated class values to ${newClass} for ${updatedCount} images in alert ${alertId}`);
      
      // Extract driver_id from info.txt
      let driverId = null;
      try {
        driverId = getDriverIdFromInfoTxt(alertFolderPath);
      } catch (driverIdError) {
        console.error('Error extracting driver_id:', driverIdError);
        // Continue without driverId
      }
      
      // Create/append Excel file for fatigue, distraction, and abnormal
      if (type === 'fatigue' || type === 'distraction' || type === 'abnormal') {
        // Use extracted dateTime or fallback to current date/time if not available
        const dateTimeToUse = dateTime || new Date().toISOString().replace('T', ' ').substring(0, 19);
        createOrAppendExcelFile(type, date, status, alertId, newClass, dateTimeToUse, driverId, true);
      }
      
      res.json({ 
        success: true, 
        message: `Successfully updated class to ${newClass} for ${updatedCount} images`,
        updatedCount: updatedCount
      });
    } catch (classError) {
      console.error('Error updating class values:', classError);
      res.status(500).json({ error: 'Failed to update class values', details: classError.message });
    }
  } catch (error) {
    console.error('Error updating alert class:', error);
    res.status(500).json({ error: 'Failed to update alert class' });
  }
});

// Add this helper function to get default class values for other types
const getDefaultClassForType = (type, newStatus) => {
  const defaultClasses = {
    'smoking': {
      'valid': '0', // Safety Hazard
      'invalid': '1' // False Positive
    },
    'seatbelt': {
      'valid': '0', // No Seatbelt
      'invalid': '1' // Wearing Seatbelt
    },
    'abnormal': {
      'valid': '0', // Safety Hazard
      'invalid': '1' // False Positive
    },
    'phone': {
      'valid': '0', // Using Phone
      'invalid': '1' // Not Using Phone
    }
  };

  return defaultClasses[type]?.[newStatus] || '0';
};

// Command execution endpoint
app.post('/api/execute-command', async (req, res) => {
  // Set a timeout of 2 hours for long-running commands
  // 2 hours = 2 * 60 * 60 * 1000 = 7200000 milliseconds
  // Note: If you have a reverse proxy (nginx, apache), you may also need to
  // configure its timeout settings (e.g., proxy_read_timeout, proxy_send_timeout)
  const timeout = 7200000; // 2 hours in milliseconds
  
  // Set a very long timeout for this specific route (2 hours = 7200000ms)
  // This prevents Express from timing out the HTTP connection
  req.setTimeout(timeout); // 2 hours
  res.setTimeout(timeout); // 2 hours
  
  const startTime = Date.now();
  
  try {
    const { command } = req.body;
    
    if (!command) {
      return res.status(400).json({ error: 'Command is required' });
    }

    // Split commands by newline and filter out empty lines
    const commands = command.split('\n').filter(cmd => cmd.trim());
    
    // Handle conda commands and combine all commands
    let finalCommand = commands.map(cmd => {
      if (cmd.includes('conda activate')) {
        // Convert conda activate to source activate
        const envName = cmd.split('conda activate')[1].trim();
        return `source activate ${envName}`;
      }
      return cmd;
    }).join(' && ');

    console.log(`[${new Date().toISOString()}] Executing command with timeout of ${timeout / 1000 / 60} minutes: ${finalCommand}`);

    // Execute the command in the specified directory
    // Note: Using exec with timeout option will automatically kill the process after timeout
    // We also set maxBuffer to handle large outputs (10MB)
    const execPromise = execAsync(finalCommand, {
      cwd: Command_path,
      timeout: timeout,
      maxBuffer: 1024 * 1024 * 10, // 10MB buffer for stdout/stderr
      shell: '/bin/bash'
    });

    // Wait for the command to complete (it will timeout after the specified duration)
    const { stdout, stderr } = await execPromise;
    
    const executionTime = ((Date.now() - startTime) / 1000 / 60).toFixed(2);
    console.log(`[${new Date().toISOString()}] Command completed in ${executionTime} minutes`);

    // Check if there's stderr output (non-fatal errors)
    if (stderr) {
      console.error(`Command stderr: ${stderr}`);
    }

    // Send response with output
    res.json({ 
      output: stdout || stderr || '',
      success: true,
      executionTimeMinutes: parseFloat(executionTime)
    });
  } catch (error) {
    const executionTime = ((Date.now() - startTime) / 1000 / 60).toFixed(2);
    console.error(`[${new Date().toISOString()}] Error executing command after ${executionTime} minutes:`, error);
    console.error('Error details:', {
      code: error.code,
      signal: error.signal,
      message: error.message,
      cmd: error.cmd,
      killed: error.killed,
      stdout: error.stdout ? error.stdout.substring(0, 500) : error.stdout, // Limit stdout in logs
      stderr: error.stderr ? error.stderr.substring(0, 500) : error.stderr  // Limit stderr in logs
    });
    
    // Handle timeout specifically
    // Node.js exec timeout will set error.signal to 'SIGTERM' when timeout occurs
    // error.code might be null or 'ETIMEDOUT'
    if (error.signal === 'SIGTERM' || error.code === 'ETIMEDOUT' || 
        (error.code === null && error.signal === 'SIGTERM') ||
        error.message.includes('timed out') || error.message.includes('timeout')) {
      
      res.status(408).json({ 
        error: `Command execution timed out after ${timeout / 1000 / 60} minutes (actual execution time: ${executionTime} minutes). The process has been terminated.`,
        timeout: true,
        timeoutMinutes: timeout / 1000 / 60,
        executionTimeMinutes: parseFloat(executionTime),
        details: 'If you need to run longer commands, consider using a terminal window or background process manager. Note: If you are behind a reverse proxy (nginx/apache), you may also need to configure proxy timeouts (e.g., proxy_read_timeout, proxy_send_timeout).'
      });
    } else if (error.code === 'ECONNRESET' || error.message.includes('ECONNRESET')) {
      // Handle connection reset (client disconnected or network issue)
      res.status(499).json({ 
        error: 'Client connection was reset. The command may have been terminated.',
        connectionReset: true,
        executionTimeMinutes: parseFloat(executionTime)
      });
    } else {
      // Other errors
      res.status(500).json({ 
        error: 'Failed to execute command',
        details: error.message,
        code: error.code,
        signal: error.signal,
        executionTimeMinutes: parseFloat(executionTime)
      });
    }
  }
});

// Documentation URL endpoint
app.get('/api/documentation-url', (req, res) => {
  res.json({ url: DOCUMENTATION_URL });
});

// Function to extract unique fleet names from previous day's alerts
function extractFleetNamesFromAlerts() {
  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 0, 0, 0);
    const dateStr = yesterday.toISOString().slice(0, 10); // Format: YYYY-MM-DD
    
    const alertTypes = ['phone', 'seatbelt', 'smoking', 'fatigue', 'distraction', 'abnormal'];
    const statuses = ['valid', 'invalid'];
    const fleetNamesSet = new Set();
    
    console.log(`Scanning alerts for date: ${dateStr}`);
    
    // Scan all alert types and statuses
    for (const type of alertTypes) {
      for (const status of statuses) {
        const alertsPath = path.join(FRAMES_BASE_PATH, type, dateStr, status);
        
        if (!fs.existsSync(alertsPath)) {
          continue;
        }
        
        // Get all alert folders
        const alertFolders = fs.readdirSync(alertsPath).filter(item => {
          const itemPath = path.join(alertsPath, item);
          return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
        });
        
        // Read info.txt from each alert folder
        for (const alertFolder of alertFolders) {
          const alertFolderPath = path.join(alertsPath, alertFolder);
          const infoFilePath = path.join(alertFolderPath, 'info.txt');
          
          if (fs.existsSync(infoFilePath)) {
            try {
              const infoContent = fs.readFileSync(infoFilePath, 'utf8');
              const lines = infoContent.split('\n');
              
              // Search for fleet_name= in any line
              for (const line of lines) {
                const trimmedLine = line.trim();
                if (trimmedLine.startsWith('fleet_name=')) {
                  const fleetName = trimmedLine.split('=')[1]?.trim();
                  if (fleetName && fleetName.length > 0) {
                    fleetNamesSet.add(fleetName);
                  }
                  break; // Found fleet_name, no need to continue
                }
              }
            } catch (readError) {
              console.error(`Error reading info.txt for ${alertFolder}:`, readError);
            }
          }
        }
      }
    }
    
    // Convert Set to sorted array
    const fleetNames = Array.from(fleetNamesSet).sort();
    
    // Store in a JSON file
    const fleetNamesFilePath = path.join(__dirname, 'fleet_names.json');
    const data = {
      lastUpdated: new Date().toISOString(),
      dateScanned: dateStr,
      fleetNames: fleetNames
    };
    
    fs.writeFileSync(fleetNamesFilePath, JSON.stringify(data, null, 2), 'utf8');
    console.log(`Extracted ${fleetNames.length} unique fleet names from ${dateStr} alerts`);
    console.log('Fleet names:', fleetNames);
    
    return fleetNames;
  } catch (error) {
    console.error('Error extracting fleet names from alerts:', error);
    return [];
  }
}

// API endpoint to get unique fleet names extracted from alerts
app.get('/api/alert-fleet-names', (req, res) => {
  try {
    const fleetNamesFilePath = path.join(__dirname, 'fleet_names.json');
    
    if (!fs.existsSync(fleetNamesFilePath)) {
      // If file doesn't exist, return empty array (cron job hasn't run yet)
      return res.json({
        fleetNames: [],
        lastUpdated: null,
        dateScanned: null
      });
    }
    
    const fileContent = fs.readFileSync(fleetNamesFilePath, 'utf8');
    const data = JSON.parse(fileContent);
    
    res.json({
      fleetNames: data.fleetNames || [],
      lastUpdated: data.lastUpdated || null,
      dateScanned: data.dateScanned || null
    });
  } catch (error) {
    console.error('Error reading fleet names file:', error);
    res.status(500).json({ error: 'Failed to read fleet names' });
  }
});

//Schedule the archive job to run daily at 1:00 AM
cron.schedule('05 03 * * *', () => {
  console.log('Running daily archive job...');
  exec('node cron_archive.js', (error, stdout, stderr) => {
    if (error) {
      console.error('Error running archive job:', error);
    } else {
      console.log('Archive job output:', stdout);
      if (stderr) console.error('Archive job stderr:', stderr);
    }
  });
});

// Schedule fleet names extraction job to run daily at 2:00 AM (after archive job)
cron.schedule('15 06 * * *', () => {
  console.log('Running daily fleet names extraction job...');
  extractFleetNamesFromAlerts();
});

// API endpoint to get all alert IDs for export (no pagination)
app.get('/api/images/ids-export', (req, res) => {
  const { type, status, startDate, endDate, detectionsFilter, class: classFilter, ids, startTime, endTime, fleet } = req.query;
  const fleetFilters = Array.isArray(fleet)
    ? fleet.map((f) => String(f).trim()).filter(Boolean)
    : (typeof fleet === 'string'
      ? fleet.split(',').map((f) => f.trim()).filter(Boolean)
      : []);
  if (!type || !status) {
    return res.status(400).json({ error: 'Type and status are required' });
  }
  // Parse ids if provided
  let idSet = null;
  if (ids) {
    idSet = new Set(ids.split(',').map(id => id.trim()).filter(Boolean));
  }
  const basePath = path.join(FRAMES_BASE_PATH, type);
  try {
    if (!fs.existsSync(basePath)) {
      return res.json([]);
    }
    // Parse the date range
    const startDateTime = new Date(startDate);
    startDateTime.setHours(0, 0, 0, 0);
    const endDateTime = new Date(endDate);
    endDateTime.setHours(23, 59, 59, 999);
    // Get all date folders
    const dateFolders = fs.readdirSync(basePath)
      .filter(item => {
        const itemPath = path.join(basePath, item);
        return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
      })
      .filter(dateFolder => {
        const folderDate = new Date(dateFolder);
        return folderDate >= startDateTime && folderDate <= endDateTime;
      });
    let allIds = [];
    for (const dateFolder of dateFolders) {
      const statusPath = path.join(basePath, dateFolder, status);
      if (!fs.existsSync(statusPath)) {
        continue;
      }
      const alertFolders = fs.readdirSync(statusPath)
        .filter(item => {
          const itemPath = path.join(statusPath, item);
          return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
        });
      for (const alertFolder of alertFolders) {
        // If ids filter is present, skip if not in set
        if (idSet && !idSet.has(alertFolder)) {
          console.log('alertFolder', alertFolder, 'idSet', idSet);
          continue;
        }
        const alertFolderPath = path.join(statusPath, alertFolder);
        
        // Check for both images and text files
        const allFiles = fs.readdirSync(alertFolderPath)
          .filter(file => !shouldIgnoreFile(file));
        
        const imageFiles = allFiles.filter(file => /\.(jpg|jpeg|png|gif)$/i.test(file));
        const textFiles = allFiles.filter(file => /\.(txt)$/i.test(file));
        
        // For invalid status, check for missing.txt and corrupt.txt
        let hasMissingTxt = false;
        let hasCorruptTxt = false;
        let hasPartialTxt = false;
        let attachmentType = null;
        
        if (status === 'invalid') {
          hasMissingTxt = textFiles.includes('missing.txt');
          hasCorruptTxt = textFiles.includes('corrupt.txt');
          hasPartialTxt = textFiles.includes('partial.txt');
          
          if (hasMissingTxt) {
            attachmentType = 'missing attachment';
          } else if (hasCorruptTxt) {
            attachmentType = 'corrupt attachment';
          } else if (hasPartialTxt) {
            attachmentType = 'partial attachment';
          }
        }

        console.log('type', type, 'classFilter', classFilter,imageFiles.length, hasMissingTxt, hasCorruptTxt, hasPartialTxt);
        
        // Process folder if it has images OR if it's invalid status with text files
        if (imageFiles.length > 0 || (status === 'invalid' && (hasMissingTxt || hasCorruptTxt || hasPartialTxt))) {
          // Apply time filtering if time parameters are provided
          if (startTime && endTime) {
            const alertTimestamp = getTimeFromFirstImage(alertFolderPath);
            if (alertTimestamp && !isTimeInRange(alertTimestamp, startTime, endTime)) {
              continue; // Skip this alert if it's not within the time range
            }
          }
          
          let detectionsValue = 0;
          
          if (imageFiles.length > 0) {
            const previewImage = imageFiles[0];
            const detections = previewImage.split('_')[5] || '0';
            detectionsValue = parseInt(detections) || 0;
            // Apply detections filter if specified
            if (detectionsFilter === 'zero' && detectionsValue !== 0) {
              continue;
            }
            if (detectionsFilter === 'non-zero' && detectionsValue === 0) {
              continue;
            }
          }
          console.log('type', type, 'classFilter', classFilter,imageFiles.length);
          // Handle class filtering for different types
          if (type === 'fatigue' || type === 'distraction') {
            console.log('type', type, 'classFilter', classFilter,imageFiles.length);
            if (imageFiles.length > 0) {
              let classfit = imageFiles[0].split('_')[6];
              if (classfit !== undefined) {
                const folderClass = classfit.split('.')[0];
                
                if (type === 'fatigue') {
                  if (status === 'valid') {
                    if (classFilter && classFilter !== 'all') {
                      if (folderClass !== classFilter) continue;
                      if (folderClass !== '0' && folderClass !== '1' && folderClass !== '5-0' && folderClass !== '6-0' && folderClass !== '5-1' && folderClass !== '6-1' && folderClass !== '5-2' && folderClass !== '6-2') continue;
                    } else {
                      if (folderClass !== '0' && folderClass !== '1' && folderClass !== '5-0' && folderClass !== '6-0' && folderClass !== '5-1' && folderClass !== '6-1' && folderClass !== '5-2' && folderClass !== '6-2') continue;
                    }
                  } else if (status === 'invalid') {
                    // Handle attachment type filtering for invalid status
                    if (classFilter && classFilter !== 'all') {
                      if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                      if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                      if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                      if (classFilter === 'with images' && attachmentType !== null) continue;
                      if (classFilter !== 'with images' && classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment' && folderClass !== classFilter) continue;
                      // Only apply class validation if we're not filtering for "with images"
                      if (classFilter !== 'with images' && attachmentType === null && folderClass !== '2' && folderClass !== '3' && folderClass !== '4' ) continue;
                    } else {
                      // For 'all' filter, include all invalid cases (including attachment types)
                    }
                  }
                } else if (type === 'distraction') {
                  console.log('distraction', folderClass,classFilter);
                  if (status === 'valid') {
                    if (classFilter && classFilter !== 'all') {
                      if (folderClass !== classFilter) continue;
                    } else {
                      if (folderClass !== '1' && folderClass !== '2' && folderClass !== '3-1' && folderClass !== '3-2' && folderClass !== '5-1' && folderClass !== '5-2') continue;
                    }
                  } else if (status === 'invalid') {
                    // Handle attachment type filtering for invalid status
                    if (classFilter && classFilter !== 'all') {
                      if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                      if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                      if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                      if (classFilter === 'with images' && attachmentType !== null) continue;
                      if (classFilter !== 'with images' && classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment' && folderClass !== classFilter) continue;
                      // Only apply class validation if we're not filtering for "with images"
                      if (classFilter !== 'with images' && attachmentType === null && folderClass !== '0' && folderClass !== '4' ) continue;
                    } else {
                      // For 'all' filter, include all invalid cases (including attachment types)
                    }
                  }
                } 
              }
            } else if (status === 'invalid') {
              // For folders with only text files, apply class filter for attachment types
              if (classFilter && classFilter !== 'all') {
                if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
              }
            }
          } else {
            // Handle other types (seatbelt, etc.) for invalid status with attachment types
            if (status === 'invalid') {
              if (imageFiles.length > 0) {
                // For folders with images, apply class filter
                if (classFilter && classFilter !== 'all') {
                  if (classFilter === 'with images') {
                    // Include this folder - it has images
                  } else if (classFilter === 'missing attachment' || classFilter === 'corrupt attachment' || classFilter === 'partial attachment') {
                    continue; // Skip folders with images when filtering for attachment types
                  } else {
                    continue; // Skip for other specific class filters
                  }
                }
              } else {
                // For folders with only text files, apply class filter for attachment types
                if (classFilter && classFilter !== 'all') {
                  if (classFilter === 'with images') continue; // Skip text-only folders when filtering for "with images"
                  if (classFilter === 'missing attachment' && attachmentType !== 'missing attachment') continue;
                  if (classFilter === 'corrupt attachment' && attachmentType !== 'corrupt attachment') continue;
                  if (classFilter === 'partial attachment' && attachmentType !== 'partial attachment') continue;
                  if (classFilter !== 'missing attachment' && classFilter !== 'corrupt attachment' && classFilter !== 'partial attachment') continue;
                }
              }
            }
          }
          
          // Read license number and fleet_name from info.txt file
          let licenseNumber = '';
          let fleetNameFromInfo = '';
          const infoFilePath = path.join(alertFolderPath, 'info.txt');
          if (fs.existsSync(infoFilePath)) {
            try {
              const infoContent = fs.readFileSync(infoFilePath, 'utf8');
              const lines = infoContent.split('\n');
              
              // Search for license_num= and fleet_name= in any line
              let foundLicenseNum = false;
              for (const line of lines) {
                const trimmedLine = line.trim();
                if (trimmedLine.startsWith('license_num=')) {
                  licenseNumber = trimmedLine.split('=')[1] || '';
                  foundLicenseNum = true;
                } else if (trimmedLine.startsWith('fleet_name=')) {
                  fleetNameFromInfo = trimmedLine.split('=')[1]?.trim() || '';
                }
              }
              
              // If no license_num= found, use first line as fallback (old format)
              if (!foundLicenseNum && lines.length > 0) {
                licenseNumber = lines[0].trim();
              }
            } catch (readError) {
              console.error(`Error reading info.txt for ${alertFolder}:`, readError);
            }
          }
          
          // Apply fleet filter if provided
          if (fleetFilters.length > 0) {
            if (fleetNameFromInfo && !fleetFilters.includes(fleetNameFromInfo)) {
              continue; // Skip this alert if fleet doesn't match
            } else if (!fleetNameFromInfo) {
              // If no fleet_name in info.txt and fleet filter is active, skip this alert
              continue;
            }
          }
          
          allIds.push({
            id: alertFolder,
            licenseNumber: licenseNumber
          });
        }
      }
    }
    res.json(allIds);
  } catch (error) {
    console.error('Error reading directory:', error);
    res.status(500).json({ error: 'Failed to read directory' });
  }
});

// Helper function to get authentication token
async function getAuthToken() {
  try {
    const response = await axios.post('https://dsw-bk.core9ventures.com/api/Users/authenticate', {
      username: 'AI_MODEL_S',
      password: 'MOdel@25'
    }, {
      headers: {
        'Content-Type': 'application/json'
      }
    });

    if (response.status !== 200) {
      throw new Error(`Authentication failed: ${response.status}`);
    }

    return response.data.token || response.data.accessToken || response.data.access_token;
  } catch (error) {
    console.error('Error getting auth token:', error);
    throw error;
  }
}

// Helper function to fetch alert data from external API
async function fetchAlertData(token, category, startDate, endDate) {
  console.log('token', token, category, startDate, endDate);
 
  try {
    // Map category to alarm type
    let alarmType;
    switch (category) {
      case 'seatbelt':
        alarmType = 'notWearingSeatBeltAlarm';
        break;
      case 'phone':
        alarmType = 'makeCalls';
        break;
      case 'smoking':
        alarmType = 'smoke';
        break;
      case 'fatigue':
        alarmType = 'fatigueDriving';
        break;
      case 'distraction':
        alarmType = 'distractedDriving';
        break;
      default:
        alarmType = 'fatigueDriving'; // default fallback
    }
    console.log('startDate', startDate, 'endDate', endDate);
    // Format dates for the API
    const startDateTime = new Date(startDate);
    startDateTime.setHours(0, 0, 0, 0);
    const endDateTime = new Date(endDate);
    endDateTime.setHours(23, 59, 59, 999);

    // Format dates in local time (YYYY-MM-DD HH:mm:ss)
    const startTime = startDateTime.getFullYear() + '-' + 
                     String(startDateTime.getMonth() + 1).padStart(2, '0') + '-' + 
                     String(startDateTime.getDate()).padStart(2, '0') + ' ' + 
                     String(startDateTime.getHours()).padStart(2, '0') + ':' + 
                     String(startDateTime.getMinutes()).padStart(2, '0') + ':' + 
                     String(startDateTime.getSeconds()).padStart(2, '0');
    
    const endTime = endDateTime.getFullYear() + '-' + 
                   String(endDateTime.getMonth() + 1).padStart(2, '0') + '-' + 
                   String(endDateTime.getDate()).padStart(2, '0') + ' ' + 
                   String(endDateTime.getHours()).padStart(2, '0') + ':' + 
                   String(endDateTime.getMinutes()).padStart(2, '0') + ':' + 
                   String(endDateTime.getSeconds()).padStart(2, '0');
    console.log('startTime', startTime, 'endTime', endTime);
    const response = await axios.post('https://dsw-bk.core9ventures.com/api/Alert/GetAlertDataAnalysisV1', {
      alarmType: [alarmType],
      startTime: startTime,
      endTime: endTime,
      orderBy: 'ASC'
    }, {
      headers: {
        'Authorization': token,
        'Content-Type': 'application/json'
      }
    });

    if (response.status !== 200) {
      throw new Error(`Alert data fetch failed: ${response.status}`);
    }

    return response.data.result;
  } catch (error) {
    console.error('Error fetching alert data:', error);
    throw error;
  }
}

// API endpoint to get report data with external API integration
app.get('/api/report', async (req, res) => {
  const { type, startDate, endDate } = req.query;
  
  if (!type || !startDate || !endDate) {
    return res.status(400).json({ error: 'Type, startDate, and endDate are required' });
  }
  
  try {
    // Get alert IDs from our folders
    const basePath = path.join(FRAMES_BASE_PATH, type);
    let localAlertIds = [];
    
    if (fs.existsSync(basePath)) {
      // Parse the date range
      const startDateTime = new Date(startDate);
      startDateTime.setHours(0, 0, 0, 0);
      const endDateTime = new Date(endDate);
      endDateTime.setHours(23, 59, 59, 999);
      
      // Get all date folders
      const dateFolders = fs.readdirSync(basePath)
        .filter(item => {
          const itemPath = path.join(basePath, item);
          return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
        })
        .filter(dateFolder => {
          const folderDate = new Date(dateFolder);
          return folderDate >= startDateTime && folderDate <= endDateTime;
        });
      
      // Collect all alert IDs from valid and invalid folders
      for (const dateFolder of dateFolders) {
        const validPath = path.join(basePath, dateFolder, 'valid');
        const invalidPath = path.join(basePath, dateFolder, 'invalid');
        
                 // Check valid folder
         if (fs.existsSync(validPath)) {
           const validFolders = fs.readdirSync(validPath)
             .filter(item => {
               const itemPath = path.join(validPath, item);
               return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
             });
           validFolders.forEach(alertId => {
             localAlertIds.push({
               id: alertId,
               status: 'SH (Safety Hazard)',
               date: dateFolder
             });
           });
         }
         
         // Check invalid folder
         if (fs.existsSync(invalidPath)) {
           const invalidFolders = fs.readdirSync(invalidPath)
             .filter(item => {
               const itemPath = path.join(invalidPath, item);
               return !shouldIgnoreFile(item) && fs.statSync(itemPath).isDirectory();
             });
           invalidFolders.forEach(alertId => {
             localAlertIds.push({
               id: alertId,
               status: 'FP (False Positive)',
               date: dateFolder
             });
           });
         }
      }
    }
    
    // Fetch external API data
    try {
      const token = await getAuthToken();
      const externalData = await fetchAlertData(token, type, startDate, endDate);
      console.log('externalData',   (externalData.filter(e=> e.vaId == 3852221 )));
      
      // Create a map of VaId to actionCodeName for quick lookup
      const externalDataMap = new Map();
      if (Array.isArray(externalData)) {
        externalData.forEach(item => {
          if (item.vaId) {
            externalDataMap.set(item.vaId, item.actionCodeName );
          }
        });
      }

      // Match local IDs with external data and add actionCodeName
      const finalResults = localAlertIds.map(item => {
        const actionCodeName = externalDataMap.get(parseInt(item.id));
        return {
          id: item.id,
          status: item.status,
          date: item.date,
          actionCodeName: actionCodeName
        };
      });

      
      // Categorize the results based on status and actionCodeName
      const categorizedResults = {
        "SH_model-SH_team": [],
        "SH_model-NOSH_team": [],
        "FP_model-NOSH_team": [],
        "FP_model-SH_team": [],
        "SH_model-null_team": [],
        "FP_model-null_team": [],
        "Missed_ids": []
      };
      
      finalResults.forEach(item => {
        const hasExternalData = externalDataMap.has( parseInt( item.id));
        
        if (!hasExternalData) {
          // Missed_ids: local IDs that don't exist in external data
          categorizedResults["Missed_ids"].push(item.id);
        } else {
          // Check SH (Safety Hazard) cases
          console.log('item',  item);
          if (item.status === "SH (Safety Hazard)") {
            if (item.actionCodeName === "SH (Safety Hazard)") {
              categorizedResults["SH_model-SH_team"].push(item.id);
            } else if( item.actionCodeName === null) {
              categorizedResults["SH_model-null_team"].push(item.id);
            }else {
              categorizedResults["SH_model-NOSH_team"].push(item.id);
            }
          }
          // Check FP (False Positive) cases
          else if (item.status === "FP (False Positive)") {
            if( item.actionCodeName === null) {
              categorizedResults["FP_model-null_team"].push(item.id);
            }
           else if (item.actionCodeName != "SH (Safety Hazard)") {
              categorizedResults["FP_model-NOSH_team"].push(item.id);
            } else if( item.actionCodeName === "SH (Safety Hazard)") {
              categorizedResults["FP_model-SH_team"].push(item.id);
            } 
          }
        }
      });
      
      // Calculate accuracy percentage
      const totalIds = categorizedResults["SH_model-SH_team"].length + 
                       categorizedResults["SH_model-NOSH_team"].length + 
                       categorizedResults["FP_model-NOSH_team"].length + 
                       categorizedResults["FP_model-SH_team"].length;
       
      const correctPredictions = categorizedResults["SH_model-SH_team"].length + 
                                 categorizedResults["FP_model-NOSH_team"].length;
       
      const accuracy = totalIds > 0 ? (correctPredictions / totalIds) * 100 : 0;
       
      categorizedResults.accuracy = Math.round(accuracy * 100) / 100; // Round to 2 decimal places
      
      res.json(categorizedResults);
    } catch (externalApiError) {
      console.error('External API error:', externalApiError);
             // If external API fails, return local data without actionCodeName
       const fallbackResults = localAlertIds.map(item => ({
         id: item.id,
         status: item.status,
         date: item.date,
         actionCodeName: ''
       }));
      res.json(fallbackResults);
    }
    
  } catch (error) {
    console.error('Error processing report:', error);
    res.status(500).json({ error: 'Failed to process report' });
  }
});

// API endpoint to get list of drivers
app.get('/api/drivers', (req, res) => {
  try {
    const { page = 1, pageSize = 30 } = req.query;
    const numericPage = parseInt(page);
    const numericPageSize = parseInt(pageSize);

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    // Optional filters - add driverId filter
    const { 
      license_num: licenseNumFilter, 
      fleet_name: fleetNameFilter, 
      registration_date: registrationDateFilter, 
      has_merged: hasMergedFilter,
      driver_id: driverIdFilter 
    } = req.query;

    const driverFolders = fs.readdirSync(DRIVER_PATH, { withFileTypes: true })
      .filter(dirent => dirent.isDirectory())
      .map(dirent => dirent.name);

    const drivers = [];
    
    for (const driverId of driverFolders) {
      // Apply driverId filter early if provided
      if (driverIdFilter && String(driverIdFilter).trim().length > 0) {
        const wanted = String(driverIdFilter)
          .split(',')
          .map(v => v.trim())
          .filter(Boolean);
        if (!wanted.includes(driverId)) {
          continue; // Skip this driver if it doesn't match the filter
        }
      }

      const driverFolderPath = path.join(DRIVER_PATH, driverId);
      const files = fs.readdirSync(driverFolderPath)
        .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file));

      // Parse info.txt if present
      let licenseNumbers = [];
      let fleetNames = [];
      let registrationDate = '';
      let hasMerged = false;
      const infoFilePath = path.join(driverFolderPath, 'info.txt');
      if (fs.existsSync(infoFilePath)) {
        try {
          const content = fs.readFileSync(infoFilePath, 'utf8');
          const lines = content.split('\n');
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || line.startsWith('#')) continue;
            const [key, ...rest] = line.split('=');
            const value = rest.join('=').trim();
            if (!key) continue;
            if (key === 'license_num') {
              licenseNumbers = value
                .split(',')
                .map(v => v.trim())
                .filter(Boolean);
            } else if (key === 'fleet_name') {
              fleetNames = value
                .split(',')
                .map(v => v.trim())
                .filter(Boolean);
            } else if (key === 'registration_date') {
              registrationDate = value;
            } else if (key === 'hasMerged') {
              hasMerged = value.toLowerCase() === 'true';
            }
          }
        } catch (e) {
          console.error(`Error reading info.txt for driver ${driverId}:`, e);
        }
      }

      if (files.length > 0) {
        // Get the default image as preview, or first image if no default
        // Priority: default.jpg/default.png > default_* > first image
        const userUploadedDefault = files.find(file => file === 'default.jpg' || file === 'default.png');
        const systemDefault = files.find(file => file.startsWith('default_'));
        const previewImage = userUploadedDefault || systemDefault || files[0];
        const previewUrl = `/drivers/${driverId}/${previewImage}`;
        
        drivers.push({
          driverId: driverId,
          totalImages: files.length,
          previewImage: previewUrl,
          firstImageName: previewImage,
          lastModified: fs.statSync(driverFolderPath).mtime,
          licenseNumbers,
          fleetNames,
          registrationDate,
          hasMerged
        });
      }
    }

    // Apply remaining filters AFTER driverId filter
    let filteredDrivers = drivers;

    if (licenseNumFilter && String(licenseNumFilter).trim().length > 0) {
      const wanted = String(licenseNumFilter)
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      filteredDrivers = filteredDrivers.filter(d =>
        d.licenseNumbers && d.licenseNumbers.some(val => wanted.includes(val))
      );
    }

    if (fleetNameFilter && String(fleetNameFilter).trim().length > 0) {
      const wanted = String(fleetNameFilter)
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      filteredDrivers = filteredDrivers.filter(d =>
        d.fleetNames && d.fleetNames.some(val => wanted.includes(val))
      );
    }

    if (registrationDateFilter && String(registrationDateFilter).trim().length > 0) {
      const wanted = String(registrationDateFilter).trim();
      filteredDrivers = filteredDrivers.filter(d => d.registrationDate === wanted);
    }

    if (hasMergedFilter && String(hasMergedFilter).trim().length > 0) {
      const wanted = String(hasMergedFilter).toLowerCase() === 'true';
      filteredDrivers = filteredDrivers.filter(d => d.hasMerged === wanted);
    }

    // Sort by last modified date (newest first)
    filteredDrivers.sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime());

    // Apply pagination
    const totalDrivers = filteredDrivers.length;
    const totalPages = Math.ceil(totalDrivers / numericPageSize);
    const startIndex = (numericPage - 1) * numericPageSize;
    const endIndex = startIndex + numericPageSize;
    const paginatedDrivers = filteredDrivers.slice(startIndex, endIndex);

    res.json({
      drivers: paginatedDrivers,
      total: totalDrivers,
      page: numericPage,
      pageSize: numericPageSize,
      totalPages: totalPages
    });
  } catch (error) {
    console.error('Error reading drivers directory:', error);
    res.status(500).json({ error: 'Failed to read drivers directory' });
  }
});

// API endpoint to merge drivers
app.post('/api/drivers/merge', (req, res) => {
  try {
    const { targetDriverId, sourceDriverIds } = req.body;

    if (!targetDriverId || !sourceDriverIds || !Array.isArray(sourceDriverIds) || sourceDriverIds.length === 0) {
      return res.status(400).json({ error: 'Invalid request parameters' });
    }

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    const targetPath = path.join(DRIVER_PATH, targetDriverId);
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ error: 'Target driver folder not found' });
    }

    const mergedFiles = [];
    const errors = [];

    for (const sourceDriverId of sourceDriverIds) {
      const sourcePath = path.join(DRIVER_PATH, sourceDriverId);
      
      if (!fs.existsSync(sourcePath)) {
        errors.push(`Source driver folder ${sourceDriverId} not found`);
        continue;
      }

      try {
        const files = fs.readdirSync(sourcePath)
          .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file));

        for (const file of files) {
          const sourceFilePath = path.join(sourcePath, file);
          const targetFilePath = path.join(targetPath, file);
          
          // Check if file already exists in target, if so, rename with timestamp
          if (fs.existsSync(targetFilePath)) {
            const timestamp = Date.now();
            const nameParts = file.split('.');
            const extension = nameParts.pop();
            const newFileName = `${nameParts.join('.')}_${timestamp}.${extension}`;
            const newTargetFilePath = path.join(targetPath, newFileName);
            fs.copyFileSync(sourceFilePath, newTargetFilePath);
            mergedFiles.push(`${file} -> ${newFileName}`);
          } else {
            fs.copyFileSync(sourceFilePath, targetFilePath);
            mergedFiles.push(file);
          }
        }

        // Delete the source folder after successful merge
        fs.rmSync(sourcePath, { recursive: true, force: true });
        
      } catch (error) {
        errors.push(`Error processing ${sourceDriverId}: ${error.message}`);
      }
    }

    // Update target driver's info.txt to mark as merged
    try {
      const infoFilePath = path.join(targetPath, 'info.txt');
      let existingContent = '';
      
      // Read existing content if file exists
      if (fs.existsSync(infoFilePath)) {
        existingContent = fs.readFileSync(infoFilePath, 'utf8');
      }
      
      // Parse existing content to preserve other fields
      const lines = existingContent.split('\n');
      const updatedLines = [];
      let hasMergedExists = false;
      
      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith('hasMerged=')) {
          updatedLines.push('hasMerged=true');
          hasMergedExists = true;
        } else {
          updatedLines.push(line);
        }
      }
      
      // Add hasMerged flag if it doesn't exist
      if (!hasMergedExists) {
        if (updatedLines.length > 0 && updatedLines[updatedLines.length - 1].trim() !== '') {
          updatedLines.push(''); // Add empty line if needed
        }
        updatedLines.push('hasMerged=true');
      }
      
      // Write updated content
      fs.writeFileSync(infoFilePath, updatedLines.join('\n'));
      
    } catch (error) {
      console.error('Error updating info.txt:', error);
      // Don't fail the merge if info.txt update fails
    }

    res.json({
      success: true,
      message: `Successfully merged ${sourceDriverIds.length} driver(s) into ${targetDriverId}`,
      mergedFiles: mergedFiles,
      errors: errors
    });

  } catch (error) {
    console.error('Error merging drivers:', error);
    res.status(500).json({ error: 'Failed to merge drivers' });
  }
});

// API endpoint to delete a driver image
app.delete('/api/drivers/:driverId/images/:filename', (req, res) => {
  try {
    const { driverId, filename } = req.params;

    console.log(`Delete request - DriverId: ${driverId}, Filename: ${filename}`);

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    const driverFolderPath = path.join(DRIVER_PATH, driverId);
    console.log(`Driver folder path: ${driverFolderPath}`);
    
    if (!fs.existsSync(driverFolderPath)) {
      console.log(`Driver folder not found: ${driverFolderPath}`);
      return res.status(404).json({ error: 'Driver folder not found' });
    }

    const imagePath = path.join(driverFolderPath, filename);
    console.log(`Image path to delete: ${imagePath}`);
    
    if (!fs.existsSync(imagePath)) {
      console.log(`Image file not found: ${imagePath}`);
      return res.status(404).json({ error: 'Image not found' });
    }

    // Verify we're only deleting a file, not a directory
    const stats = fs.statSync(imagePath);
    if (stats.isDirectory()) {
      console.log(`ERROR: Attempted to delete directory instead of file: ${imagePath}`);
      return res.status(400).json({ error: 'Cannot delete directory' });
    }

    console.log(`Deleting image file: ${imagePath}`);
    // Delete the image file
    fs.unlinkSync(imagePath);
    console.log(`Successfully deleted: ${imagePath}`);

    res.json({
      success: true,
      message: `Image ${filename} deleted successfully`
    });
  } catch (error) {
    console.error('Error deleting driver image:', error);
    res.status(500).json({ error: 'Failed to delete image' });
  }
});

// API endpoint to upload and set default image
app.post('/api/drivers/:driverId/upload-default', upload.single('image'), (req, res) => {
  try {
    const { driverId } = req.params;

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }

    const driverFolderPath = path.join(DRIVER_PATH, driverId);
    if (!fs.existsSync(driverFolderPath)) {
      return res.status(404).json({ error: 'Driver folder not found' });
    }

    // Get file extension from uploaded file
    const fileExtension = path.extname(req.file.originalname).toLowerCase();
    const allowedExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.bmp'];
    
    if (!allowedExtensions.includes(fileExtension)) {
      return res.status(400).json({ error: 'Invalid file type. Only image files are allowed.' });
    }

    // Clean up existing default images
    const files = fs.readdirSync(driverFolderPath);
    
    // Handle existing default images
    for (const file of files) {
      if (file === 'default.jpg' || file === 'default.png') {
        // Delete user-uploaded default images
        const filePath = path.join(driverFolderPath, file);
        try {
          fs.unlinkSync(filePath);
          console.log(`Removed existing user-uploaded default image: ${file}`);
        } catch (error) {
          console.error(`Error removing existing default image ${file}:`, error);
        }
      } else if (file.startsWith('default_')) {
        // Rename system-generated default images to remove default_ prefix
        const filePath = path.join(driverFolderPath, file);
        const newName = file.replace('default_', '');
        const newPath = path.join(driverFolderPath, newName);
        try {
          fs.renameSync(filePath, newPath);
          console.log(`Renamed default image: ${file} -> ${newName}`);
        } catch (error) {
          console.error(`Error renaming default image ${file}:`, error);
        }
      }
    }

    // Write uploaded file to driver folder with new name
    const newFileName = `default${fileExtension}`;
    const newFilePath = path.join(driverFolderPath, newFileName);
    
    // Write file from memory buffer to destination
    fs.writeFileSync(newFilePath, req.file.buffer);

    console.log(`Uploaded and set as default: ${newFileName} for driver ${driverId}`);

    res.json({
      success: true,
      message: `Default image uploaded and set successfully`,
      filename: newFileName
    });
  } catch (error) {
    console.error('Error uploading default image:', error);
    res.status(500).json({ error: 'Failed to upload default image' });
  }
});

// API endpoint to set an image as default
app.post('/api/drivers/:driverId/images/:filename/set-default', (req, res) => {
  try {
    const { driverId, filename } = req.params;

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    const driverFolderPath = path.join(DRIVER_PATH, driverId);
    if (!fs.existsSync(driverFolderPath)) {
      return res.status(404).json({ error: 'Driver folder not found' });
    }

    const imagePath = path.join(driverFolderPath, filename);
    if (!fs.existsSync(imagePath)) {
      return res.status(404).json({ error: 'Image not found' });
    }

    // Check if image is already default
    if (filename.startsWith('default_') || filename === 'default.jpg' || filename === 'default.png') {
      return res.json({
        success: true,
        message: 'Image is already set as default'
      });
    }

    // Clean up existing default images
    const files = fs.readdirSync(driverFolderPath);
    
    // Handle existing default images
    for (const file of files) {
      if (file === 'default.jpg' || file === 'default.png') {
        // Delete user-uploaded default images
        const filePath = path.join(driverFolderPath, file);
        try {
          fs.unlinkSync(filePath);
          console.log(`Removed existing user-uploaded default image: ${file}`);
        } catch (error) {
          console.error(`Error removing existing default image ${file}:`, error);
        }
      } else if (file.startsWith('default_')) {
        // Rename system-generated default images to remove default_ prefix
        const filePath = path.join(driverFolderPath, file);
        const newName = file.replace('default_', '');
        const newPath = path.join(driverFolderPath, newName);
        try {
          fs.renameSync(filePath, newPath);
          console.log(`Renamed default image: ${file} -> ${newName}`);
        } catch (error) {
          console.error(`Error renaming default image ${file}:`, error);
        }
      }
    }

    // Rename current image to have default prefix
    const newDefaultName = `default_${filename}`;
    const newDefaultPath = path.join(driverFolderPath, newDefaultName);
    fs.renameSync(imagePath, newDefaultPath);

    res.json({
      success: true,
      message: `Image set as default successfully`,
      newFilename: newDefaultName
    });
  } catch (error) {
    console.error('Error setting default image:', error);
    res.status(500).json({ error: 'Failed to set default image' });
  }
});

// API endpoint to get all images for a specific driver
app.get('/api/drivers/:driverId/images', (req, res) => {
  try {
    const { driverId } = req.params;
    const { page = 1, pageSize = 20 } = req.query;
    const numericPage = parseInt(page);
    const numericPageSize = parseInt(pageSize);

    if (!DRIVER_PATH) {
      return res.status(400).json({ error: 'DRIVER_PATH not configured' });
    }

    const driverFolderPath = path.join(DRIVER_PATH, driverId);
    if (!fs.existsSync(driverFolderPath)) {
      return res.status(404).json({ error: 'Driver folder not found' });
    }

    const files = fs.readdirSync(driverFolderPath)
      .filter(file => !shouldIgnoreFile(file) && /\.(jpg|jpeg|png|gif|bmp)$/i.test(file))
      .sort((a, b) => {
        // Check if files are default images (highest priority)
        const isDefaultA = a.startsWith('default_') || a === 'default.jpg' || a === 'default.png';
        const isDefaultB = b.startsWith('default_') || b === 'default.jpg' || b === 'default.png';
        
        // Default images come first
        if (isDefaultA && !isDefaultB) return -1;
        if (!isDefaultA && isDefaultB) return 1;
        
        // If both are default or both are not default, continue with existing logic
        // Parse filename parts
        const partsA = a.split('_');
        const partsB = b.split('_');
        
        // Check if files have simple frame names (frame_1.jpg, frame_2.jpg, etc.)
        const isSimpleA = partsA.length === 2; // frame_1.jpg
        const isSimpleB = partsB.length === 2; // frame_1.jpg
        
        // Simple frame names come first (after default images)
        if (isSimpleA && !isSimpleB) return -1;
        if (!isSimpleA && isSimpleB) return 1;
        
        // If both are simple, sort by frame number
        if (isSimpleA && isSimpleB) {
          const frameNumA = parseInt(partsA[1]) || 0;
          const frameNumB = parseInt(partsB[1]) || 0;
          return frameNumA - frameNumB;
        }
        
        // For complex filenames (frame_X_YYYYMMDD_HHMMSS.jpg)
        if (partsA.length >= 4 && partsB.length >= 4) {
          // Create date-time key for grouping (YYYYMMDD_HHMMSS)
          const dateTimeA = `${partsA[2]}_${partsA[3] ? partsA[3].split('.')[0] : ''}`;
          const dateTimeB = `${partsB[2]}_${partsB[3] ? partsB[3].split('.')[0] : ''}`;
          
          // Sort by date-time first (this groups frames with same date-time together)
          if (dateTimeA !== dateTimeB) {
            return dateTimeA.localeCompare(dateTimeB);
          }
          
          // If date-time is same, sort by frame number
          const frameNumA = parseInt(partsA[1]) || 0;
          const frameNumB = parseInt(partsB[1]) || 0;
          return frameNumA - frameNumB;
        }
        
        // Fallback to alphabetical sort
        return a.localeCompare(b);
      });

    // Apply pagination
    const totalImages = files.length;
    const totalPages = Math.ceil(totalImages / numericPageSize);
    const startIndex = (numericPage - 1) * numericPageSize;
    const endIndex = startIndex + numericPageSize;
    const paginatedFiles = files.slice(startIndex, endIndex);

    const images = paginatedFiles.map(file => ({
      filename: file,
      url: `/drivers/${driverId}/${file}`,
      fullPath: path.join(driverFolderPath, file),
      isDefault: file.startsWith('default_') || file === 'default.jpg' || file === 'default.png'
    }));

    res.json({
      driverId: driverId,
      images: images,
      total: totalImages,
      page: numericPage,
      pageSize: numericPageSize,
      totalPages: totalPages
    });
  } catch (error) {
    console.error('Error reading driver images:', error);
    res.status(500).json({ error: 'Failed to read driver images' });
  }
});

// API endpoint to get YAML configuration
app.get('/api/config', (req, res) => {
  try {
    if (!YAML_FILE) {
      return res.status(400).json({ error: 'YAML_FILE not configured' });
    }

    const configPath = path.join(YAML_FILE, 'config.yaml');
    if (!fs.existsSync(configPath)) {
      return res.status(404).json({ error: 'Configuration file not found' });
    }

    const fileContent = fs.readFileSync(configPath, 'utf8');
    const config = yaml.load(fileContent);

    res.json(config);
  } catch (error) {
    console.error('Error reading configuration:', error);
    res.status(500).json({ error: 'Failed to read configuration' });
  }
});

// API endpoint to update YAML configuration
app.post('/api/config', (req, res) => {
  try {
    if (!YAML_FILE) {
      return res.status(400).json({ error: 'YAML_FILE not configured' });
    }

    const configPath = path.join(YAML_FILE, 'config.yaml');
    if (!fs.existsSync(configPath)) {
      return res.status(404).json({ error: 'Configuration file not found' });
    }

    const newConfig = req.body;
    
    // Validate the configuration structure
    if (!newConfig.threshold || !newConfig.ocr || !newConfig['data-posting']) {
      return res.status(400).json({ error: 'Invalid configuration structure' });
    }
    
    // Fleet options are optional, so we don't validate them

    // Convert the configuration back to YAML
    const yamlContent = yaml.dump(newConfig, { 
      indent: 2,
      lineWidth: -1,
      noRefs: true
    });

    // Write the updated configuration back to file
    fs.writeFileSync(configPath, yamlContent, 'utf8');

    res.json({ 
      success: true, 
      message: 'Configuration updated successfully',
      config: newConfig
    });
  } catch (error) {
    console.error('Error updating configuration:', error);
    res.status(500).json({ error: 'Failed to update configuration' });
  }
});

const CLIENT_NAME_FILE = path.join(__dirname, 'client_name.txt');

function readClientNameFromFile() {
  try {
    if (!fs.existsSync(CLIENT_NAME_FILE)) return '';
    return String(fs.readFileSync(CLIENT_NAME_FILE, 'utf8')).trim();
  } catch (err) {
    console.error('Error reading client name file:', err);
    return '';
  }
}

app.get('/api/client-name', (req, res) => {
  res.json({ clientName: readClientNameFromFile() });
});

app.post('/api/client-name', (req, res) => {
  try {
    const raw = req.body?.clientName;
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (name.length > 200) {
      return res.status(400).json({ error: 'Client name must be 200 characters or less' });
    }
    fs.writeFileSync(CLIENT_NAME_FILE, name, 'utf8');
    res.json({ success: true, clientName: name });
  } catch (error) {
    console.error('Error writing client name file:', error);
    res.status(500).json({ error: 'Failed to save client name' });
  }
});

// API endpoint to get fleet options based on port
app.get('/api/fleet-options', (req, res) => {
  try {
    const port = String(PORT);
    let fleetOptions = [];
    
    // Try to get from config file first
    if (YAML_FILE) {
      const configPath = path.join(YAML_FILE, 'config.yaml');
      if (fs.existsSync(configPath)) {
        const fileContent = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(fileContent);
        
        if (config.fleets && config.fleets[port]) {
          fleetOptions = config.fleets[port];
        }
      }
    }
    
    // Fallback to default values if not in config
    if (fleetOptions.length === 0) {
      switch (port) {
        case '3001': // KSA
          fleetOptions = ['Bahrain', 'Dammam', 'Jeddah_Tamer', 'Jeddah_Nestle', 'Madina_Nestle', 'Madina_Tamer', 'Riyadh', 'Tabuk', 'Tamer'];
          break;
        case '4001': // UAE
          fleetOptions = ['Abu_Dhabi', 'Sharjah', 'Dubai'];
          break;
        case '5001': // PAK
          fleetOptions = [
            'Walls-Pool', 'Walls-CC', 'Unilever', 'S_Indus_Logistics', 'S_Celerity_RYK',
            'S_Celerity_KHI', 'S_Celerity_FSD', 'S_BSL_RYK', 'S_BSL_KHI', 'S_BSL_HYD',
            'POC', 'PC_UPFL', 'PC_RYKMSU', 'PC_MUXMSU', 'PC_LHRMSU', 'PC_ISBMSU',
            'PC_HYDMSU', 'PC_HO', 'PC_FSDMSU', 'P_Leeds', 'P_FaisalGoods', 'P_Celerity',
            'P_BSL_Local_RYK', 'P_BSL_Local_KHI', 'P_BSL_LH', 'P_BSL_1122', 'P_BSGT',
            'Magnum_Secondary', 'Emirates_ESCS', 'Emirates Logistics', 'Allied_Islamabad', 'Allied'
          ];
          break;
        default:
          fleetOptions = [];
      }
    }
    
    res.json({ port, fleets: fleetOptions });
  } catch (error) {
    console.error('Error getting fleet options:', error);
    res.status(500).json({ error: 'Failed to get fleet options' });
  }
});

// Create HTTP server with extended timeout for long-running requests
const server = http.createServer(app);

// Set server timeout to 2.5 hours (slightly longer than command timeout)
// This prevents the server from closing idle connections
server.timeout = 9000000; // 2.5 hours in milliseconds

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Frames directory: ${FRAMES_BASE_PATH}`);
}); 

// API endpoint to get Excel data for both valid and invalid
app.get('/api/excel-data', (req, res) => {
  try {
    const { date, type } = req.query;
    
    if (!date || !type) {
      return res.status(400).json({ error: 'Date and type are required' });
    }

    const result = {
      valid: [],
      invalid: [],
      update_valid: [],
      update_invalid: []
    };

    // Check for valid data file
    const validFilePath = path.join('posting', date, type, 'valid.xlsx');
    if (fs.existsSync(validFilePath)) {
      try {
        const workbook = XLSX.readFile(validFilePath);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        result.valid = XLSX.utils.sheet_to_json(worksheet);
      } catch (error) {
        console.error('Error reading valid Excel file:', error);
        result.valid = [];
      }
    }

    // Check for invalid data file
    const invalidFilePath = path.join('posting', date, type, 'invalid.xlsx');
    if (fs.existsSync(invalidFilePath)) {
      try {
        const workbook = XLSX.readFile(invalidFilePath);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        result.invalid = XLSX.utils.sheet_to_json(worksheet);
      } catch (error) {
        console.error('Error reading invalid Excel file:', error);
        result.invalid = [];
      }
    }

    // Check for update_valid data file
    const updateValidFilePath = path.join('posting', date, type, 'update_valid.xlsx');
    if (fs.existsSync(updateValidFilePath)) {
      try {
        const workbook = XLSX.readFile(updateValidFilePath);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        result.update_valid = XLSX.utils.sheet_to_json(worksheet);
      } catch (error) {
        console.error('Error reading update_valid Excel file:', error);
        result.update_valid = [];
      }
    }

    // Check for update_invalid data file
    const updateInvalidFilePath = path.join('posting', date, type, 'update_invalid.xlsx');
    if (fs.existsSync(updateInvalidFilePath)) {
      try {
        const workbook = XLSX.readFile(updateInvalidFilePath);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        result.update_invalid = XLSX.utils.sheet_to_json(worksheet);
      } catch (error) {
        console.error('Error reading update_invalid Excel file:', error);
        result.update_invalid = [];
      }
    }
    
    res.json(result);
  } catch (error) {
    console.error('Error reading Excel files:', error);
    res.status(500).json({ error: 'Failed to read Excel files' });
  }
});

// Keep the old API for backward compatibility if needed
app.get('/api/excel-data-single', (req, res) => {
  try {
    const { date, type, status } = req.query;
    
    if (!date || !type || !status) {
      return res.status(400).json({ error: 'Date, type, and status are required' });
    }

    const excelFilePath = path.join('posting', date, type, `${status}.xlsx`);
    
    if (!fs.existsSync(excelFilePath)) {
      return res.json([]);
    }

    const workbook = XLSX.readFile(excelFilePath);
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json(worksheet);
    
    res.json(data);
  } catch (error) {
    console.error('Error reading Excel file:', error);
    res.status(500).json({ error: 'Failed to read Excel file' });
  }
});

// API endpoint to download Excel file
app.get('/api/excel-download', (req, res) => {
  try {
    const { date, type, status, isUpdate } = req.query;
    
    if (!date || !type || !status) {
      return res.status(400).json({ error: 'Date, type, and status are required' });
    }

    const fileName = isUpdate === 'true' ? `update_${status}.xlsx` : `${status}.xlsx`;
    const excelFilePath = path.join('posting', date, type, fileName);
    
    if (!fs.existsSync(excelFilePath)) {
      return res.status(404).json({ error: 'Excel file not found' });
    }

    res.download(excelFilePath);
  } catch (error) {
    console.error('Error downloading Excel file:', error);
    res.status(500).json({ error: 'Failed to download Excel file' });
  }
});

// Add this helper function to map class values to API payload
const getClassMapping = (type, status, classValue) => {
  console.log(type, status, classValue, "----");
  const mappings = {
    'seatbelt': {
      'valid': {
        '0': { alarmSubType: 'No Seatbelt', processDescription: 'SH (no seatbelt)', mask: 'N', actionCode: 19 },
        'No Seatbelt': { alarmSubType: 'No Seatbelt', processDescription: 'SH (no seatbelt)', mask: 'N', actionCode: 19 }
      },
      'invalid': {
        '1': { alarmSubType: 'Wearing Seatbelt', processDescription: 'FP (wearing seatbelt)', mask: 'Y', actionCode: 21 },
        'Wearing Seatbelt': { alarmSubType: 'Wearing Seatbelt', processDescription: 'FP (wearing seatbelt)', mask: 'Y', actionCode: 21 }
      }
    },
    'phone': {
      'valid': {
        '0': { alarmSubType: 'Using Phone', processDescription: 'SH (using phone)', mask: 'N', actionCode: 19 },
        'Using Phone': { alarmSubType: 'Using Phone', processDescription: 'SH (using phone)', mask: 'N', actionCode: 19 }
      },
      'invalid': {
        '1': { alarmSubType: 'Not Using Phone', processDescription: 'FP (not using phone)', mask: 'Y', actionCode: 21 },
        'Not Using Phone': { alarmSubType: 'Not Using Phone', processDescription: 'FP (not using phone)', mask: 'Y', actionCode: 21 }
      }
    },
    'smoking': {
      'valid': {
        '0': { alarmSubType: 'Smoking', processDescription: 'SH (smoking)', mask: 'N', actionCode: 19 },
        'Safety Hazard': { alarmSubType: 'Smoking', processDescription: 'SH (smoking)', mask: 'N', actionCode: 19 }
      },
      'invalid': {
        '1': { alarmSubType: 'Not Smoking', processDescription: 'FP (not smoking)', mask: 'Y', actionCode: 21 },
        'False Positive': { alarmSubType: 'Not Smoking', processDescription: 'FP (not smoking)', mask: 'Y', actionCode: 21 }
      }
    },
    'fatigue': {
      'valid': {
        '0': { alarmSubType: 'Drowsy', processDescription: 'SH (drowsy)', mask: 'N', actionCode: 19 },
        '1': { alarmSubType: 'Yawning', processDescription: 'SH (yawning)', mask: 'N', actionCode: 19 },
        '5-0': { alarmSubType: 'Drowsy-GPS Fluctuation', processDescription: 'SH (drowsy-gps fluctuation)', mask: 'N', actionCode: 19 },
        '5-1': { alarmSubType: 'Yawning-GPS Fluctuation', processDescription: 'SH (yawning-gps fluctuation)', mask: 'N', actionCode: 19 },
        '6-0': { alarmSubType: 'Drowsy-Very Low Speed', processDescription: 'SH (drowsy-very low speed)', mask: 'N', actionCode: 19 },
        '6-1': { alarmSubType: 'Yawning-Very Low Speed', processDescription: 'SH (yawning-very low speed)', mask: 'N', actionCode: 19 },
        // Add label mappings for fatigue
        'Drowsy': { alarmSubType: 'Drowsy', processDescription: 'SH (drowsy)', mask: 'N', actionCode: 19 },
        'Yawning': { alarmSubType: 'Yawning', processDescription: 'SH (yawning)', mask: 'N', actionCode: 19 },
        'Drowsy-GPS Fluctuation': { alarmSubType: 'Drowsy-GPS Fluctuation', processDescription: 'SH (drowsy-gps fluctuation)', mask: 'N', actionCode: 19 },
        'Yawning-GPS Fluctuation': { alarmSubType: 'Yawning-GPS Fluctuation', processDescription: 'SH (yawning-gps fluctuation)', mask: 'N', actionCode: 19 },
        'Drowsy-Very low speed': { alarmSubType: 'Drowsy-Very Low Speed', processDescription: 'SH (drowsy-very low speed)', mask: 'N', actionCode: 19 },
        'Yawning-Very low speed': { alarmSubType: 'Yawning-Very Low Speed', processDescription: 'SH (yawning-very low speed)', mask: 'N', actionCode: 19 }
      },
      'invalid': {
        '2': { alarmSubType: 'Normal', processDescription: 'FP (normal)', mask: 'Y', actionCode: 21 },
        '3': { alarmSubType: 'Looking Down', processDescription: 'FP (looking down)', mask: 'Y', actionCode: 21 },
        '4': { alarmSubType: 'Using Phone', processDescription: 'FP (using phone)', mask: 'Y', actionCode: 21 },
        // Add label mappings for fatigue invalid
        'Normal': { alarmSubType: 'Normal', processDescription: 'FP (normal)', mask: 'Y', actionCode: 21 },
        'Looking down': { alarmSubType: 'Looking Down', processDescription: 'FP (looking down)', mask: 'Y', actionCode: 21 },
        'Using phone': { alarmSubType: 'Using Phone', processDescription: 'FP (using phone)', mask: 'Y', actionCode: 21 }
      }
    },
    'distraction': {
      'valid': {
        '1': { alarmSubType: 'Distracted Left', processDescription: 'SH (distracted left)', mask: 'N', actionCode: 19 },
        '2': { alarmSubType: 'Distracted Right', processDescription: 'SH (distracted right)', mask: 'N', actionCode: 19 },
        '3-1': { alarmSubType: 'Distracted Left-GPS Fluctuation', processDescription: 'SH (distracted left-gps fluctuation)', mask: 'N', actionCode: 19 },
        '3-2': { alarmSubType: 'Distracted Right-GPS Fluctuation', processDescription: 'SH (distracted right-gps fluctuation)', mask: 'N', actionCode: 19 },
        '5-1': { alarmSubType: 'Distracted Left-Very Low Speed', processDescription: 'SH (distracted left-very low speed)', mask: 'N', actionCode: 19 },
        '5-2': { alarmSubType: 'Distracted Right-Very Low Speed', processDescription: 'SH (distracted right-very low speed)', mask: 'N', actionCode: 19 },
        // Add label mappings for distraction
        'Distracted Left': { alarmSubType: 'Distracted Left', processDescription: 'SH (distracted left)', mask: 'N', actionCode: 19 },
        'Distracted Right': { alarmSubType: 'Distracted Right', processDescription: 'SH (distracted right)', mask: 'N', actionCode: 19 },
        'Distracted Left-GPS Fluctuation': { alarmSubType: 'Distracted Left-GPS Fluctuation', processDescription: 'SH (distracted left-gps fluctuation)', mask: 'N', actionCode: 19 },
        'Distracted Right-GPS Fluctuation': { alarmSubType: 'Distracted Right-GPS Fluctuation', processDescription: 'SH (distracted right-gps fluctuation)', mask: 'N', actionCode: 19 },
        'Distracted Left-Very Low Speed': { alarmSubType: 'Distracted Left-Very Low Speed', processDescription: 'SH (distracted left-very low speed)', mask: 'N', actionCode: 19 },
        'Distracted Right-Very Low Speed': { alarmSubType: 'Distracted Right-Very Low Speed', processDescription: 'SH (distracted right-very low speed)', mask: 'N', actionCode: 19 }
      },
      'invalid': {
        '0': { alarmSubType: 'Not Distracted', processDescription: 'FP (not distracted)', mask: 'Y', actionCode: 21 },
        '4': { alarmSubType: 'Distracted Low Speed', processDescription: 'FP (distracted low speed)', mask: 'Y', actionCode: 21 },
        // Add label mappings for distraction invalid
        'Not Distracted': { alarmSubType: 'Not Distracted', processDescription: 'FP (not distracted)', mask: 'Y', actionCode: 21 },
        'Distracted Low Speed': { alarmSubType: 'Distracted Low Speed', processDescription: 'FP (distracted low speed)', mask: 'Y', actionCode: 21 }
      }
    },
    'abnormal': {
      'valid': {
        '2': { alarmSubType: 'Looking Back', processDescription: 'SH (looking back)', mask: 'N', actionCode: 19 },
        '3': { alarmSubType: 'Looking Back-Low Speed', processDescription: 'FP (looking back-low speed)', mask: 'Y', actionCode: 21 },
       
        '2-1': { alarmSubType: 'Looking Back-GPS Fluctuation', processDescription: 'SH (looking back-gps fluctuation)', mask: 'N', actionCode: 19 },
        '4': { alarmSubType: 'Camera Misalignment/Driver not Present', processDescription: 'SH (camera misalignment/driver not present))', mask: 'N', actionCode: 19 },
        '5': { alarmSubType: 'Face out of Frame', processDescription: 'SH (face out of frame)', mask: 'N', actionCode: 19 },
        '6': { alarmSubType: 'Hand on Face', processDescription: 'SH (hand on face)', mask: 'N', actionCode: 19 },
        '7': { alarmSubType: 'Eat & Drink', processDescription: 'SH (eat & drink)', mask: 'N', actionCode: 19 },
        '8': { alarmSubType: 'Hanging Object', processDescription: 'SH (hanging object)', mask: 'N', actionCode: 19 },
        // Add label mappings for abnormal valid
        'Looking Back': { alarmSubType: 'Looking Back', processDescription: 'SH (looking back)', mask: 'N', actionCode: 19 },
        'Looking Back-GPS Fluctuation': { alarmSubType: 'Looking Back-GPS Fluctuation', processDescription: 'SH (looking back-gps fluctuation)', mask: 'N', actionCode: 19 },
        'Camera Misalignment/Driver not Present': { alarmSubType: 'Camera Misalignment/Driver not Present', processDescription: 'SH (camera misalignment/driver not present)', mask: 'N', actionCode: 19 },
        'Face out of Frame': { alarmSubType: 'Face out of Frame', processDescription: 'SH (face out of frame)', mask: 'N', actionCode: 19 },
        'Hand on Face': { alarmSubType: 'Hand on Face', processDescription: 'SH (hand on face)', mask: 'N', actionCode: 19 },
        'Eat & Drink': { alarmSubType: 'Eat & Drink', processDescription: 'SH (eat & drink)', mask: 'N', actionCode: 19 },
        'Hanging Object': { alarmSubType: 'Hanging Object', processDescription: 'SH (hanging object)', mask: 'N', actionCode: 19 },
        'Looking Back-Low Speed': { alarmSubType: 'Looking Back-Low Speed', processDescription: 'FP (looking back-low speed)', mask: 'Y', actionCode: 21 }
     
      },
      'invalid': {
        '0': { alarmSubType: 'Not Abnormal Behavior', processDescription: 'FP (not abnormal behavior)', mask: 'Y', actionCode: 21 },
        '2-2': { alarmSubType: 'Looking Back-Very Low Speed', processDescription: 'SH (looking back-very low speed)', mask: 'N', actionCode: 19 },
        'Looking Back-Very Low Speed': { alarmSubType: 'Looking Back-Very Low Speed', processDescription: 'SH (looking back-very low speed)', mask: 'N', actionCode: 19 },
        'Not Abnormal Behavior': { alarmSubType: 'Not Abnormal Behavior', processDescription: 'FP (not abnormal behavior)', mask: 'Y', actionCode: 21 },
      }
    }
  };

  return mappings[type]?.[status]?.[classValue] || null;
};

// API endpoint to post data to third party
app.post('/api/post-alert-data', async (req, res) => {
  try {
    const { date, type, status, isUpdate } = req.body;
    
    if (!date || !type || !status) {
      return res.status(400).json({ error: 'Date, type, and status are required' });
    }

    // Read Excel file data
    const fileName = isUpdate ? `update_${status}.xlsx` : `${status}.xlsx`;
    const excelFilePath = path.join('posting', date, type, fileName);
    
    if (!fs.existsSync(excelFilePath)) {
      return res.status(404).json({ error: 'Excel file not found' });
    }

    const workbook = XLSX.readFile(excelFilePath);
    const worksheet = workbook.Sheets[workbook.SheetNames[0]];
    const excelData = XLSX.utils.sheet_to_json(worksheet);

    if (excelData.length === 0) {
      return res.status(400).json({ error: 'No data found in Excel file' });
    }

    // Prepare payload arrays
    const vaIds = [];
    const alarmSubTypes = [];
    const actionCodes = [];
    const processDescriptions = [];
    const masks = [];
    const driverIds = [];

    // Process each row
    for (const row of excelData) {
      const classValue = row.Class;
      const vaId = row.VaId;
      // Get driverId from Excel row, use empty string if null/undefined/empty
      let driverId = row.driverId;
      if (!driverId || driverId === null || driverId === undefined || driverId === 'null' || driverId === 'None') {
        driverId = "";
      }
      
      // Get mapping for this class value
      console.log(type, status, classValue, "----");
      const mapping = getClassMapping(type, status, classValue);
      
      if (mapping) {
        vaIds.push(vaId);
        alarmSubTypes.push(mapping.alarmSubType);
        actionCodes.push(mapping.actionCode);
        processDescriptions.push(mapping.processDescription);
        masks.push(mapping.mask);
        driverIds.push(driverId); // Add driverId to array (empty string if not present)
      } else {
        console.warn(`No mapping found for type: ${type}, status: ${status}, class: ${classValue}`);
      }
    }

    if (vaIds.length === 0) {
      return res.status(400).json({ error: 'No valid mappings found for the data' });
    }

    // Prepare payload with environment variables
    const payload = {
      vaId: vaIds,
      alarmSubType: alarmSubTypes,
      actionCode: actionCodes,
      processDescription: processDescriptions,
      mask: masks,
      processedBy: parseInt(PROCESSED_BY)
    };
    
    // Add driverId to payload only if at least one driverId exists (not empty string)
    const hasDriverIds = driverIds.some(id => id && id !== "");
    if (hasDriverIds) {
      payload.driverId = driverIds;
    }

    console.log('Sending payload to:', THIRD_PARTY_API_URL);
    console.log('Payload:', JSON.stringify(payload, null, 2));
//console.log(vaIds.length,"total")
  // Send to third party API using environment variable
    const thirdPartyResponse = await axios.post(THIRD_PARTY_API_URL, payload, {
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: 30000 // 30 seconds timeout
    });

    res.json({
      success: true,
      message: `Successfully posted ${vaIds.length} alerts to third party API`,
      payload: payload,
      thirdPartyResponse: thirdPartyResponse.data
    });

  } catch (error) {
    console.error('Error posting alert data:', error);
    res.status(500).json({ error: 'Failed to post alert data', details: error.message });
  }
});