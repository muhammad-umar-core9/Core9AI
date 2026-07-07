import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Paper,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TextField,
  Grid,
  Card,
  CardContent,
  Alert,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  Snackbar,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import Header from './Header';
import { BACKEND_URL } from '../config';
import { getStoredDateRange, setStoredDateRange } from '../utils/dateUtils';

interface ExcelData {
  VaId: string;
  Class: string;
  Date: string;
  Type: string;
  Status: string;
  Timestamp: string;
}

const ExcelViewer: React.FC = () => {
  // Initialize with date from localStorage
  const [selectedDate, setSelectedDate] = useState<Date | null>(() => {
    const storedDateRange = getStoredDateRange();
    return storedDateRange.startDate ? new Date(storedDateRange.startDate) : null;
  });
  const [selectedType, setSelectedType] = useState<string>('');
  const [validData, setValidData] = useState<ExcelData[]>([]);
  const [invalidData, setInvalidData] = useState<ExcelData[]>([]);
  const [updateValidData, setUpdateValidData] = useState<ExcelData[]>([]);
  const [updateInvalidData, setUpdateInvalidData] = useState<ExcelData[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const alertTypes = [
    { value: 'fatigue', label: 'Fatigue' },
    { value: 'distraction', label: 'Distraction' },
    { value: 'smoking', label: 'Smoking' },
    { value: 'seatbelt', label: 'Seatbelt' },
    { value: 'abnormal', label: 'Abnormal' },
    { value: 'phone', label: 'Phone' },
  ];

  // Update localStorage when date changes
  const handleDateChange = (newValue: Date | null) => {
    setSelectedDate(newValue);
    
    if (newValue) {
      const dateStr = newValue.toISOString().split('T')[0];
      const storedDateRange = getStoredDateRange();
      const updatedDateRange = {
        ...storedDateRange,
        startDate: dateStr
      };
      setStoredDateRange(updatedDateRange);
    }
  };

  const formatDateForAPI = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const handleSubmit = async () => {
    if (!selectedDate || !selectedType) {
      setError('Please select date and type');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const dateStr = formatDateForAPI(selectedDate);
      
      // Fetch both valid and invalid data in a single API call
      const response = await fetch(`${BACKEND_URL}/api/excel-data?date=${dateStr}&type=${selectedType}`);

      if (!response.ok) {
        throw new Error('Failed to fetch Excel data');
      }

      const data = await response.json();
      
      setValidData(data.valid || []);
      setInvalidData(data.invalid || []);
      setUpdateValidData(data.update_valid || []);
      setUpdateInvalidData(data.update_invalid || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  const handlePostData = async (status: string, isUpdate: boolean = false) => {
    if (!selectedDate || !selectedType) {
      setError('Please select date and type');
      return;
    }

    try {
      const year = selectedDate.getFullYear();
      const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
      const day = String(selectedDate.getDate()).padStart(2, '0');
      const dateStr = `${year}-${month}-${day}`;

      setLoading(true);
      setError(null);

      const response = await fetch(`${BACKEND_URL}/api/post-alert-data`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          date: dateStr,
          type: selectedType,
          status: status,
          isUpdate: isUpdate
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to post data');
      }

      const result = await response.json();
      
      // Show success message in snackbar
      setSuccessMessage(`Successfully posted ${result.payload.vaId.length} alerts to third party API`);
      
      console.log('Post result:', result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post data');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async (status: string, isUpdate: boolean = false) => {
    if (!selectedDate || !selectedType) {
      setError('Please select date and type');
      return;
    }

    try {
      const dateStr = formatDateForAPI(selectedDate);
      const updateParam = isUpdate ? '&isUpdate=true' : '';
      const response = await fetch(
        `${BACKEND_URL}/api/excel-download?date=${dateStr}&type=${selectedType}&status=${status}${updateParam}`
      );

      if (!response.ok) {
        throw new Error('Failed to download Excel file');
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const fileName = isUpdate ? `update_${status}` : status;
      a.download = `${selectedType}_${fileName}_${dateStr}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download file');
    }
  };

  // Add custom date formatting function
  const formatTimestamp = (timestamp: string): string => {
    const date = new Date(timestamp);
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Header />
      <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Excel Data Viewer
        </Typography>

        <Paper sx={{ p: 3, mb: 3 }}>
          <Grid container spacing={3} alignItems="center">
            <Grid item xs={12} sm={5}>
              <DatePicker
                label="Select Date"
                value={selectedDate}
                format="dd/MM/yyyy"
                onChange={handleDateChange}
                slotProps={{
                  textField: {
                    fullWidth: true,
                  },
                }}
              />
            </Grid>
            <Grid item xs={12} sm={4}>
              <FormControl fullWidth>
                <InputLabel>Alert Type</InputLabel>
                <Select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  label="Alert Type"
                >
                  {alertTypes.map((type) => (
                    <MenuItem key={type.value} value={type.value}>
                      {type.label}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} sm={3}>
              <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={loading}
                fullWidth
              >
                {loading ? <CircularProgress size={20} /> : 'Load Data'}
              </Button>
            </Grid>
          </Grid>
        </Paper>

        {error && (
          <Alert severity="error" sx={{ mb: 3 }}>
            {error}
          </Alert>
        )}

        {/* Data Display Section - Grid Layout for 4 Files */}
        {(validData.length > 0 || invalidData.length > 0 || updateValidData.length > 0 || updateInvalidData.length > 0) && (
          <Grid container spacing={3}>
            {/* Valid Data Card */}
            {validData.length > 0 && (
              <Grid item xs={12} lg={6}>
                <Paper sx={{ p: 3, height: '100%' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">
                      False Positive to Safety Hazard ({validData.length} entries)
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
                      <Button 
                        variant="outlined" 
                        size="small"
                        onClick={() => handleDownload('valid', false)}
                      >
                        Export
                      </Button>
                      <Button 
                        variant="contained" 
                        size="small"
                        onClick={() => handlePostData('valid')} 
                        disabled={loading}
                      >
                        {loading ? <CircularProgress size={16} /> : 'Post Data'}
                      </Button>
                    </Box>
                  </Box>

                  <TableContainer sx={{ maxHeight: 400 }}>
                    <Table stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell>VaId</TableCell>
                          <TableCell>Class</TableCell>
                          <TableCell>Date</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell>Timestamp</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {validData.map((row, index) => (
                          <TableRow key={index}>
                            <TableCell>{row.VaId}</TableCell>
                            <TableCell>
                              <Chip 
                                label={row.Class} 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{ formatTimestamp(row.Date)}</TableCell>
                            <TableCell>
                              <Chip 
                                label="Safety Hazard" 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{row.Timestamp}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            )}

            {/* Invalid Data Card */}
            {invalidData.length > 0 && (
              <Grid item xs={12} lg={6}>
                <Paper sx={{ p: 3, height: '100%' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">
                      Safety Hazard to False Positive ({invalidData.length} entries)
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
                      <Button 
                        variant="outlined" 
                        size="small"
                        onClick={() => handleDownload('invalid', false)}
                      >
                        Export
                      </Button>
                      <Button 
                        variant="contained" 
                        size="small"
                        onClick={() => handlePostData('invalid')} 
                        disabled={loading}
                      >
                        {loading ? <CircularProgress size={16} /> : 'Post Data'}
                      </Button>
                    </Box>
                  </Box>

                  <TableContainer sx={{ maxHeight: 400 }}>
                    <Table stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell>VaId</TableCell>
                          <TableCell>Class</TableCell>
                          <TableCell>Date</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell>Timestamp</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {invalidData.map((row, index) => (
                          <TableRow key={index}>
                            <TableCell>{row.VaId}</TableCell>
                            <TableCell>
                              <Chip 
                                label={row.Class} 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{formatTimestamp(row.Date)}</TableCell>
                            <TableCell>
                              <Chip 
                                label="False Positive" 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{row.Timestamp}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            )}

            {/* Update Valid Data Card */}
            {updateValidData.length > 0 && (
              <Grid item xs={12} lg={6}>
                <Paper sx={{ p: 3, height: '100%' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">
                      Update Class: Safety Hazard ({updateValidData.length} entries)
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
                      <Button 
                        variant="outlined" 
                        size="small"
                        onClick={() => handleDownload('valid', true)}
                      >
                        Export
                      </Button>
                      <Button 
                        variant="contained" 
                        size="small"
                        onClick={() => handlePostData('valid', true)} 
                        disabled={loading}
                      >
                        {loading ? <CircularProgress size={16} /> : 'Post Data'}
                      </Button>
                    </Box>
                  </Box>

                  <TableContainer sx={{ maxHeight: 400 }}>
                    <Table stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell>VaId</TableCell>
                          <TableCell>Class</TableCell>
                          <TableCell>Date</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell>Timestamp</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {updateValidData.map((row, index) => (
                          <TableRow key={index}>
                            <TableCell>{row.VaId}</TableCell>
                            <TableCell>
                              <Chip 
                                label={row.Class} 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{ formatTimestamp(row.Date)}</TableCell>
                            <TableCell>
                              <Chip 
                                label="Safety Hazard" 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{row.Timestamp}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            )}

            {/* Update Invalid Data Card */}
            {updateInvalidData.length > 0 && (
              <Grid item xs={12} lg={6}>
                <Paper sx={{ p: 3, height: '100%' }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                    <Typography variant="h6">
                      Update Class: False Positive ({updateInvalidData.length} entries)
                    </Typography>
                    <Box sx={{ display: 'flex', gap: 1, flexDirection: { xs: 'column', sm: 'row' } }}>
                      <Button 
                        variant="outlined" 
                        size="small"
                        onClick={() => handleDownload('invalid', true)}
                      >
                        Export
                      </Button>
                      <Button 
                        variant="contained" 
                        size="small"
                        onClick={() => handlePostData('invalid', true)} 
                        disabled={loading}
                      >
                        {loading ? <CircularProgress size={16} /> : 'Post Data'}
                      </Button>
                    </Box>
                  </Box>

                  <TableContainer sx={{ maxHeight: 400 }}>
                    <Table stickyHeader>
                      <TableHead>
                        <TableRow>
                          <TableCell>VaId</TableCell>
                          <TableCell>Class</TableCell>
                          <TableCell>Date</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell>Timestamp</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {updateInvalidData.map((row, index) => (
                          <TableRow key={index}>
                            <TableCell>{row.VaId}</TableCell>
                            <TableCell>
                              <Chip 
                                label={row.Class} 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{formatTimestamp(row.Date)}</TableCell>
                            <TableCell>
                              <Chip 
                                label="False Positive" 
                                size="small"
                              />
                            </TableCell>
                            <TableCell>{row.Timestamp}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Grid>
            )}
          </Grid>
        )}

        {/* Show message if no data found */}
        {!loading && selectedDate && selectedType && validData.length === 0 && invalidData.length === 0 && updateValidData.length === 0 && updateInvalidData.length === 0 && (
          <Paper sx={{ p: 3, textAlign: 'center' }}>
            <Typography variant="h6" color="text.secondary">
              No data found for the selected date and type
            </Typography>
          </Paper>
        )}
      </Container>

      {/* Success Snackbar */}
      <Snackbar
        open={!!successMessage}
        autoHideDuration={4000}
        onClose={() => setSuccessMessage(null)}
        message={successMessage}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      />
    </LocalizationProvider>
  );
};

export default ExcelViewer; 