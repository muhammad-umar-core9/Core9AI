import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Container,
  CardActionArea,
  TextField,
  Grid as MuiGrid,
  Paper,
  CircularProgress,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from '@mui/material';
import {
  Security,
  Bedtime,
  Phone,
  SmokingRooms,
  DriveEta,
  Visibility,
  Warning,
  AirlineSeatReclineNormal,
  TrendingUp,
  TrendingDown,
  Person,
  Settings as SettingsIcon,
} from '@mui/icons-material';
import Grid from './CustomGrid';
import { DateTimePicker } from '@mui/x-date-pickers/DateTimePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import Header from './Header';
import SeatbeltIcon from '../assets/icons/SeatbeltIcon';
import SeatbeltImageIcon from '../assets/icons/SeatbeltImageIcon';
import AlertTimeSeries from './AlertTimeSeries';
import { format } from 'date-fns';
import { BACKEND_URL } from '../config';
import { DateRange, getStoredDateRange, setStoredDateRange } from '../utils/dateUtils';

interface AlertSummary {
  total_alerts: number;
  valid_alerts: number;
  invalid_alerts: number;
  prev_total_alerts: number;
  prev_valid_alerts: number;
  prev_invalid_alerts: number;
  total_alerts_fetched: number;
  total_alerts_downloaded: number;
}

