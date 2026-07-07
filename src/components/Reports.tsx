import React, { useState } from 'react';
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
  SelectChangeEvent,
  CircularProgress,
  Alert,
  Grid,
} from '@mui/material';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import Header from './Header';
import { DateRange, getStoredDateRange, setStoredDateRange } from '../utils/dateUtils';
import { BACKEND_URL } from '../config';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';

const Reports: React.FC = () => {
  const storedDateRange = getStoredDateRange();
  const [dateRange, setDateRange] = useState<DateRange>(storedDateRange);
  const [startDate, setStartDate] = useState<Date | null>(
    storedDateRange.startDate ? new Date(storedDateRange.startDate) : null
  );
  const [endDate, setEndDate] = useState<Date | null>(
    storedDateRange.endDate ? new Date(storedDateRange.endDate) : null
  );
  const [category, setCategory] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const formatDateForAPI = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const handleCategoryChange = (event: SelectChangeEvent) => {
    setCategory(event.target.value);
  };

  const handleSubmit = async () => {
    if (!category) {
      setError('Please select a category');
      return;
    }

    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);

      const response = await fetch(
        `${BACKEND_URL}/api/report?type=${category}&startDate=${startDateStr}&endDate=${endDateStr}`
      );

      if (!response.ok) {
        throw new Error('Failed to fetch report data');
      }

      const data = await response.json();

      // Prepare Excel data with proper table format
      const maxLength = Math.max(
        data['SH_model-SH_team'].length,
        data['SH_model-NOSH_team'].length,
        data['FP_model-NOSH_team'].length,
        data['FP_model-SH_team'].length,
        data['SH_model-null_team'].length,
        data['FP_model-null_team'].length,
        data['Missed_ids'].length
      );

      // Create headers row
      const excelData = [
        ['SH_model-SH_team', 'SH_model-NOSH_team', 'FP_model-NOSH_team', 'FP_model-SH_team', 'SH_model-null_team', 'FP_model-null_team', 'Missed_ids']
      ];

      // Add data rows
      for (let i = 0; i < maxLength; i++) {
        const row = [
          data['SH_model-SH_team'][i] || '',
          data['SH_model-NOSH_team'][i] || '',
          data['FP_model-NOSH_team'][i] || '',
          data['FP_model-SH_team'][i] || '',
          data['SH_model-null_team'][i] || '',
          data['FP_model-null_team'][i] || '',
          data['Missed_ids'][i] || ''
        ];
        excelData.push(row);
      }

      // Add summary section
      excelData.push(['', '', '', '', '', '', '']); // Empty row
      excelData.push(['Accuracy', `${data.accuracy}%`, '', '', '']);
      excelData.push(['Total Correct Predictions', data['SH_model-SH_team'].length + data['FP_model-NOSH_team'].length, '', '', '']);
      excelData.push(['Total Predictions', data['SH_model-SH_team'].length
         + data['SH_model-NOSH_team'].length + data['FP_model-NOSH_team'].length  + 
         +  data['FP_model-SH_team'].length, '', '', '']);
         excelData.push(['Total Ids', data['SH_model-SH_team'].length
          + data['SH_model-NOSH_team'].length + data['FP_model-NOSH_team'].length  + 
          +  data['FP_model-SH_team'].length + data['SH_model-null_team'].length + data['FP_model-null_team'].length, '', '', '']);
      
     
         excelData.push(['Missed IDs Count', data['Missed_ids'].length, '', '', '']);

      // Create workbook and worksheet
      const ws = XLSX.utils.aoa_to_sheet(excelData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Report');

      // Generate filename
      const filename = `${category}_report_${startDateStr}_${endDateStr}.xlsx`;
      
      // Save file
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      saveAs(new Blob([wbout], { type: 'application/octet-stream' }), filename);

      // Update stored date range
      const newDateRange: DateRange = {
        startDate: startDateStr,
        endDate: endDateStr
      };
      setDateRange(newDateRange);
      setStoredDateRange(newDateRange);

    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Header />
      <Box sx={{ p: 3 }}>
        <Container maxWidth="md">
          <Paper sx={{ p: 3 }}>
            <Typography variant="h5" gutterBottom>
              Reports
            </Typography>
            
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, mt: 3 }}>
              <FormControl fullWidth>
                <InputLabel id="category-label">Category</InputLabel>
                <Select
                  labelId="category-label"
                  value={category}
                  label="Category"
                  onChange={handleCategoryChange}
                >
                  <MenuItem value="seatbelt">Seatbelt</MenuItem>
                  <MenuItem value="phone">Phone</MenuItem>
                  <MenuItem value="smoking">Smoking</MenuItem>
                  <MenuItem value="fatigue">Fatigue</MenuItem>
                  <MenuItem value="distraction">Distraction</MenuItem>
                  <MenuItem value="abnormal">Abnormal</MenuItem>
                </Select>
              </FormControl>

              <Grid container spacing={2}>
                <Grid item xs={12} sm={6}>
                  <DatePicker
                    label="Start Date"
                    value={startDate}
                    format="dd/MM/yyyy"
                    onChange={(newValue) => setStartDate(newValue)}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                      },
                    }}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <DatePicker
                    label="End Date"
                    value={endDate}
                    format="dd/MM/yyyy"
                    onChange={(newValue) => setEndDate(newValue)}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                      },
                    }}
                  />
                </Grid>
              </Grid>

              <Button
                variant="contained"
                onClick={handleSubmit}
                disabled={loading || !category}
                sx={{ mt: 2 }}
              >
                {loading ? <CircularProgress size={24} /> : 'Generate Report'}
              </Button>

              {error && (
                <Alert severity="error" sx={{ mt: 2 }}>
                  {error}
                </Alert>
              )}
            </Box>
          </Paper>
        </Container>
      </Box>
    </LocalizationProvider>
  );
};

export default Reports; 