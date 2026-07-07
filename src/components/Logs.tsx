import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  TextField,
  Button,
  CircularProgress,
  Alert,
  Grid,
  Card,
  CardContent,
  CardActionArea,
  Modal,
  IconButton,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
} from '@mui/material';
import { DateRange, getStoredDateRange, setStoredDateRange } from '../utils/dateUtils';
import CloseIcon from '@mui/icons-material/Close';
import Header from './Header';
import { format } from 'date-fns';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { BACKEND_URL } from '../config';
import SeatbeltIcon from '@mui/icons-material/AirlineSeatReclineNormal';
import Warning from '@mui/icons-material/Warning';
import Phone from '@mui/icons-material/Phone';
import SmokingRooms from '@mui/icons-material/SmokingRooms';
import DriveEta from '@mui/icons-material/DriveEta';
import Visibility from '@mui/icons-material/Visibility';

interface LogFile {
  filename: string;
  path: string;
  lastThreeLines?: string;
}

interface LogEntry {
  date: string;
  logs: LogFile[];
}

const alertTypes = [
  { type: 'seatbelt', icon: <SeatbeltIcon sx={{ fontSize: 40 }} />, title: 'Seatbelt' },
  { type: 'abnormal', icon: <Warning sx={{ fontSize: 40 }} />, title: 'Abnormal Behaviour' },
  { type: 'phone', icon: <Phone sx={{ fontSize: 40 }} />, title: 'Phone Usage' },
  { type: 'smoking', icon: <SmokingRooms sx={{ fontSize: 40 }} />, title: 'Smoking' },
  { type: 'distraction', icon: <DriveEta sx={{ fontSize: 40 }} />, title: 'Distracted Driving' },
  { type: 'fatigue', icon: <Visibility sx={{ fontSize: 40 }} />, title: 'Fatigue' },
];

const Logs: React.FC = () => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const storedDateRange = getStoredDateRange();
  const [dateRange, setDateRange] = useState<DateRange>(storedDateRange);
  const [startDate, setStartDate] = useState<Date | null>(
    storedDateRange.startDate ? new Date(storedDateRange.startDate) : null
  );
  const [endDate, setEndDate] = useState<Date | null>(
    storedDateRange.endDate ? new Date(storedDateRange.endDate) : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedLog, setSelectedLog] = useState<{ date: string; content: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('seatbelt');

  useEffect(() => {
    fetchLogs();
  }, [dateRange, page, selectedCategory]);

  const fetchLogs = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(
        `${BACKEND_URL}/api/logs/date-range?startDate=${dateRange.startDate}&endDate=${dateRange.endDate}&page=${page}&category=${selectedCategory}`
      );
      if (!response.ok) {
        throw new Error('Failed to fetch logs');
      }
      const data = await response.json();
      setLogs(data.logs);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Error fetching logs:', error);
      setError(error instanceof Error ? error.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const formatDateForAPI = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const handleDateSubmit = () => {
    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }
    const newDateRange: DateRange = {
      startDate: formatDateForAPI(startDate),
      endDate: formatDateForAPI(endDate)
    };
    setDateRange(newDateRange);
    setStoredDateRange(newDateRange);
    setPage(1);
  };

  const handleLogClick = async (log: LogFile, date: string) => {
    try {
      const response = await fetch(
        `${BACKEND_URL}/api/logs/content?date=${date}&category=${selectedCategory}&filename=${log.filename}`
      );
      if (!response.ok) {
        throw new Error('Failed to fetch log content');
      }
      const data = await response.json();
      setSelectedLog({ date, content: data.content });
      setModalOpen(true);
    } catch (error) {
      console.error('Error fetching log content:', error);
      setError(error instanceof Error ? error.message : 'An error occurred');
    }
  };

  const handleCloseModal = () => {
    setModalOpen(false);
    setSelectedLog(null);
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Header />
      <Box sx={{ p: 3 }}>
        <Paper sx={{ p: 2, mb: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 2, alignItems: 'center' }}>
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel>Category</InputLabel>
              <Select
                value={selectedCategory}
                label="Category"
                onChange={(e) => setSelectedCategory(e.target.value)}
              >
                {alertTypes.map((alert) => (
                  <MenuItem key={alert.type} value={alert.type}>
                    {alert.title}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <DatePicker
              label="Start Date"
              value={startDate}
              format="dd/MM/yyyy"
              onChange={(newValue) => setStartDate(newValue)}
              slotProps={{
                textField: {
                  size: 'small',
                  sx: { width: '180px' }
                },
              }}
            />
            <DatePicker
              label="End Date"
              value={endDate}
              format="dd/MM/yyyy"
              onChange={(newValue) => setEndDate(newValue)}
              slotProps={{
                textField: {
                  size: 'small',
                  sx: { width: '180px' }
                },
              }}
            />
            <Button
              variant="contained"
              onClick={handleDateSubmit}
              disabled={isSubmitting}
              size="small"
            >
              {isSubmitting ? <CircularProgress size={20} /> : 'Filter Logs'}
            </Button>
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
          <Grid container spacing={3}>
            {logs.map((logEntry) => (
              <Grid item xs={12} sm={6} md={4} key={logEntry.date}>
                <Card>
                  <CardContent>
                    <Typography variant="h6" component="div" gutterBottom>
                      {logEntry.date}
                    </Typography>
                    {logEntry.logs.map((log) => (
                      <CardActionArea 
                        key={log.filename}
                        onClick={() => handleLogClick(log, logEntry.date)}
                        sx={{ mb: 2 }}
                      >
                        <Box sx={{ p: 1 }}>
                          <Typography variant="subtitle2" color="textSecondary" gutterBottom>
                            {log.filename}
                          </Typography>
                          <Typography 
                            variant="body2" 
                            color="textSecondary" 
                            sx={{ 
                              whiteSpace: 'pre-wrap',
                              fontFamily: 'monospace',
                              fontSize: '0.875rem',
                              backgroundColor: '#f5f5f5',
                              padding: '12px',
                              borderRadius: '4px',
                              maxHeight: '120px',
                              overflow: 'hidden',
                              marginBottom: '8px'
                            }}
                          >
                            {log.lastThreeLines ? log.lastThreeLines.split('\n').map((line, index) => (
                              <div key={index} style={{ marginBottom: index < 2 ? '4px' : 0 }}>{line}</div>
                            )) : 'No log content available'}
                          </Typography>
                        </Box>
                      </CardActionArea>
                    ))}
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      <Modal
        open={modalOpen}
        onClose={handleCloseModal}
        aria-labelledby="log-modal-title"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Box sx={{
          position: 'relative',
          width: '80%',
          maxHeight: '80vh',
          bgcolor: 'background.paper',
          boxShadow: 24,
          p: 4,
          borderRadius: 1,
          overflow: 'auto'
        }}>
          <IconButton
            onClick={handleCloseModal}
            sx={{
              position: 'absolute',
              right: 8,
              top: 8,
            }}
          >
            <CloseIcon />
          </IconButton>
          <Typography id="log-modal-title" variant="h6" component="h2" sx={{ mb: 2 }}>
            Logs for {selectedLog?.date}
          </Typography>
          <Typography
            component="pre"
            sx={{
              whiteSpace: 'pre-wrap',
              wordWrap: 'break-word',
              fontFamily: 'monospace',
              fontSize: '0.875rem',
              bgcolor: '#f5f5f5',
              p: 2,
              borderRadius: 1,
            }}
          >
            {selectedLog?.content}
          </Typography>
        </Box>
      </Modal>
    </LocalizationProvider>
  );
};

export default Logs; 