const alertTypes = [
  { type: 'seatbelt', icon: <SeatbeltIcon sx={{ fontSize: 40 }} />, title: 'Seatbelt' },
  { type: 'abnormal', icon: <Warning sx={{ fontSize: 40 }} />, title: 'Abnormal Behaviour' },
  { type: 'phone', icon: <Phone sx={{ fontSize: 40 }} />, title: 'Phone Usage' },
  { type: 'smoking', icon: <SmokingRooms sx={{ fontSize: 40 }} />, title: 'Smoking' },
  { type: 'distraction', icon: <DriveEta sx={{ fontSize: 40 }} />, title: 'Distracted Driving' },
  { type: 'fatigue', icon: <Visibility sx={{ fontSize: 40 }} />, title: 'Fatigue' },
];

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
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
  const [loading, setLoading] = useState<boolean>(false);
  const [alertSummaries, setAlertSummaries] = useState<Record<string, AlertSummary>>({});
  const [selectedGraphType, setSelectedGraphType] = useState<string>('seatbelt');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dataLoaded, setDataLoaded] = useState<boolean>(false);

  const formatDateToLocalInput = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  };

  const fetchAlertSummaries = async () => {
    setLoading(true);
    setDataLoaded(false);
    try {
      const summaries: Record<string, AlertSummary> = {};
      
      // Extract date and time from datetime-local format
      const startParts = dateRange.startTime ? `${dateRange.startDate}T${dateRange.startTime}`.split('T') : [dateRange.startDate, '00:00'];
      const endParts = dateRange.endTime ? `${dateRange.endDate}T${dateRange.endTime}`.split('T') : [dateRange.endDate, '23:59'];
      
      const startDate = startParts[0];
      const endDate = endParts[0];
      const startTime = `${startParts[1] || '00:00'}:00`;
      const endTime = `${endParts[1] || '23:59'}:59`;
      
      const promises = alertTypes.map(async (alert) => {
        const response = await fetch(
          `${BACKEND_URL}/api/alert-summary?type=${alert.type}&startDate=${startDate}&endDate=${endDate}&startTime=${startTime}&endTime=${endTime}`
        );
        if (response.ok) {
          summaries[alert.type] = await response.json();
        }
      });

      // Wait for all API calls to complete
      await Promise.all(promises);
      setAlertSummaries(summaries);
      setDataLoaded(true);
    } catch (error) {
      console.error('Error fetching alert summaries:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAlertSummaries();
  }, [dateRange]);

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

  const handleSubmit = async () => {
    setIsSubmitting(true);
    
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
    await fetchAlertSummaries();
    setIsSubmitting(false);
  };

  const calculatePercentageChange = (current: number, previous: number) => {
    if (previous === 0) return 0;
    return ((current - previous) / previous) * 100;
  };

  const handleCardClick = (type: string) => {
    if (type === 'drivers') {
      navigate('/drivers');
    } else {
      navigate(`/alerts/${type}`);
    }
  };

  return (
    <>
      <Header />
      <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
        <Paper elevation={3} sx={{ p: 3, mb: 4 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Typography variant="h6">
              Summary
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
              <LocalizationProvider dateAdapter={AdapterDateFns}>
                <DateTimePicker
                  label="Start Date & Time"
                  ampm={false}
                  value={tempStartDateTime ? new Date(tempStartDateTime) : null}
                  onChange={handleStartDateTimeChange}
                  timeSteps={{ hours: 1, minutes: 1, seconds: 1 }}
                  format="dd/MM/yyyy HH:mm"
                  disabled={loading || isSubmitting}
                  slotProps={{
                    textField: {
                      size: 'small',
                      sx: { width: '240px' },
                      InputLabelProps: { shrink: true },
                    },
                  }}
                />
                <DateTimePicker
                  label="End Date & Time"
                  ampm={false}
                  value={tempEndDateTime ? new Date(tempEndDateTime) : null}
                  onChange={handleEndDateTimeChange}
                  timeSteps={{ hours: 1, minutes: 1, seconds: 1 }}
                  format="dd/MM/yyyy HH:mm"
                  disabled={loading || isSubmitting}
                  slotProps={{
                    textField: {
                      size: 'small',
                      sx: { width: '240px' },
                      InputLabelProps: { shrink: true },
                    },
                  }}
                />
              </LocalizationProvider>
              <Button
                variant="contained"
                onClick={handleSubmit}
                size="small"
                disabled={loading || isSubmitting}
              >
                {isSubmitting ? <CircularProgress size={20} /> : 'Apply Filter'}
              </Button>
            </Box>
          </Box>
        </Paper>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <CircularProgress />
          </Box>
        ) : !dataLoaded ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <Typography>Loading data...</Typography>
          </Box>
        ) : (
          <>
            <MuiGrid container spacing={2}>
              {alertTypes.map((alert) => {
                const summary = alertSummaries[alert.type] || {
                  total_alerts: 0,
                  valid_alerts: 0,
                  invalid_alerts: 0,
                  prev_total_alerts: 0,
                  prev_valid_alerts: 0,
                  prev_invalid_alerts: 0,
                  total_alerts_fetched: 0,
                  total_alerts_downloaded: 0,
                };

                const percentageChange = calculatePercentageChange(
                  summary.total_alerts,
                  summary.prev_total_alerts
                );

                return (
                  <MuiGrid item xs={12} sm={6} md={4} key={alert.type}>
                    <Card
                      sx={{
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        transition: 'transform 0.2s',
                        '&:hover': {
                          transform: 'scale(1.02)',
                          boxShadow: 3,
                        },
                      }}
                    >
                      <CardActionArea onClick={() => handleCardClick(alert.type)}>
                        <CardContent sx={{ p: 2 }}>
                          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              {React.cloneElement(alert.icon, { sx: { fontSize: 24 } })}
                              <Typography variant="subtitle1" component="div">
                                {alert.title}
                              </Typography>
                            </Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Typography variant="body2" color="text.secondary">
                                Prev: {summary.prev_total_alerts}
                              </Typography>
                              {percentageChange > 0 ? (
                                <TrendingUp sx={{ color: 'success.main', fontSize: '1rem' }} />
                              ) : (
                                <TrendingDown sx={{ color: 'error.main', fontSize: '1rem' }} />
                              )}
                              <Typography
                                variant="body2"
                                sx={{
                                  color: percentageChange > 0 ? 'success.main' : 'error.main',
                                  fontWeight: 'bold',
                                }}
                              >
                                {Math.abs(percentageChange).toFixed(1)}%
                              </Typography>
                            </Box>
                          </Box>

                          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                            <Typography variant="h5" component="div" sx={{ fontWeight: 'bold' }}>
                              {summary.total_alerts}
                            </Typography>
                          </Box>

                          <Box sx={{ 
                            display: 'flex', 
                            justifyContent: 'space-between', 
                            mt: 2,
                            alignItems: 'flex-end'
                          }}>
                            <Box>
                              <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                                Fetched: {summary.total_alerts_fetched || 0}
                              </Typography>
                              <Typography variant="body2" color="text.secondary">
                                Downloaded: {summary.total_alerts_downloaded || 0}
                              </Typography>
                            </Box>
                            <Box sx={{ textAlign: 'right' }}>
                              <Typography variant="body2" color="success.main" sx={{ mb: 0.5 }}>
                                Safety Hazard: {summary.valid_alerts}
                              </Typography>
                              <Typography variant="body2" color="error.main">
                                False Positive: {summary.invalid_alerts}
                              </Typography>
                            </Box>
                          </Box>
                        </CardContent>
                      </CardActionArea>
                    </Card>
                  </MuiGrid>
                );
              })}
            </MuiGrid>

           

            <Paper elevation={3} sx={{ p: 3, mt: 4 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6">Alert Trends</Typography>
                <FormControl sx={{ minWidth: 200 }}>
                  <InputLabel>Select Alert Type</InputLabel>
                  <Select
                    value={selectedGraphType}
                    label="Select Alert Type"
                    onChange={(e) => setSelectedGraphType(e.target.value)}
                    disabled={loading || isSubmitting}
                  >
                    {alertTypes.map((alert) => (
                      <MenuItem key={alert.type} value={alert.type}>
                        {alert.title}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Box>
              <AlertTimeSeries
                type={selectedGraphType}
                startDate={dateRange.startDate}
                endDate={dateRange.endDate}
                startTime={dateRange.startTime ? `${dateRange.startTime}:00` : '00:00:00'}
                endTime={dateRange.endTime ? `${dateRange.endTime}:59` : '23:59:59'}
              />
            </Paper>
          </>
        )}
      </Container>
    </>
  );
};

export default Dashboard; 