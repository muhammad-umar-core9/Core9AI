import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Container,
  Typography,
  Card,
  CardMedia,
  CardContent,
  CircularProgress,
  Grid,
  Alert,
  Paper,
  Pagination,
  IconButton,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  SelectChangeEvent,
  CardActionArea,
  Button,
  Switch,
  FormControlLabel,
  Tooltip,
  Snackbar,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  DialogContentText,
} from '@mui/material';
import { format, subDays } from 'date-fns';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import Header from './Header';
import { DateRange, getStoredDateRange, setStoredDateRange } from '../utils/dateUtils';
import { BACKEND_URL, getFleetOptions } from '../config';
import DownloadIcon from '@mui/icons-material/Download';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';

interface ImageFolder {
  id: string;
  imageCount: number;
  latestTimestamp: number;
  date: string;
  previewImage: string | null;
  avgConfidence: number;
  detections: number;
  class?: string;
  driverId?: string;
  attachmentType?: string;
  fleetName?: string;
}

interface ImageInfo {
  path: string;
  alertId: string;
  timestamp: number;
  filename: string;
  class?: string;
}

interface FolderImagesResponse {
  imageInfo: ImageInfo[];
  timestamp: number;
  driverPath: string | null;
}

const AlertDetails: React.FC = () => {
  const { type } = useParams<{ type: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [folders, setFolders] = useState<ImageFolder[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [images, setImages] = useState<ImageInfo[]>([]);
  const [driverPath, setDriverPath] = useState<string | null>(null);
  const [videoPath, setVideoPath] = useState<string | null>(null);
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const [selectedFleetName, setSelectedFleetName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedFolderDate, setSelectedFolderDate] = useState<string | null>(null);
  const [selectedFolderDateTime, setSelectedFolderDateTime] = useState<string | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [status, setStatus] = useState<string>('valid');
  const storedDateRange = getStoredDateRange();
  
  // Convert to datetime-local format for inputs
  const getDateTimeLocal = (date: string, time: string = '00:00') => {
    return `${date}T${time}`;
  };
  
  const [tempStartDateTime, setTempStartDateTime] = useState<string>(
    getDateTimeLocal(storedDateRange.startDate, storedDateRange.startTime || '00:00')
  );
  const [tempEndDateTime, setTempEndDateTime] = useState<string>(
    getDateTimeLocal(storedDateRange.endDate, storedDateRange.endTime || '23:59')
  );
  
  const [dateRange, setDateRange] = useState<DateRange>(storedDateRange);
  const [copySuccess, setCopySuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [detectionsFilter, setDetectionsFilter] = useState<string>('all');
  const [isMovingAlert, setIsMovingAlert] = useState(false);
  const [currentAlertStatus, setCurrentAlertStatus] = useState<string>('valid');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [classFilterValid, setClassFilterValid] = useState<string>('all');
  const [classFilterInvalid, setClassFilterInvalid] = useState<string>('all');
  const [idSearch, setIdSearch] = useState<string>('');
  const [tempIdSearch, setTempIdSearch] = useState<string>('');
  const [idSearchError, setIdSearchError] = useState<string | null>(null);
  const [classFilterFatigueValid, setClassFilterFatigueValid] = useState<string>('all');
  const [classFilterFatigueInvalid, setClassFilterFatigueInvalid] = useState<string>('all');
  const [classFilterDistractionValid, setClassFilterDistractionValid] = useState<string>('all');
  const [classFilterDistractionInvalid, setClassFilterDistractionInvalid] = useState<string>('all');
  const [classFilterSmokingValid, setClassFilterSmokingValid] = useState<string>('all');
  const [classFilterSmokingInvalid, setClassFilterSmokingInvalid] = useState<string>('all');
  const [classFilterSeatbeltInvalid, setClassFilterSeatbeltInvalid] = useState<string>('all');
  const [classFilterAbnormalValid, setClassFilterAbnormalValid] = useState<string>('all');
  const [classFilterAbnormalInvalid, setClassFilterAbnormalInvalid] = useState<string>('all');
  const [classFilterPhoneInvalid, setClassFilterPhoneInvalid] = useState<string>('all');
  const [classSelectionDialogOpen, setClassSelectionDialogOpen] = useState(false);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [scrollPosition, setScrollPosition] = useState<number>(0);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [fleetFilter, setFleetFilter] = useState<string[]>([]);
  const [fleetOptions, setFleetOptions] = useState<string[]>([]);
  const [currentClassFilter, setCurrentClassFilter] = useState<string>('');
  const [isUpdatingClass, setIsUpdatingClass] = useState<boolean>(false);
  const [classUpdateSuccess, setClassUpdateSuccess] = useState<boolean>(false);
  const [classUpdateMessage, setClassUpdateMessage] = useState<string>('');

  const formatDateToLocalInput = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  useEffect(() => {
    // Load fleet options
    getFleetOptions().then(options => {
      setFleetOptions(options);
    });
  }, []);

  useEffect(() => {
    const fetchFolders = async () => {
      try {
        setLoading(true);
        setError(null);
        // Prepare ids param
        let idsParam = '';
        if (idSearch) {
          const ids = idSearch
            .split(',')
            .map(id => id.trim())
            .filter(Boolean)
            .join(',');
          if (ids) {
            idsParam = `&ids=${encodeURIComponent(ids)}`;
          }
        }
        // Determine correct class filter value
        let classValue = 'all';
        if (type === 'fatigue' && status === 'valid') classValue = classFilterFatigueValid;
        else if (type === 'fatigue' && status === 'invalid') classValue = classFilterFatigueInvalid;
        else if (type === 'distraction' && status === 'valid') classValue = classFilterDistractionValid;
        else if (type === 'distraction' && status === 'invalid') classValue = classFilterDistractionInvalid;
        else if (type === 'smoking' && status === 'valid') classValue = classFilterSmokingValid;
        else if (type === 'smoking' && status === 'invalid') classValue = classFilterSmokingInvalid;
        else if (type === 'seatbelt' && status === 'invalid') classValue = classFilterSeatbeltInvalid;
        else if (type === 'abnormal' && status === 'valid') classValue = classFilterAbnormalValid;
        else if (type === 'abnormal' && status === 'invalid') classValue = classFilterAbnormalInvalid;
        else if (type === 'phone' && status === 'invalid') classValue = classFilterPhoneInvalid;
        // Always include class param for types that support it
        console.log('typeee', type);
        const classParam = (type === 'fatigue' || type === 'distraction' || type === 'smoking' || type === 'seatbelt' || type === 'abnormal' || type === 'phone') ? `&class=${classValue}` : '';
        
        // Extract date and time from dateRange for API call
        const startTime = dateRange.startTime ? `${dateRange.startTime}:00` : '00:00:00';
        const endTime = dateRange.endTime ? `${dateRange.endTime}:59` : '23:59:59';
        
        // Add fleet filter parameter as comma-separated values
        const fleetParam = fleetFilter.length > 0
          ? `&fleet=${encodeURIComponent(fleetFilter.join(','))}`
          : '';
        
        const response = await fetch(
          `${BACKEND_URL}/api/images/date-range?type=${type}&status=${status}&startDate=${dateRange.startDate}&endDate=${dateRange.endDate}&startTime=${startTime}&endTime=${endTime}&page=${page}&limit=30&detectionsFilter=${detectionsFilter}${classParam}${idsParam}${fleetParam}`
        );
        if (!response.ok) {
          throw new Error('Failed to fetch folders');
        }
        const data = await response.json();
        setFolders(data.folders);
        setTotalPages(data.totalPages);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchFolders();
  }, [type, page, dateRange, status, detectionsFilter, classFilter, idSearch, fleetFilter]);

  useEffect(() => {
    if (type === 'fatigue' && status === 'valid') {
      setClassFilter(classFilterFatigueValid);
    } else if (type === 'fatigue' && status === 'invalid') {
      setClassFilter(classFilterFatigueInvalid);
    } else if (type === 'distraction' && status === 'valid') {
      setClassFilter(classFilterDistractionValid);
    } else if (type === 'distraction' && status === 'invalid') {
      setClassFilter(classFilterDistractionInvalid);
    } else if (type === 'smoking' && status === 'valid') {
      setClassFilter(classFilterSmokingValid);
    } else if (type === 'smoking' && status === 'invalid') {
      setClassFilter(classFilterSmokingInvalid);
    } else if (type === 'seatbelt' && status === 'invalid') {
      setClassFilter(classFilterSeatbeltInvalid);
    } else if (type === 'abnormal' && status === 'valid') {
      setClassFilter(classFilterAbnormalValid);
    } else if (type === 'abnormal' && status === 'invalid') {
      setClassFilter(classFilterAbnormalInvalid);
    } else if (type === 'phone' && status === 'invalid') {
      setClassFilter(classFilterPhoneInvalid);
    }
  }, [type, status, classFilterFatigueValid, classFilterFatigueInvalid, classFilterDistractionValid, classFilterDistractionInvalid, classFilterSmokingValid, classFilterSmokingInvalid, classFilterSeatbeltInvalid, classFilterAbnormalValid, classFilterAbnormalInvalid, classFilterPhoneInvalid]);

  useEffect(() => {
    setClassFilterFatigueValid('all');
    setClassFilterFatigueInvalid('all');
    setClassFilterDistractionValid('all');
    setClassFilterDistractionInvalid('all');
    setClassFilterSmokingValid('all');
    setClassFilterSmokingInvalid('all');
    setClassFilterSeatbeltInvalid('all');
    setClassFilterAbnormalValid('all');
    setClassFilterAbnormalInvalid('all');
    setClassFilterPhoneInvalid('all');
    setClassFilter('all');
  }, [type, status]);

  useEffect(() => {
    if (!selectedFolder && scrollPosition > 0) {
      // Only restore scroll position if we're not viewing an alert and have a saved position
      setTimeout(() => {
        window.scrollTo({
          top: scrollPosition,
          behavior: 'smooth'
        });
      }, 100);
    }
  }, [selectedFolder, folders]);

  useEffect(() => {
    // Reset scroll position when page or filters change
    setScrollPosition(0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [page, status, detectionsFilter, classFilter, idSearch, dateRange, fleetFilter]);

  const handleFolderClick = (folderId: string, date: string, driverId?: string, fleetName?: string) => {
    // Save current scroll position
    setScrollPosition(window.pageYOffset || document.documentElement.scrollTop);
    
    setSelectedFolder(folderId);
    setSelectedFolderDate(date);
    setSelectedDriverId(driverId || null);
    setSelectedFleetName(fleetName || null);
    setImages([]);
    setDriverPath(null);
    setVideoPath(null);
    setImageLoading(true);
    setImageError(null);
    setCurrentAlertStatus(status);

    const url = driverId 
      ? `${BACKEND_URL}/api/folder-images?type=${type}&status=${status}&folderId=${folderId}&date=${date}&driverId=${driverId}`
      : `${BACKEND_URL}/api/folder-images?type=${type}&status=${status}&folderId=${folderId}&date=${date}`;

    fetch(url)
      .then(response => {
        if (!response.ok) {
          throw new Error('Failed to fetch images');
        }
        return response.json();
      })
      .then((data) => {
        setImages(data.imageInfo);
        setDriverPath(data.driverPath);
        setVideoPath(data.videoPath || null);
        const newTimeStamp = data.imageInfo[0]?.timestamp||"empty";
        // Parse timestamp to mm/dd/yyyy hh:mm:ss format
        const date = new Date(newTimeStamp * 1000); // Convert seconds to milliseconds
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        const year = date.getFullYear();
        const hours = String(date.getHours()).padStart(2, '0');
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const seconds = String(date.getSeconds()).padStart(2, '0');
        const formattedDateTime = `${month}/${day}/${year} ${hours}:${minutes}:${seconds}`;
        setSelectedFolderDateTime(formattedDateTime);
        
        setImageLoading(false);
       
      })
      .catch(err => {
        setImageError(err instanceof Error ? err.message : 'An error occurred');
        setImageLoading(false);
      });
  };

  const handleStartDateTimeChange = (newValue: Date | null) => {
    if (newValue) {
      setTempStartDateTime(formatDateToLocalInput(newValue));
    }
  };

  const handleEndDateTimeChange = (newValue: Date | null) => {
    if (newValue) {
      setTempEndDateTime(formatDateToLocalInput(newValue));
    }
  };

  const handleDateSubmit = () => {
    // Validate and trigger search for IDs
    const ids = tempIdSearch
      .split(',')
      .map(id => id.trim())
      .filter(Boolean);
    if (tempIdSearch && ids.some(id => !/^[-\w]+$/.test(id))) {
      setIdSearchError('IDs must be alphanumeric, hyphen or underscore, comma separated.');
      return;
    }
    setIdSearchError(null);
    setIdSearch(tempIdSearch);
    
    // Extract date and time from datetime-local values
    const startParts = tempStartDateTime.split('T');
    const endParts = tempEndDateTime.split('T');
    
    const dateRangeToStore: DateRange = {
      startDate: startParts[0],
      endDate: endParts[0],
      startTime: startParts[1] || '00:00',
      endTime: endParts[1] || '23:59'
    };
    
    setDateRange(dateRangeToStore);
    setStoredDateRange(dateRangeToStore);
    setPage(1);
    setSelectedFolder(null);
    setImages([]);
    setDriverPath(null);
    setVideoPath(null);
    setSelectedFleetName(null);
  };

  const handleStatusChange = (event: SelectChangeEvent) => {
    setStatus(event.target.value);
  };

  const handleDetectionsFilterChange = (event: SelectChangeEvent) => {
    setDetectionsFilter(event.target.value);
    setPage(1); // Reset to first page when filter changes
  };

  const handleClassFilterValidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterValid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterFatigueValidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterFatigueValid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };
  const handleClassFilterFatigueInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterFatigueInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };
  const handleClassFilterDistractionValidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterDistractionValid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };
  const handleClassFilterDistractionInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterDistractionInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };
  const handleClassFilterSmokingValidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterSmokingValid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };
  const handleClassFilterSmokingInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterSmokingInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterSeatbeltInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterSeatbeltInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterAbnormalValidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterAbnormalValid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterAbnormalInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterAbnormalInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const handleClassFilterPhoneInvalidChange = (event: SelectChangeEvent<string>) => {
    setClassFilterPhoneInvalid(event.target.value as string);
    setClassFilter(event.target.value as string);
    setPage(1);
  };

  const getReadableDate = (timestamp: number): string => {
    const date = new Date(timestamp * 1000);
    // Use UTC methods to avoid timezone conversion
    const year = date.getUTCFullYear();
    const month = date.getUTCMonth();
    const day = date.getUTCDate();
    const hours = date.getUTCHours();
    const minutes = date.getUTCMinutes();
    
    // Format month name
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthName = monthNames[month];
    
    // Format hours in 12-hour format with AM/PM
    const hours12 = hours % 12 || 12;
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const minutesStr = minutes.toString().padStart(2, '0');
    
    return `${monthName} ${day.toString().padStart(2, '0')}, ${year} ${hours12.toString().padStart(2, '0')}:${minutesStr} ${ampm}`;
  };

  const handleBackClick = () => {
    if (selectedFolder) {
    setSelectedFolder(null);
    setImages([]);
    setDriverPath(null);
    setVideoPath(null);
    setSelectedFleetName(null);
      
      // Restore scroll position after a brief delay to ensure DOM is updated
      setTimeout(() => {
        window.scrollTo({
          top: scrollPosition,
          behavior: 'smooth' 
        });
      }, 10);
    } else {
      navigate('/dashboard');
    }
  };

  const handleStatusToggle = async () => {
    if (!selectedFolder || !selectedFolderDate) return;
    
    const newStatus = status === 'valid' ? 'invalid' : 'valid';
    
    // For fatigue, distraction, and abnormal, show class selection dialog
    if (type === 'fatigue' || type === 'distraction' || type === 'abnormal') {
      setClassSelectionDialogOpen(true);
      return;
    }
    
    // For other types, proceed with normal move
    await performMoveAlert(newStatus);
  };

  const performMoveAlert = async (newStatus: string, newClass?: string) => {
    if (!selectedFolder || !selectedFolderDate) return;
    
    try {
      // Save current scroll position before moving alert
      const currentScrollPosition = window.pageYOffset || document.documentElement.scrollTop;
      
      let classValue = 'all';
      if (type === 'fatigue' && status === 'valid') classValue = classFilterFatigueValid;
      else if (type === 'fatigue' && status === 'invalid') classValue = classFilterFatigueInvalid;
      else if (type === 'distraction' && status === 'valid') classValue = classFilterDistractionValid;
      else if (type === 'distraction' && status === 'invalid') classValue = classFilterDistractionInvalid;
      else if (type === 'smoking' && status === 'valid') classValue = classFilterSmokingValid;
      else if (type === 'smoking' && status === 'invalid') classValue = classFilterSmokingInvalid;
      else if (type === 'seatbelt' && status === 'invalid') classValue = classFilterSeatbeltInvalid;
      else if (type === 'abnormal' && status === 'valid') classValue = classFilterAbnormalValid;
      else if (type === 'abnormal' && status === 'invalid') classValue = classFilterAbnormalInvalid;
      else if (type === 'phone' && status === 'invalid') classValue = classFilterPhoneInvalid;
      // Always include class param for types that support it
      console.log('typeee', type);
      const classParam = (type === 'fatigue' || type === 'distraction' || type === 'smoking' || type === 'seatbelt' || type === 'abnormal' || type === 'phone') ? `&class=${classValue}` : '';
     

      setIsMovingAlert(true);
      
      const requestBody: any = {
        alertId: selectedFolder,
        date: selectedFolderDate,
        dateTime: selectedFolderDateTime,
        type,
        newStatus,
      };

      console.log('requestBody', requestBody);
      
      // Add newClass if provided
      if (newClass) {
        requestBody.newClass = newClass;
      }
      
      const response = await fetch(`${BACKEND_URL}/api/move-alert`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        throw new Error('Failed to move alert');
      }

      // Close the alert view without changing the filter status
      setSelectedFolder(null);
      setImages([]);
      setDriverPath(null);
      setVideoPath(null);
      setSelectedFleetName(null);
      
      // Refresh the folders list with the current filter status
      const startTime = dateRange.startTime ? `${dateRange.startTime}:00` : '00:00:00';
      const endTime = dateRange.endTime ? `${dateRange.endTime}:59` : '23:59:59';
      const fleetParam = fleetFilter.length > 0
        ? `&fleet=${encodeURIComponent(fleetFilter.join(','))}`
        : '';
      
      const foldersResponse = await fetch(
        `${BACKEND_URL}/api/images/date-range?type=${type}&status=${status}&startDate=${dateRange.startDate}&endDate=${dateRange.endDate}&startTime=${startTime}&endTime=${endTime}&page=${page}&limit=30&detectionsFilter=${detectionsFilter}${classParam}${fleetParam}`
      );
      if (!foldersResponse.ok) {
        throw new Error('Failed to fetch updated folders');
      }
      const data = await foldersResponse.json();
      setFolders(data.folders);
      setTotalPages(data.totalPages);
      
      // Restore scroll position after data refresh
      setTimeout(() => {
        window.scrollTo({
          top: currentScrollPosition,
          behavior: 'smooth'
        });
      }, 100);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setIsMovingAlert(false);
    }
  };

  const handleClassSelectionConfirm = async (selectedClass: string) => {
    const newStatus = status === 'valid' ? 'invalid' : 'valid';
    await performMoveAlert(newStatus, selectedClass);
  };

  // Get class options for current status (not the opposite status)
  const getCurrentStatusClassOptions = () => {
    if (type === 'fatigue' && status === 'valid') {
      return [
        { value: '0', label: 'Drowsy' },
        { value: '1', label: 'Yawning' },
        { value: '5-0', label: 'Drowsy-GPS Fluctuation' },
        { value: '5-1', label: 'Yawning-GPS Fluctuation' },
        { value: '6-0', label: 'Drowsy-Very low speed' },
        { value: '6-1', label: 'Yawning-Very low speed' },
      ];
    } else if (type === 'fatigue' && status === 'invalid') {
      return [
        { value: '2', label: 'Not Fatigued' },
        { value: '3', label: 'Looking down' },
        { value: '4', label: 'Using phone' }
      ];
    } else if (type === 'distraction' && status === 'valid') {
      return [
        { value: '1', label: 'Distracted Left' },
        { value: '2', label: 'Distracted Right' },
        { value: '3-1', label: 'Distracted Left-GPS Fluctuation' },
        { value: '3-2', label: 'Distracted Right-GPS Fluctuation' },
        { value: '5-1', label: 'Distracted Left-Very Low Speed' },
        { value: '5-2', label: 'Distracted Right-Very Low Speed' },
      ];
    } else if (type === 'distraction' && status === 'invalid') {
      return [
        { value: '0', label: 'Not Distracted' },
        { value: '4', label: 'Distracted Low Speed' }
      ];
    } else if (type === 'abnormal' && status === 'valid') {
      return [
        { value: '2', label: 'Looking Back' },
        { value: '2-1', label: 'Looking Back-GPS Fluctuation' },
        { value: '3', label: 'Looking Back-Low Speed' },
        { value: '4', label: 'Camera Misalignment/Driver not Present' },
        { value: '5', label: 'Face out of Frame' },
        { value: '6', label: 'Hand on Face' },
        { value: '7', label: 'Eat & Drink' },
        { value: '8', label: 'Hanging Object' }
      ];
    } else if (type === 'abnormal' && status === 'invalid') {
      return [
        { value: '0', label: 'Not Abnormal Behavior' },
        { value: '2-2', label: 'Looking Back-Very Low Speed' }
      ];
    }
    return [];
  };

  // Handle class update without moving alert
  const handleClassUpdate = async (newClass: string) => {
    if (!selectedFolder || !selectedFolderDate || !newClass) return;
    
    try {
      setIsUpdatingClass(true);
      
      const requestBody = {
        alertId: selectedFolder,
        date: selectedFolderDate,
        type,
        status,
        newClass
      };

      const response = await fetch(`${BACKEND_URL}/api/update-alert-class`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update alert class');
      }

      const result = await response.json();
      console.log('Class update result:', result);

      // Refresh the images to show updated filenames
      const url = selectedDriverId 
        ? `${BACKEND_URL}/api/folder-images?type=${type}&status=${status}&folderId=${selectedFolder}&date=${selectedFolderDate}&driverId=${selectedDriverId}`
        : `${BACKEND_URL}/api/folder-images?type=${type}&status=${status}&folderId=${selectedFolder}&date=${selectedFolderDate}`;

      const imagesResponse = await fetch(url);
      if (imagesResponse.ok) {
        const imagesData = await imagesResponse.json();
        setImages(imagesData.imageInfo);
      }

      // Reset the dropdown
      setCurrentClassFilter('');
      
      // Show success message
      setClassUpdateMessage(result.message || 'Class updated successfully');
      setClassUpdateSuccess(true);
    } catch (err) {
      console.error('Error updating class:', err);
      setError(err instanceof Error ? err.message : 'An error occurred while updating class');
      setCurrentClassFilter(''); // Reset on error
    } finally {
      setIsUpdatingClass(false);
    }
  };

  const getClassLabel = (classValue: string): string => {
    switch (classValue) {
      case '0':
        return 'Drowsy';
      case '1':
        return 'Yawning';
      case '2':
        return 'Not Fatigued';
        case '3':
        return 'Looking down';
          case '4':
            return 'Using phone';
            case '5-0':
              return 'Drowsy-GPS Fluctuation';
            case '5-1':
              return 'Yawning-GPS Fluctuation';
            case '6-0':
              return 'Drowsy-Very low speed';
            case '6-1':
              return 'Yawning-Very low speed';
      case 'missing attachment':
        return 'Missing Attachment';
      case 'corrupt attachment':
        return 'AI unable to process';
      case 'partial attachment':
        return 'Required Attachment Missing';
      case 'with images':
        return 'With Images';
      default:
        return 'Unknown';
    }
  };


  const getDistractionLabel = (classValue: string): string => {
    switch (classValue) {
      case '0':
        return 'Not distracted';
      case '1':
        return 'Distracted Left';
      case '2':
        return 'Distracted Right';
        case '3-1':
        return 'Distracted Left-GPS Fluctuation';
        case '3-2':
          return 'Distracted Right-GPS Fluctuation';
        case '5-1':
            return 'Distracted Left-Very low speed';
        case '5-2':
          return 'Distracted Right-Very low speed';
          case '4':
            return 'Distracted Low Speed';
      case 'missing attachment':
        return 'Missing Attachment';
      case 'corrupt attachment':
        return 'AI unable to process';
      case 'partial attachment':
        return 'Required Attachment Missing';
      case 'with images':
        return 'With Images';
      default:
        return 'Unknown';
    }
  };

  const getSmokingLabel = (classValue: string): string => {
    switch (classValue) {
      case '0':
        return 'Safety Hazard';
      case '1':
        return 'False Positive';
      case '2':
        return 'GPS Issue';
        case '3':
        return 'Speed 0 - Veh Stopped';
      case 'missing attachment':
        return 'Missing Attachment';
      case 'corrupt attachment':
        return 'AI unable to process';
      case 'partial attachment':
        return 'Required Attachment Missing';
      case 'with images':
        return 'With Images';
      default:
        return 'Unknown';
    }
  };

  const getAbnormalLabel = (classValue: string): string => {
    switch (classValue) {
      case '0':
        return 'Not Abnormal Behavior';
      case '2':
        return 'Looking Back';
      case '2-1':
        return 'Looking Back-GPS Fluctuation';
      case '2-2':
        return 'Looking Back-Very Low Speed';
      case '3':
        return 'Looking Back-Low Speed';
      case '4':
        return 'Camera Misalignment/Driver not Present';
      case '5':
        return 'Face out of Frame';
      case '6':
        return 'Hand on Face';
      case '7':
        return 'Eat & Drink';
      case '8':
        return 'Hanging object';
      case 'missing attachment':
        return 'Missing Attachment';
      case 'corrupt attachment':
        return 'AI Unable to Process';
      case 'partial attachment':
        return 'Required Attachment Missing';
      case 'with images':
        return 'With Images';
      default:
        return 'Unknown';
    }
  };

  const getAttachmentTypeLabel = (classValue: string): string => {
    switch (classValue) {
      case 'with images':
        return 'With Images';
      case 'missing attachment':
        return 'Missing Attachment';
      case 'corrupt attachment':
        return 'AI unable to process';
      case 'partial attachment':
        return 'Required Attachment Missing';
      default:
        return 'Unknown';
    }
  };

  const handleDownloadIds = async () => {
    try {
      // Prepare ids param
      let idsParam = '';
      if (idSearch) {
        const ids = idSearch
          .split(',')
          .map(id => id.trim())
          .filter(Boolean)
          .join(',');
        if (ids) {
          idsParam = `&ids=${encodeURIComponent(ids)}`;
        }
      }
      const classParam = (type === 'fatigue' || type === 'distraction' || type === 'smoking' || type === 'seatbelt' || type === 'abnormal' || type === 'phone') ? `&class=${classFilter}` : '';
      const startTime = dateRange.startTime ? `${dateRange.startTime}:00` : '00:00:00';
      const endTime = dateRange.endTime ? `${dateRange.endTime}:59` : '23:59:59';
      const fleetParam = fleetFilter.length > 0
        ? `&fleet=${encodeURIComponent(fleetFilter.join(','))}`
        : '';
      const url = `${BACKEND_URL}/api/images/ids-export?type=${type}&status=${status}&startDate=${dateRange.startDate}&endDate=${dateRange.endDate}&startTime=${startTime}&endTime=${endTime}&detectionsFilter=${detectionsFilter}${classParam}${idsParam}${fleetParam}`;
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('Failed to fetch alert IDs');
      }
      const idsList = await response.json();
      if (!Array.isArray(idsList) || idsList.length === 0) {
        alert('No alert IDs found for the selected filters.');
        return;
      }
      
      // Check if the response contains objects with id and licenseNumber properties
      const hasLicenseNumbers = idsList.length > 0 && typeof idsList[0] === 'object' && 'id' in idsList[0];
      
      // Prepare XLSX data
      let ws;
      if (hasLicenseNumbers) {
        // New format with license numbers
        const headers = ['Alert ID', 'License Number'];
        const data = idsList.map((item: { id: string; licenseNumber: string }) => [item.id, item.licenseNumber]);
        ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
      } else {
        // Fallback to old format (just IDs)
        ws = XLSX.utils.aoa_to_sheet([['Alert ID'], ...idsList.map((id: string) => [id])]);
      }
      
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Alert IDs');
      // Filename: type_status_startDate_endDate.xlsx
      const filename = `${type}_${status}_${dateRange.startDate}_${dateRange.endDate}.xlsx`;
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      saveAs(new Blob([wbout], { type: 'application/octet-stream' }), filename);
    } catch (err) {
      alert('Failed to download alert IDs.');
    }
  };

  const handleCopyId = async (id: string, event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      // Check if we're in a secure context (HTTPS)
      if (window.isSecureContext && navigator.clipboard) {
        console.log('Secure context and clipboard available');
        // Use modern clipboard API for HTTPS
        await navigator.clipboard.writeText(id);
      } else {
        console.log('HTTP context or clipboard not available');
        // Use fallback for HTTP
        const textArea = document.createElement('textarea');
        textArea.value = id;
        textArea.style.position = 'fixed';
        textArea.style.left = '-999999px';
        textArea.style.top = '-999999px';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        
        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        
        if (!successful) {
          throw new Error('Copy command failed');
        }
      }
      
      setCopySuccess(true);
    } catch (err) {
      console.error('Failed to copy ID:', err);
      // Show user a manual copy option
      alert(`Please copy this ID manually: ${id}`);
    }
  };

  if (error || !type) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">{error || 'Alert type not found'}</Alert>
      </Box>
    );
  }

  return (
    <>
      <Header />
      <Box sx={{ p: 3 }} ref={scrollContainerRef}>
       

        <Paper sx={{ p: 2, mb: 3 }}>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <IconButton onClick={handleBackClick} size="small">
                <ArrowBackIcon />
              </IconButton>
              <Typography variant="h6">
                {type.charAt(0).toUpperCase() + type.slice(1)} Alerts
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, alignItems: 'center', width: { xs: '100%', md: 'auto' } }}>
              <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                <InputLabel id="fleet-label">Fleet</InputLabel>
                <Select
                  labelId="fleet-label"
                  multiple
                  value={fleetFilter}
                  label="Fleet"
                  renderValue={(selected) => {
                    const selectedFleets = selected as string[];
                    if (selectedFleets.length === 0) return 'All Fleets';
                    if (selectedFleets.length === 1) return selectedFleets[0];
                    return `${selectedFleets[0]} & ${selectedFleets.length - 1} more`;
                  }}
                  onChange={(e) => {
                    const value = e.target.value;
                    setFleetFilter(typeof value === 'string' ? value.split(',') : value);
                    setPage(1);
                  }}
                >
                  {fleetOptions.map((fleet) => (
                    <MenuItem key={fleet} value={fleet}>
                      {fleet}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel id="status-label">Status</InputLabel>
                <Select
                  labelId="status-label"
                  value={status}
                  label="Status"
                  onChange={handleStatusChange}
                >
                  <MenuItem value="valid">Safety Hazard</MenuItem>
                  <MenuItem value="invalid">False Positive</MenuItem>
                </Select>
              </FormControl>
              {type === 'fatigue' && status === 'valid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-fatigue-valid">Class</InputLabel>
                  <Select
                    labelId="class-label-fatigue-valid"
                    value={classFilterFatigueValid}
                    label="Class"
                    onChange={handleClassFilterFatigueValidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="0">Drowsy</MenuItem>
                    <MenuItem value="1">Yawning</MenuItem>
                    <MenuItem value="5-0">Drowsy-GPS Fluctuation</MenuItem>
                    <MenuItem value="5-1">Yawning-GPS Fluctuation</MenuItem>
                    <MenuItem value="6-0">Drowsy-Very low speed</MenuItem>
                    <MenuItem value="6-1">Yawning-Very low speed</MenuItem>
                  </Select>
                </FormControl>
              )}
              {type === 'fatigue' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-fatigue-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-fatigue-invalid"
                    value={classFilterFatigueInvalid}
                    label="Class"
                    onChange={handleClassFilterFatigueInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="2">Not Fatigued</MenuItem>
                    <MenuItem value="3">Looking down</MenuItem>
                    <MenuItem value="4">Using phone</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI unable to process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                  </Select>
                </FormControl>
              )}





              {type === 'distraction' && status === 'valid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-distraction-valid">Class</InputLabel>
                  <Select
                    labelId="class-label-distraction-valid"
                    value={classFilterDistractionValid}
                    label="Class"
                    onChange={handleClassFilterDistractionValidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="1">Distracted Left</MenuItem>
                    <MenuItem value="2">Distracted Right</MenuItem>
                    <MenuItem value="3-1">Distracted Left-GPS Fluctuation</MenuItem>
                    <MenuItem value="3-2">Distracted Right-GPS Fluctuation</MenuItem>
                    <MenuItem value="5-1">Distracted Left-Very Low Speed</MenuItem>
                    <MenuItem value="5-2">Distracted Right-Very Low Speed</MenuItem>
                  </Select>
                </FormControl>
              )}
              {type === 'distraction' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-distraction-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-distraction-invalid"
                    value={classFilterDistractionInvalid}
                    label="Class"
                    onChange={handleClassFilterDistractionInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="0">Not Distracted</MenuItem>
                    <MenuItem value="4">Distracted Low Speed</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI unable to process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                  </Select>
                </FormControl>
              )}
              
               {type === 'smoking' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-smoking-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-smoking-invalid"
                    value={classFilterSmokingInvalid}
                    label="Class"
                    onChange={handleClassFilterSmokingInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI unable to process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                  </Select>
                </FormControl>
              )}
              {type === 'seatbelt' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-seatbelt-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-seatbelt-invalid"
                    value={classFilterSeatbeltInvalid}
                    label="Class"
                    onChange={handleClassFilterSeatbeltInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI unable to process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                  </Select>
                </FormControl>
              )}
              {type === 'abnormal' && status === 'valid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-abnormal-valid">Class</InputLabel>
                  <Select
                    labelId="class-label-abnormal-valid"
                    value={classFilterAbnormalValid}
                    label="Class"
                    onChange={handleClassFilterAbnormalValidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="4">Camera Misalignment/Driver not Present</MenuItem>
                    <MenuItem value="8">Hanging Object</MenuItem>
                    <MenuItem value="5">Face out of Frame</MenuItem>
                    <MenuItem value="7">Eat & Drink</MenuItem>
                    <MenuItem value="6">Hand on Face</MenuItem>    
                    <MenuItem value="2">Looking Back</MenuItem>
                    <MenuItem value="2-1">Looking Back-GPS Fluctuation</MenuItem>
                    <MenuItem value="3">Looking Back-Low Speed</MenuItem>
                  
                  </Select>
                </FormControl>
              )}
              {type === 'abnormal' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-abnormal-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-abnormal-invalid"
                    value={classFilterAbnormalInvalid}
                    label="Class"
                    onChange={handleClassFilterAbnormalInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="0">Not Abnormal Behavior</MenuItem>
                    <MenuItem value="2-2">Looking Back-Very Low Speed</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI Unable to Process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                    
                   
                  </Select>
                </FormControl>
              )}
              {type === 'phone' && status === 'invalid' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="class-label-phone-invalid">Class</InputLabel>
                  <Select
                    labelId="class-label-phone-invalid"
                    value={classFilterPhoneInvalid}
                    label="Class"
                    onChange={handleClassFilterPhoneInvalidChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="with images">With Images</MenuItem>
                    <MenuItem value="missing attachment">Missing Attachment</MenuItem>
                    <MenuItem value="corrupt attachment">AI unable to process</MenuItem>
                    <MenuItem value="partial attachment">Required Attachment Missing</MenuItem>
                  </Select>
                </FormControl>
              )}
              {type !== 'seatbelt' && (
                <FormControl size="small" sx={{ minWidth: { xs: 120, sm: 130 } }}>
                  <InputLabel id="detections-label">Detections</InputLabel>
                  <Select
                    labelId="detections-label"
                    value={detectionsFilter}
                    label="Detections"
                    onChange={handleDetectionsFilterChange}
                  >
                    <MenuItem value="all">All</MenuItem>
                    <MenuItem value="zero">Zero</MenuItem>
                    <MenuItem value="non-zero">Non Zero</MenuItem>
                  </Select>
                </FormControl>
              )}
              <LocalizationProvider dateAdapter={AdapterDateFns}>
                <DateTimePicker
                  label="Start Date & Time"
                  ampm={false}
                  value={tempStartDateTime ? new Date(tempStartDateTime) : null}
                  onChange={handleStartDateTimeChange}
                  timeSteps={{ hours: 1, minutes: 1, seconds: 1 }}
                  format="dd/MM/yyyy HH:mm"
                  slotProps={{
                    textField: {
                      size: 'small',
                      sx: { width: { xs: '100%', sm: '200px', md: '220px' } },
                      InputLabelProps: { shrink: true }
                    }
                  }}
                />
                <DateTimePicker
                  label="End Date & Time"
                  ampm={false}
                  value={tempEndDateTime ? new Date(tempEndDateTime) : null}
                  onChange={handleEndDateTimeChange}
                  timeSteps={{ hours: 1, minutes: 1, seconds: 1 }}
                  format="dd/MM/yyyy HH:mm"
                  slotProps={{
                    textField: {
                      size: 'small',
                      sx: { width: { xs: '100%', sm: '200px', md: '220px' } },
                      InputLabelProps: { shrink: true }
                    }
                  }}
                />
              </LocalizationProvider>
              <TextField
                label="Search by Alert ID(s)"
                placeholder="e.g. 123,456"
                value={tempIdSearch}
                onChange={e => setTempIdSearch(e.target.value)}
                size="small"
                sx={{ width: { xs: '100%', sm: '180px', md: '200px' } }}
                InputLabelProps={{ shrink: true }}
                error={!!idSearchError}
                helperText={idSearchError}
              />
              <Button
                variant="contained"
                onClick={handleDateSubmit}
                disabled={isSubmitting}
                size="small"
                sx={{ width: { xs: '100%', sm: 'auto' } }}
              >
                {isSubmitting ? <CircularProgress size={20} /> : 'Filter Images'}
              </Button>
              <IconButton
                color="primary"
                onClick={handleDownloadIds}
                title="Download Alert IDs as XLSX"
                size="small"
              >
                <DownloadIcon />
              </IconButton>
            </Box>
          </Box>
        </Paper>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
            <CircularProgress />
          </Box>
        ) : error ? (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        ) : (
          <>
            {selectedFolder && (
              <Box sx={{ mb: 1, ml:3, display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: 2 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={false}
                      onChange={handleStatusToggle}
                      disabled={isMovingAlert || isUpdatingClass}
                    />
                  }
                  label={status === 'valid' ? 'Mark False Positive' : 'Mark Safety Hazard'}
                />
                {/* Class update dropdown for fatigue, distraction, and abnormal */}
                {(type === 'fatigue' || type === 'distraction' || type === 'abnormal') && (
                  <FormControl size="small" sx={{ minWidth: 200 }}>
                    <InputLabel id="update-class-label">Update Class</InputLabel>
                    <Select
                      labelId="update-class-label"
                      value={currentClassFilter}
                      label="Update Class"
                      onChange={(e) => handleClassUpdate(e.target.value)}
                      disabled={isMovingAlert || isUpdatingClass}
                    >
                      <MenuItem value="">Select Class...</MenuItem>
                      {getCurrentStatusClassOptions().map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                )}
                {(isMovingAlert || isUpdatingClass) && <CircularProgress size={20} sx={{ ml: 2 }} />}
              </Box>
            )}
            <Grid container spacing={3}>
              {!selectedFolder ? (
                folders.map((folder, index) => (
                  <Grid item xs={12} sm={6} md={3} key={folder.id}>
                    <Card 
                      sx={{ 
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        transition: 'transform 0.2s',
                        '&:hover': {
                          transform: 'scale(1.02)',
                          boxShadow: 3
                        }
                      }}
                    >
                      <CardActionArea onClick={() => handleFolderClick(folder.id, folder.date, folder.driverId, folder.fleetName)}>
                        {folder.previewImage ? (
                          <CardMedia
                            component="img"
                            height="100"
                            width="100%"
                            image={`${BACKEND_URL}${folder.previewImage}`}
                            alt={`Folder ${folder.id}`}
                            sx={{ 
                              objectFit: 'contain',
                              backgroundColor: '#f5f5f5',
                              width: '100%',
                              minHeight: '160px'
                            }}
                          />
                        ) : (
                          <Box sx={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            justifyContent: 'center', 
                            height: '160px',
                            backgroundColor: '#f5f5f5',
                            color: 'text.secondary'
                          }}>
                            <Typography variant="body2">
                              {folder.attachmentType === 'missing attachment' ? 'Missing Attachment' : 
                               folder.attachmentType === 'corrupt attachment' ? 'AI unable to process' : 
                               folder.attachmentType === 'partial attachment' ? 'Required Attachment Missing' : 
                               'No Preview'}
                            </Typography>
                          </Box>
                        )}
                        <CardContent sx={{ p: 1.5 }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography variant="subtitle1" component="div" sx={{ fontSize: '0.9rem', fontWeight: 'bold' }}>
                              Index {((page - 1) * 30) + index + 1}
                            </Typography>
                            {folder.fleetName && (
                              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                                Fleet: {folder.fleetName}
                              </Typography>
                            )}
                          </Box>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Typography variant="subtitle1" component="div" sx={{ fontSize: '0.8rem', fontWeight: 'bold' }}>
                              VaId {folder.id}
                            </Typography>
                            <Tooltip title="Copy ID">
                              <IconButton 
                                size="small" 
                                onClick={(event) => handleCopyId(folder.id, event)}
                                sx={{ p: 0.5 }}
                              >
                                <ContentCopyIcon sx={{ fontSize: '0.8rem' }} />
                              </IconButton>
                            </Tooltip>
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                              {folder.imageCount} images
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                              {folder.detections} detections
                            </Typography>
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                                {getReadableDate(folder.latestTimestamp)}
                              </Typography>
                             
                              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                                Driver: {folder.driverId ? folder.driverId : 'Null'}
                              </Typography>
                            
                          </Box>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Box sx={{ flex: 1 }}>
                              {type === 'fatigue' && folder.class && (
                                <Typography 
                                  variant="body2" 
                                  color="text.secondary" 
                                  sx={{ 
                                    fontSize: '0.6rem',
                                    color: folder.class === '0' ? 'error.main' : 
                                           folder.class === '1' ? 'warning.main' : 
                                           folder.class === 'missing attachment' || folder.class === 'corrupt attachment' ? 'error.main' :
                                           folder.class === 'with images' ? 'success.main' :
                                           'success.main'
                                  }}
                                >
                                  Status: {getClassLabel(folder.class)}
                                </Typography>
                              )}
                              {type === 'distraction' && folder.class && (
                                <Typography 
                                  variant="body2" 
                                  color="text.secondary" 
                                  sx={{ 
                                    fontSize: '0.6rem',
                                    color: folder.class === '0' ? 'error.main' : 
                                           folder.class === '1' ? 'warning.main' : 
                                           folder.class === 'missing attachment' || folder.class === 'corrupt attachment' ? 'error.main' :
                                           folder.class === 'with images' ? 'success.main' :
                                           'success.main'
                                  }}
                                >
                                  Status: {getDistractionLabel(folder.class)}
                                </Typography>
                              )}
                               {type === 'smoking' && folder.class && (
                                <Typography 
                                  variant="body2" 
                                  color="text.secondary" 
                                  sx={{ 
                                    fontSize: '0.6rem',
                                    color: folder.class === '0' ? 'error.main' : 
                                           folder.class === '1' ? 'warning.main' : 
                                           folder.class === 'missing attachment' || folder.class === 'corrupt attachment' ? 'error.main' :
                                           folder.class === 'with images' ? 'success.main' :
                                           'success.main'
                                  }}
                                >
                                  Status: {getSmokingLabel(folder.class)}
                                </Typography>
                              )}
                              {type === 'abnormal' && folder.class && (
                                <Typography 
                                  variant="body2" 
                                  color="text.secondary" 
                                  sx={{ 
                                    fontSize: '0.6rem',
                                    color: folder.class === '2' || folder.class === '2-1' || folder.class === '2-2' || folder.class === '5' || folder.class === '6' || folder.class === '7' ? 'error.main' : 
                                           folder.class === '0' || folder.class === '3' || folder.class === '4' ? 'warning.main' : 
                                           folder.class === 'missing attachment' || folder.class === 'corrupt attachment' ? 'error.main' :
                                           folder.class === 'with images' ? 'success.main' :
                                           'success.main'
                                  }}
                                >
                                  Status: {getAbnormalLabel(folder.class)}
                                </Typography>
                              )}
                              {(type === 'seatbelt' || type === 'phone') && folder.class && (
                                <Typography 
                                  variant="body2" 
                                  color="text.secondary" 
                                  sx={{ 
                                    fontSize: '0.6rem',
                                    color: folder.class === 'missing attachment' || folder.class === 'corrupt attachment' ? 'error.main' : 
                                           folder.class === 'with images' ? 'success.main' : 'success.main'
                                  }}
                                >
                                  Status: {getAttachmentTypeLabel(folder.class)}
                                </Typography>
                              )}
                            </Box>
                            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.6rem' }}>
                                Avg Confidence: {folder.avgConfidence}%
                              </Typography>
                            </Box>
                          </Box>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  </Grid>
                ))
              ) : (
                <>
                  {/* Driver Image Row */}
                  {videoPath && (
                    <Grid item xs={12}>
                      <Typography variant="h6" sx={{ mb: 2, color: 'primary.main' }}>
                        Alert Video
                      </Typography>
                      <Box sx={{ display: 'flex', justifyContent: 'center' }}>
                        <video
                          src={`${BACKEND_URL}${videoPath}`}
                          controls
                          style={{ maxWidth: '100%', maxHeight: '480px', borderRadius: '8px', backgroundColor: '#000' }}
                        >
                          Your browser does not support the video tag.
                        </video>
                      </Box>
                    </Grid>
                  )}
                  {driverPath && (
                    <Grid item xs={12}>
                      <Typography variant="h6" sx={{ mb: 2, color: 'primary.main' }}>
                        Driver Image
                      </Typography>
                      <Grid container spacing={2}>
                        <Grid item xs={12} sm={6} md={4}>
                          <Card>
                            <CardMedia
                              component="img"
                              height="300"
                              image={`${BACKEND_URL}${driverPath}`}
                              alt="Driver"
                              sx={{ objectFit: 'contain' }}
                            />
                            <CardContent>
                              <Typography variant="body2" color="text.secondary">
                                Driver ID: {selectedDriverId}
                              </Typography>
                              {selectedFleetName && (
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                                  Fleet: {selectedFleetName}
                                </Typography>
                              )}
                            </CardContent>
                          </Card>
                        </Grid>
                      </Grid>
                    </Grid>
                  )}
                  
                  {/* Alert Images Row */}
                  {images.length > 0 && (
                    <Grid item xs={12}>
                      <Typography variant="h6" sx={{ mb: 2, color: 'primary.main' }}>
                        Alert Images
                      </Typography>
                      <Grid container spacing={2}>
                        {images.map((image) => (
                          <Grid item xs={12} sm={6} md={4} key={image.path}>
                            <Card>
                              <CardMedia
                                component="img"
                                height="300"
                                image={`${BACKEND_URL}${image.path}`}
                                alt={`Alert ${image.alertId}`}
                                sx={{ objectFit: 'contain' }}
                              />
                              <CardContent>
                                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Typography variant="body2" color="text.secondary">
                                      {getReadableDate(image.timestamp)}
                                    </Typography>
                                  </Box>
                                  {type === 'fatigue' && status === 'valid' && image.class && (
                                    <Typography 
                                      variant="body2" 
                                      sx={{ 
                                        color: image.class === '0' ? 'error.main' : 
                                               image.class === '1' ? 'warning.main' : 
                                               'success.main',
                                        fontWeight: 'bold'
                                      }}
                                    >
                                      Status: {getClassLabel(image.class)}
                                    </Typography>
                                  )}
                                  {type === 'abnormal' && image.class && (
                                    <Typography 
                                      variant="body2" 
                                      sx={{ 
                                        color: image.class === '2' || image.class === '2-1' || image.class === '2-2' || image.class === '5' || image.class === '6' || image.class === '7' ? 'error.main' : 
                                               image.class === '0' || image.class === '3' || image.class === '4' ? 'warning.main' : 
                                               'success.main',
                                        fontWeight: 'bold'
                                      }}
                                    >
                                      Status: {getAbnormalLabel(image.class)}
                                    </Typography>
                                  )}
                                </Box>
                              </CardContent>
                            </Card>
                          </Grid>
                        ))}
                      </Grid>
                    </Grid>
                  )}
                </>
              )}
            </Grid>
          </>
        )}

        {!selectedFolder && totalPages > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
            <Pagination
              count={totalPages}
              page={page}
              onChange={(_, value) => setPage(value)}
              color="primary"
              size="large"
              showFirstButton
              showLastButton
            />
          </Box>
        )}
      </Box>
      
      <Snackbar
        open={copySuccess}
        autoHideDuration={2000}
        onClose={() => setCopySuccess(false)}
        message="ID copied to clipboard!"
      />
      <Snackbar
        open={classUpdateSuccess}
        autoHideDuration={3000}
        onClose={() => setClassUpdateSuccess(false)}
        message={classUpdateMessage}
      />
      <ClassSelectionDialog
        open={classSelectionDialogOpen}
        onClose={() => setClassSelectionDialogOpen(false)}
        onConfirm={handleClassSelectionConfirm}
        type={type || ''}
        newStatus={status === 'valid' ? 'invalid' : 'valid'}
      />
    </>
  );
};

const ClassSelectionDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  onConfirm: (selectedClass: string) => void;
  type: string;
  newStatus: string;
}> = ({ open, onClose, onConfirm, type, newStatus }) => {
  const [tempSelectedClass, setTempSelectedClass] = useState<string>('');

  const handleConfirm = () => {
    if (tempSelectedClass) {
      onConfirm(tempSelectedClass);
      setTempSelectedClass('');
      onClose();
    }
  };

  const handleClose = () => {
    setTempSelectedClass('');
    onClose();
  };

  // Get class options based on type and new status
  const getClassOptions = () => {
    if (type === 'fatigue' && newStatus === 'valid') {
      return [
        { value: '0', label: 'Drowsy' },
        { value: '1', label: 'Yawning' },
        { value: '5-0', label: 'Drowsy-GPS Fluctuation' },
        { value: '5-1', label: 'Yawning-GPS Fluctuation' },
        { value: '6-0', label: 'Drowsy-Very low speed' },
        { value: '6-1', label: 'Yawning-Very low speed' },
      ];
    } else if (type === 'fatigue' && newStatus === 'invalid') {
      return [
        { value: '2', label: 'Not Fatigued' },
        { value: '3', label: 'Looking down' },
        { value: '4', label: 'Using phone' }
      ];
    } else if (type === 'distraction' && newStatus === 'valid') {
      return [
        { value: '1', label: 'Distracted Left' },
        { value: '2', label: 'Distracted Right' },
        { value: '3-1', label: 'Distracted Left-GPS Fluctuation' },
        { value: '3-2', label: 'Distracted Right-GPS Fluctuation' },
        { value: '5-1', label: 'Distracted Left-Very Low Speed' },
        { value: '5-2', label: 'Distracted Right-Very Low Speed' },
      ];
    } else if (type === 'distraction' && newStatus === 'invalid') {
      return [
        { value: '0', label: 'Not Distracted' },
        { value: '4', label: 'Distracted Low Speed' },
        { value: 'missing attachment', label: 'Missing Attachment' }
      ];
    } else if (type === 'abnormal' && newStatus === 'valid') {
      return [
        { value: '4', label: 'Camera Misalignment/Driver not Present' },
        { value: '8', label: 'Hanging Object' },
        { value: '5', label: 'Face out of Frame' },
        { value: '2', label: 'Looking Back' },
        { value: '2-1', label: 'Looking Back-GPS Fluctuation' },
        { value: '6', label: 'Hand on Face' },
        { value: '3', label: 'Looking Back-Low Speed' },
        { value: '7', label: 'Eat & Drink' }
      ];
    } else if (type === 'abnormal' && newStatus === 'invalid') {
      return [
        { value: '0', label: 'Not Abnormal Behavior' },
        { value: '2-2', label: 'Looking Back-Very Low Speed' }
      ];
    }
    return [];
  };

  const classOptions = getClassOptions();

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle>Select Class for {newStatus === 'valid' ? 'Safety Hazard' : 'False Positive'} Alert</DialogTitle>
      <DialogContent>
        <DialogContentText sx={{ mb: 2 }}>
          Please select the appropriate class for this alert when moving it to the {newStatus} folder.
        </DialogContentText>
        <FormControl fullWidth>
          <InputLabel>Class</InputLabel>
          <Select
            value={tempSelectedClass}
            onChange={(e) => setTempSelectedClass(e.target.value)}
            label="Class"
          >
            {classOptions.map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleClose}>Cancel</Button>
        <Button 
          onClick={handleConfirm} 
          variant="contained" 
          disabled={!tempSelectedClass}
        >
          Move Alert
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default AlertDetails;