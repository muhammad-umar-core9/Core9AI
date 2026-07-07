import React, { useState, useEffect, useMemo } from 'react';
import {
  Box,
  Container,
  Typography,
  Paper,
  Button,
  TextField,
  Grid,
  Alert,
  CircularProgress,
  FormControlLabel,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Collapse,
  IconButton,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import BarChartIcon from '@mui/icons-material/BarChart';
import TableChartIcon from '@mui/icons-material/TableChart';
import ShowChartIcon from '@mui/icons-material/ShowChart';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import {
  ComposedChart,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import Header from './Header';
import { BACKEND_URL } from '../config';
import { getStoredDateRange } from '../utils/dateUtils';
import { authApi } from '../mockApi';

const DEFAULT_EDIT_CORE9: Record<string, number> = {
  phone: 0,
  seatbelt: 0,
  smoking: 0,
  fatigue: 0,
  distraction: 0,
  abnormal: 0,
};

// Report data keys to show in graph (exclude accuracy_ai_team, after_edit_count, model_accuracy)
const GRAPH_KEYS = [
  { key: 'total_alerts_fetched', label: 'Total Alerts', color: '#1976d2' },
  { key: 'total_alerts', label: 'Total Processed by Model', color: '#2e7d32' },
  { key: 'marked_by_model', label: 'Marked by Model', color: '#ed6c02' },
  { key: 'edit_ai_team', label: 'Edit by AI Team', color: '#9c27b0' },
  { key: 'edit_core9', label: 'Edit by Core9 Team', color: '#0288d1' },
];

const RANGE_GRAPH_KEYS = [
  { key: 'total_alerts_fetched', label: 'Total Alerts', color: '#1976d2' },
  { key: 'total_alerts', label: 'Total Processed by Model', color: '#2e7d32' },
  { key: 'marked_by_model', label: 'Marked by Model', color: '#ed6c02' },
  { key: 'edit_ai_team', label: 'Edit by AI Team', color: '#9c27b0' },
  { key: 'edit_core9', label: 'Edit by Core9 Team', color: '#0288d1' },
];

// Per-day graph: Total count (left axis) + safety-hazard/false-positive count + category accuracy % (right axis)
const DAILY_COUNT_SERIES_BASE = [
  { key: 'total', label: 'Total', color: '#1976d2' },
  { key: 'safetyHazard', label: 'Safety Hazard', color: '#2e7d32' },
  { key: 'falsePositive', label: 'False Positive', color: '#d32f2f' },
];

const DAILY_CATEGORY_COUNT_SERIES = [
  { key: 'phone', label: 'Phone', color: '#5c6bc0' },
  { key: 'seatbelt', label: 'Seatbelt', color: '#00838f' },
  { key: 'smoking', label: 'Smoking', color: '#558b2f' },
  { key: 'fatigue', label: 'Fatigue', color: '#ef6c00' },
  { key: 'distraction', label: 'Distracted', color: '#c62828' },
  { key: 'abnormal', label: 'Abnormal', color: '#6a1b9a' },
];
// Report type label (from report_data) -> key for accuracy
const REPORT_TYPE_TO_KEY: Record<string, string> = {
  Phone: 'phone',
  Seatbelt: 'seatbelt',
  Smoking: 'smoking',
  Fatigue: 'fatigue',
  Distracted: 'distraction',
  Abnormal: 'abnormal',
};
// Accuracy lines use distinct `name` in chart so tooltip is not confused with count bars
const ACCURACY_GRAPH_KEYS = [
  { key: 'phoneAccuracy', name: 'Phone (model acc.)', color: '#7b1fa2' },
  { key: 'seatbeltAccuracy', name: 'Seatbelt (model acc.)', color: '#00838f' },
  { key: 'smokingAccuracy', name: 'Smoking (model acc.)', color: '#558b2f' },
  { key: 'fatigueAccuracy', name: 'Fatigue (model acc.)', color: '#ef6c00' },
  { key: 'distractionAccuracy', name: 'Distracted (model acc.)', color: '#c62828' },
  { key: 'abnormalAccuracy', name: 'Abnormal (model acc.)', color: '#6a1b9a' },
];

const alertTypes = [
  { value: 'phone', label: 'Phone' },
  { value: 'seatbelt', label: 'Seatbelt' },
  { value: 'smoking', label: 'Smoking' },
  { value: 'fatigue', label: 'Fatigue' },
  { value: 'distraction', label: 'Distracted' },
  { value: 'abnormal', label: 'Abnormal' },
];

function mergeEditCore9(payload: Record<string, unknown> | null | undefined): Record<string, number> {
  const d = { ...DEFAULT_EDIT_CORE9 };
  if (!payload) return d;
  alertTypes.forEach(({ value }) => {
    const v = payload[value];
    if (typeof v === 'number' && !isNaN(v) && v >= 0) {
      d[value] = Math.floor(v);
    }
  });
  return d;
}

// Component for individual report card
const ReportCard: React.FC<{
  report: any;
  index: number;
  isSafetyHazard: boolean;
  onDownload: (startDate: string, endDate: string, editCore9: Record<string, number>) => void;
  onUpdate: (startDate: string, endDate: string, editCore9: Record<string, number>) => void;
  loading: boolean;
  canUpdate: boolean;
}> = ({ report, index, isSafetyHazard, onDownload, onUpdate, loading, canUpdate }) => {
  const [localEditCore9, setLocalEditCore9] = useState<Record<string, number>>(report.edit_core9_data);
  
  const calculateTotalsFromReportData = (reportRows: any[]) => {
    const calculatedTotals = {
      totalAlerts: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts, 0),
      totalAlertsFetched: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts_fetched, 0),
      totalMarkedByModel: reportRows.reduce((sum: number, row: any) => sum + row.marked_by_model, 0),
      totalEditAITeam: reportRows.reduce((sum: number, row: any) => sum + row.edit_ai_team, 0),
      totalEditCore9: reportRows.reduce((sum: number, row: any) => sum + row.edit_core9, 0),
      totalAfterEditCount: reportRows.reduce((sum: number, row: any) => sum + row.after_edit_count, 0),
      totalAccuracyAITeam: 0,
      totalModelAccuracy: 0
    };
    
    calculatedTotals.totalAccuracyAITeam = (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9) > 0
      ? parseFloat(((calculatedTotals.totalEditAITeam / (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9)) * 100).toFixed(2))
      : 0;
    
    calculatedTotals.totalModelAccuracy = calculatedTotals.totalMarkedByModel > 0
      ? parseFloat(((calculatedTotals.totalAfterEditCount / calculatedTotals.totalMarkedByModel) * 100).toFixed(1))
      : 0;
    
    return calculatedTotals;
  };

  const reportTotals = calculateTotalsFromReportData(report.report_data);
  const reportStartDate = new Date(report.start_date).toLocaleDateString('en-GB');
  const reportEndDate = new Date(report.end_date).toLocaleDateString('en-GB');

  return (
    <Paper sx={{ p: 2, mb: 2, border: '1px solid', borderColor: 'divider' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Box>
          <Typography variant="subtitle1" fontWeight="bold">
            Report {index + 1}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Date Range: {reportStartDate} - {reportEndDate}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            size="small"
            onClick={(e) => {
              e.preventDefault();
              onDownload(report.start_date, report.end_date, localEditCore9);
            }}
          >
            Download Excel
          </Button>
          {canUpdate && (
            <Button
              variant="contained"
              size="small"
              onClick={(e) => {
                e.preventDefault();
                onUpdate(report.start_date, report.end_date, localEditCore9);
              }}
              disabled={loading}
            >
              Update Report
            </Button>
          )}
        </Box>
      </Box>
      
      {/* Edit Core9 Inputs for this report */}
      <Grid container spacing={2} sx={{ mb: 2 }}>
        {alertTypes.map((alertType) => (
          <Grid item xs={12} sm={6} md={4} key={alertType.value}>
            <TextField
              label={`Edit by Core9 Team - ${alertType.label}`}
              type="number"
              value={localEditCore9[alertType.value] || 0}
              onChange={(e) => {
                const numValue = e.target.value === '' ? 0 : parseInt(e.target.value, 10);
                if (!isNaN(numValue) && numValue >= 0) {
                  setLocalEditCore9((prev) => ({
                    ...prev,
                    [alertType.value]: numValue,
                  }));
                }
              }}
              fullWidth
              size="small"
              inputProps={{ min: 0, step: 1 }}
            />
          </Grid>
        ))}
      </Grid>

      {/* Report Table */}
      <TableContainer>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Alert Type</TableCell>
              <TableCell>Total Alerts</TableCell>
              <TableCell>Total Processed by Model</TableCell>
              <TableCell>{isSafetyHazard ? 'SH Marked by Model' : 'FP Marked by Model'}</TableCell>
              <TableCell>Edit by AI Team</TableCell>
              <TableCell>Accuracy of AI Team</TableCell>
              <TableCell>Edit by Core9 Team</TableCell>
              <TableCell>After Edit Count</TableCell>
              <TableCell>{isSafetyHazard ? 'Accuracy of Model (SH)' : 'Accuracy of Model (FP)'}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {report.report_data.map((row: any, rowIndex: number) => (
              <TableRow key={rowIndex}>
                <TableCell>{row.type}</TableCell>
                <TableCell>{row.total_alerts_fetched}</TableCell>
                <TableCell>{row.total_alerts}</TableCell>
                <TableCell>{row.marked_by_model}</TableCell>
                <TableCell>{row.edit_ai_team}</TableCell>
                <TableCell>{row.accuracy_ai_team}%</TableCell>
                <TableCell>{row.edit_core9}</TableCell>
                <TableCell>{row.after_edit_count}</TableCell>
                <TableCell>{row.model_accuracy}%</TableCell>
              </TableRow>
            ))}
            <TableRow sx={{ backgroundColor: 'action.hover', fontWeight: 'bold' }}>
              <TableCell><strong>Total</strong></TableCell>
              <TableCell><strong>{reportTotals.totalAlertsFetched}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalAlerts}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalMarkedByModel}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalEditAITeam}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalAccuracyAITeam}%</strong></TableCell>
              <TableCell><strong>{reportTotals.totalEditCore9}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalAfterEditCount}</strong></TableCell>
              <TableCell><strong>{reportTotals.totalModelAccuracy}%</strong></TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </TableContainer>
    </Paper>
  );
};

const AccuracyReports: React.FC = () => {
  const storedDateRange = getStoredDateRange();
  const [startDate, setStartDate] = useState<Date | null>(
    storedDateRange.startDate ? new Date(storedDateRange.startDate) : null
  );
  const [endDate, setEndDate] = useState<Date | null>(
    storedDateRange.endDate ? new Date(storedDateRange.endDate) : null
  );
  const [editCore9, setEditCore9] = useState<Record<string, number>>({ ...DEFAULT_EDIT_CORE9 });
  const userRole = authApi.getUserRole();
  const isDataTeam = userRole === 'dataTeam';
  const [isEditInputsLocked, setIsEditInputsLocked] = useState(false);
  const [savingInputs, setSavingInputs] = useState(false);
  const [isSafetyHazard, setIsSafetyHazard] = useState<boolean>(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [reportData, setReportData] = useState<any>(null);
  const [totals, setTotals] = useState<any>(null);
  const [columnLabels, setColumnLabels] = useState<{markedByModel: string, modelAccuracy: string}>({markedByModel: 'SH Marked by Model', modelAccuracy: 'Accuracy of Model (SH)'});
  const [reportDateRange, setReportDateRange] = useState<{startDate: string, endDate: string} | null>(null);
  const [allReportsInRange, setAllReportsInRange] = useState<any[]>([]);
  const [dailyActualCounts, setDailyActualCounts] = useState<Array<{ date: string; total: number; safetyHazard: number; falsePositive: number }>>([]);
  const [expandedReportsSection, setExpandedReportsSection] = useState<boolean>(false);
  const [reportViewMode, setReportViewMode] = useState<'table' | 'graph'>('table');
  const [rangeGraphType, setRangeGraphType] = useState<'bar' | 'line'>('bar');
  // All count series visible by default; click legend to toggle
  const [visibleCountKeys, setVisibleCountKeys] = useState<Record<string, boolean>>({
    total: true,
    safetyHazard: true,
    falsePositive: true,
    phone: true,
    seatbelt: true,
    smoking: true,
    fatigue: true,
    distraction: true,
    abnormal: true,
  });

  const dailyCountSeries = useMemo(
    () =>
      isSafetyHazard
        ? [
            DAILY_COUNT_SERIES_BASE[0], // Total
            DAILY_COUNT_SERIES_BASE[1], // Safety Hazard
          ]
        : [
            DAILY_COUNT_SERIES_BASE[0], // Total
            DAILY_COUNT_SERIES_BASE[2], // False Positive
          ],
    [isSafetyHazard]
  );

  const dailyLeftAxisSeries = useMemo(
    () => [...dailyCountSeries, ...DAILY_CATEGORY_COUNT_SERIES],
    [dailyCountSeries]
  );

  const isDateRangeValid = startDate && endDate && endDate.getTime() >= startDate.getTime();

  const formatDateForAPI = (date: Date): string => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const loadSavedEditInputsFromApi = async (): Promise<boolean> => {
    if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) return false;
    try {
      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);
      const response = await fetch(
        `${BACKEND_URL}/api/accuracy-edit-inputs?startDate=${startDateStr}&endDate=${endDateStr}&isSafetyHazard=${isSafetyHazard.toString()}`
      );
      if (!response.ok) return false;
      const data = await response.json();
      if (data.success && data.editCore9) {
        setEditCore9(mergeEditCore9(data.editCore9));
        return true;
      }
    } catch (err) {
      console.log('No saved edit inputs:', err);
    }
    return false;
  };

  const loadSavedReport = async (options?: { skipEditCore9FromReport?: boolean }): Promise<boolean> => {
    if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) return false;

    try {
      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);
      
      const response = await fetch(
        `${BACKEND_URL}/api/accuracy-report/saved?startDate=${startDateStr}&endDate=${endDateStr}&isSafetyHazard=${isSafetyHazard.toString()}`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.report) {
          const reportRows = data.report.report_data;
          setReportData(reportRows);
          
          // Calculate totals from report data
          const calculatedTotals = {
            totalAlerts: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts, 0),
            totalAlertsFetched: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts_fetched, 0),
            totalMarkedByModel: reportRows.reduce((sum: number, row: any) => sum + row.marked_by_model, 0),
            totalEditAITeam: reportRows.reduce((sum: number, row: any) => sum + row.edit_ai_team, 0),
            totalEditCore9: reportRows.reduce((sum: number, row: any) => sum + row.edit_core9, 0),
            totalAfterEditCount: reportRows.reduce((sum: number, row: any) => sum + row.after_edit_count, 0),
            totalAccuracyAITeam: 0,
            totalModelAccuracy: 0
          };
          
          // Calculate accuracy percentages
          calculatedTotals.totalAccuracyAITeam = (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9) > 0
            ? parseFloat(((calculatedTotals.totalEditAITeam / (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9)) * 100).toFixed(2))
            : 0;
          
          calculatedTotals.totalModelAccuracy = calculatedTotals.totalMarkedByModel > 0
            ? parseFloat(((calculatedTotals.totalAfterEditCount / calculatedTotals.totalMarkedByModel) * 100).toFixed(1))
            : 0;
          
          setTotals(calculatedTotals);
          setColumnLabels({
            markedByModel: isSafetyHazard ? 'SH Marked by Model' : 'FP Marked by Model',
            modelAccuracy: isSafetyHazard ? 'Accuracy of Model (SH)' : 'Accuracy of Model (FP)'
          });
          setReportDateRange({
            startDate: data.report.start_date,
            endDate: data.report.end_date
          });
          
          if (!options?.skipEditCore9FromReport) {
            const savedEditCore9 = data.report.edit_core9_data;
            setEditCore9(mergeEditCore9(savedEditCore9));
          }
          setSuccessMessage('Loaded saved report from database');
          return true;
        }
      }
    } catch (err) {
      console.log('No saved report found');
    }
    return false;
  };

  const loadAllReportsInRange = async () => {
    if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) return;

    try {
      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);
      
      const response = await fetch(
        `${BACKEND_URL}/api/accuracy-report/in-range?startDate=${startDateStr}&endDate=${endDateStr}&isSafetyHazard=${isSafetyHazard.toString()}`
      );

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.reports) {
          setAllReportsInRange(data.reports);
        }
      }
    } catch (err) {
      console.log('Error loading reports in range:', err);
    }
  };

  const loadDailyActualCounts = async () => {
    if (!startDate || !endDate || endDate.getTime() < startDate.getTime()) return;
    try {
      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);
      const response = await fetch(
        `${BACKEND_URL}/api/accuracy-report/daily-counts?startDate=${startDateStr}&endDate=${endDateStr}`
      );
      if (response.ok) {
        const data = await response.json();
        if (data.success && data.actualCounts) {
          setDailyActualCounts(data.actualCounts);
        } else {
          setDailyActualCounts([]);
        }
      } else {
        setDailyActualCounts([]);
      }
    } catch (err) {
      console.log('Error loading daily actual counts:', err);
      setDailyActualCounts([]);
    }
  };

  useEffect(() => {
    if (!startDate || !endDate) return;

    if (endDate.getTime() < startDate.getTime()) {
      setReportData(null);
      setTotals(null);
      setReportDateRange(null);
      setAllReportsInRange([]);
      setDailyActualCounts([]);
      return;
    }

    let cancelled = false;

    const run = async () => {
      setReportData(null);
      setTotals(null);
      setReportDateRange(null);
      setAllReportsInRange([]);
      setDailyActualCounts([]);
      setError(null);
      setSuccessMessage(null);

      const hasInputs = await loadSavedEditInputsFromApi();
      if (cancelled) return;
      if (isDataTeam) {
        setIsEditInputsLocked(hasInputs);
      }
      const reportFound = await loadSavedReport({ skipEditCore9FromReport: hasInputs });
      if (cancelled) return;
      if (hasInputs && !reportFound) {
        setSuccessMessage('Loaded saved edit counts');
      }
      await loadAllReportsInRange();
      await loadDailyActualCounts();
    };

    run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- loaders use dates/hazard from closure
  }, [startDate, endDate, isSafetyHazard, isDataTeam]);

  const handleInputChange = (type: string, value: string) => {
    const numValue = value === '' ? 0 : parseInt(value, 10);
    if (!isNaN(numValue) && numValue >= 0) {
      setEditCore9((prev) => ({
        ...prev,
        [type]: numValue,
      }));
    }
  };

  const handleSaveEditInputs = async () => {
    if (isEditInputsLocked) {
      setError('Edit counts are already saved for this date range and type. Updates are not allowed.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }
    if (endDate.getTime() < startDate.getTime()) {
      setError('End date cannot be earlier than start date');
      return;
    }
    setSavingInputs(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/accuracy-edit-inputs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: formatDateForAPI(startDate),
          endDate: formatDateForAPI(endDate),
          isSafetyHazard: isSafetyHazard,
          editCore9,
        }),
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to save edit counts');
      }
      setIsEditInputsLocked(true);
      setSuccessMessage('Edit counts saved successfully');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save edit counts');
    } finally {
      setSavingInputs(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }
    if (endDate.getTime() < startDate.getTime()) {
      setError('End date cannot be earlier than start date');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setSuccessMessage(null);
      setReportData(null);
      setTotals(null);

      const startDateStr = formatDateForAPI(startDate);
      const endDateStr = formatDateForAPI(endDate);
      
      // Build query parameters
      const params = new URLSearchParams({
        startDate: startDateStr,
        endDate: endDateStr,
        isSafetyHazard: isSafetyHazard.toString(),
        ...Object.fromEntries(
          Object.entries(editCore9).map(([key, value]) => [`edit_core9_${key}`, value.toString()])
        ),
      });

      const response = await fetch(`${BACKEND_URL}/api/accuracy-report?${params.toString()}`);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Failed to generate report' }));
        throw new Error(errorData.error || 'Failed to generate report');
      }

      const data = await response.json();
      const totalAlertsFetched = data.totals?.totalAlertsFetched ?? 0;
      const totalAlerts = data.totals?.totalAlerts ?? 0;
      if (totalAlertsFetched === 0 && totalAlerts === 0) {
        setError('No alerts in selected date range. Report not created.');
        return;
      }
      setReportData(data.reportData);
      setTotals(data.totals);
      setColumnLabels({
        markedByModel: data.markedByModelLabel,
        modelAccuracy: data.modelAccuracyLabel
      });
      setReportDateRange({
        startDate: data.startDate,
        endDate: data.endDate
      });
      setSuccessMessage(data.isUpdate 
        ? 'Report updated successfully with new values!' 
        : 'Report generated and saved successfully!');
      
      // Reload all reports in range after generating/updating
      loadAllReportsInRange();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadExcel = async (reportStartDate?: string, reportEndDate?: string, reportEditCore9?: Record<string, number>) => {
    const downloadStartDate = reportStartDate || (startDate ? formatDateForAPI(startDate) : '');
    const downloadEndDate = reportEndDate || (endDate ? formatDateForAPI(endDate) : '');
    const downloadEditCore9 = reportEditCore9 || editCore9;

    if (!downloadStartDate || !downloadEndDate) {
      setError('Please select both start and end dates');
      return;
    }
    if (!reportStartDate && startDate && endDate && endDate.getTime() < startDate.getTime()) {
      setError('End date cannot be earlier than start date');
      return;
    }

    try {
      // Build query parameters
      const params = new URLSearchParams({
        startDate: downloadStartDate,
        endDate: downloadEndDate,
        isSafetyHazard: isSafetyHazard.toString(),
        ...Object.fromEntries(
          Object.entries(downloadEditCore9).map(([key, value]) => [`edit_core9_${key}`, value.toString()])
        ),
      });

      const response = await fetch(`${BACKEND_URL}/api/accuracy-report/download?${params.toString()}`);

      if (!response.ok) {
        throw new Error('Failed to download Excel file');
      }

      // Download the Excel file
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `accuracy_report_${downloadStartDate}_${downloadEndDate}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setSuccessMessage('Excel file downloaded successfully!');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download Excel file');
    }
  };

  const handleUpdateReport = async (reportStartDate: string, reportEndDate: string, reportEditCore9: Record<string, number>) => {
    try {
      setLoading(true);
      setError(null);
      setSuccessMessage(null);

      // Build query parameters
      const params = new URLSearchParams({
        startDate: reportStartDate,
        endDate: reportEndDate,
        isSafetyHazard: isSafetyHazard.toString(),
        ...Object.fromEntries(
          Object.entries(reportEditCore9).map(([key, value]) => [`edit_core9_${key}`, value.toString()])
        ),
      });

      const response = await fetch(`${BACKEND_URL}/api/accuracy-report?${params.toString()}`);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Failed to update report' }));
        throw new Error(errorData.error || 'Failed to update report');
      }

      const data = await response.json();
      setSuccessMessage(data.isUpdate 
        ? 'Report updated successfully with new values!' 
        : 'Report generated and saved successfully!');
      
      // Reload all reports in range after updating
      loadAllReportsInRange();
      
      // If this is the currently displayed report, update it
      if (reportDateRange && reportDateRange.startDate === reportStartDate && reportDateRange.endDate === reportEndDate) {
        setReportData(data.reportData);
        setTotals(data.totals);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report');
    } finally {
      setLoading(false);
    }
  };

  const calculateTotalsFromReportData = (reportRows: any[]) => {
    const calculatedTotals = {
      totalAlerts: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts, 0),
      totalAlertsFetched: reportRows.reduce((sum: number, row: any) => sum + row.total_alerts_fetched, 0),
      totalMarkedByModel: reportRows.reduce((sum: number, row: any) => sum + row.marked_by_model, 0),
      totalEditAITeam: reportRows.reduce((sum: number, row: any) => sum + row.edit_ai_team, 0),
      totalEditCore9: reportRows.reduce((sum: number, row: any) => sum + row.edit_core9, 0),
      totalAfterEditCount: reportRows.reduce((sum: number, row: any) => sum + row.after_edit_count, 0),
      totalAccuracyAITeam: 0,
      totalModelAccuracy: 0
    };
    
    calculatedTotals.totalAccuracyAITeam = (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9) > 0
      ? parseFloat(((calculatedTotals.totalEditAITeam / (calculatedTotals.totalEditAITeam + calculatedTotals.totalEditCore9)) * 100).toFixed(2))
      : 0;
    
    calculatedTotals.totalModelAccuracy = calculatedTotals.totalMarkedByModel > 0
      ? parseFloat(((calculatedTotals.totalAfterEditCount / calculatedTotals.totalMarkedByModel) * 100).toFixed(1))
      : 0;
    
    return calculatedTotals;
  };

  const chartData = useMemo(() => {
    if (!reportData) return [];
    return reportData.map((row: any) => ({
      type: row.type,
      total_alerts_fetched: row.total_alerts_fetched,
      total_alerts: row.total_alerts,
      marked_by_model: row.marked_by_model,
      edit_ai_team: row.edit_ai_team,
      edit_core9: row.edit_core9,
    }));
  }, [reportData]);

  // Chart data for "all reports in range" graph: one point per report, X = date range, Y = totals (from DB)
  const allReportsChartData = useMemo(() => {
    if (!allReportsInRange.length) return [];
    return allReportsInRange.map((report: any) => {
      const t = calculateTotalsFromReportData(report.report_data);
      const startStr = new Date(report.start_date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
      const endStr = new Date(report.end_date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' });
      const startFull = new Date(report.start_date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const endFull = new Date(report.end_date).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
      return {
        reportLabel: `${startStr} - ${endStr}`,
        reportLabelFull: `${startFull} - ${endFull}`,
        total_alerts_fetched: t.totalAlertsFetched,
        total_alerts: t.totalAlerts,
        marked_by_model: t.totalMarkedByModel,
        edit_ai_team: t.totalEditAITeam,
        edit_core9: t.totalEditCore9,
      };
    });
  }, [allReportsInRange]);

  // Find report for a single date (start_date and end_date both equal this date)
  const getReportForDate = (dateStr: string) =>
    allReportsInRange.find(
      (r: any) => r.start_date?.slice(0, 10) === dateStr && r.end_date?.slice(0, 10) === dateStr
    );

  // Chart data for "Reports in range (by date)": one point per calendar day, counts + category accuracy from report
  const dailyChartData = useMemo(() => {
    if (!dailyActualCounts.length) return [];
    return dailyActualCounts.map((day: any) => {
      const d = new Date(day.date);
      const label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      const labelFull = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
      const report = getReportForDate(day.date);
      const acc: Record<string, number> = {
        phoneAccuracy: 0,
        seatbeltAccuracy: 0,
        smokingAccuracy: 0,
        fatigueAccuracy: 0,
        distractionAccuracy: 0,
        abnormalAccuracy: 0,
      };
      if (report?.report_data) {
        report.report_data.forEach((row: any) => {
          const key = REPORT_TYPE_TO_KEY[row.type];
          if (key) acc[`${key}Accuracy`] = typeof row.model_accuracy === 'number' ? row.model_accuracy : 0;
        });
      }
      return {
        dateLabel: label,
        dateLabelFull: labelFull,
        total: day.total ?? 0,
        safetyHazard: day.safetyHazard ?? 0,
        falsePositive: day.falsePositive ?? 0,
        phone: day.phone ?? 0,
        seatbelt: day.seatbelt ?? 0,
        smoking: day.smoking ?? 0,
        fatigue: day.fatigue ?? 0,
        distraction: day.distraction ?? 0,
        abnormal: day.abnormal ?? 0,
        ...acc,
      };
    });
  }, [dailyActualCounts, allReportsInRange]);

  // Pad chart data so lines start at 0, rise to values, and end at 0; dates are not at the very edges
  const dailyChartDataWithPadding = useMemo(() => {
    if (!dailyChartData.length) return [];
    const zeroRow = {
      dateLabel: ' ',
      dateLabelFull: '',
      total: 0,
      safetyHazard: 0,
      falsePositive: 0,
      phone: 0,
      seatbelt: 0,
      smoking: 0,
      fatigue: 0,
      distraction: 0,
      abnormal: 0,
      phoneAccuracy: 0,
      seatbeltAccuracy: 0,
      smokingAccuracy: 0,
      fatigueAccuracy: 0,
      distractionAccuracy: 0,
      abnormalAccuracy: 0,
    };
    return [zeroRow, ...dailyChartData, { ...zeroRow }];
  }, [dailyChartData]);

  const isAccuracySeriesVisible = (accuracyKey: string) => {
    const categoryKey = accuracyKey.replace(/Accuracy$/, '');
    return visibleCountKeys[categoryKey] !== false;
  };

  const formatTooltipPercentage = (value: unknown): string => {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num)) return '0';
    return Number(num.toFixed(1)).toString();
  };

  const renderDailyTooltip = ({ active, payload }: any) => {
    if (!active || !payload?.length) return null;
    const row = payload[0]?.payload;
    if (!row || !row.dateLabelFull) return null;

    const summaryRows = dailyCountSeries
      .filter(({ key }) => visibleCountKeys[key] !== false)
      .map(({ key, label, color }) => (
        <Typography key={`count-${key}`} variant="body2" sx={{ color }}>
          {label}: {row[key] ?? 0}
        </Typography>
      ));

    const categoryRows = DAILY_CATEGORY_COUNT_SERIES
      .filter(({ key }) => visibleCountKeys[key] !== false)
      .map(({ key, label, color }) => {
        const accuracyKey = `${key}Accuracy`;
        const accuracy = formatTooltipPercentage(row[accuracyKey] ?? 0);
        return (
          <Typography key={`combined-${key}`} variant="body2" sx={{ color }}>
            {label}: {row[key] ?? 0} ({accuracy}%)
          </Typography>
        );
      });

    return (
      <Box sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', p: 1.5 }}>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
          {row.dateLabelFull}
        </Typography>
        {summaryRows}
        <Box sx={{ mt: 0.5 }}>{categoryRows}</Box>
      </Box>
    );
  };

  return (
    <LocalizationProvider dateAdapter={AdapterDateFns}>
      <Header />
      <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Accuracy Reports
        </Typography>

        <Paper sx={{ p: 3, mb: 3 }}>
          <Grid container spacing={3}>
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

            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Switch
                    checked={isSafetyHazard}
                    onChange={(e) => setIsSafetyHazard(e.target.checked)}
                    color="primary"
                  />
                }
                label={isSafetyHazard ? "Safety Hazard Report" : "False Positive Report"}
              />
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1, ml: 4 }}>
                {isSafetyHazard 
                  ? "Generate report for Safety Hazard (valid) alerts" 
                  : "Generate report for False Positive (invalid) alerts"}
              </Typography>
            </Grid>

            {alertTypes.map((alertType) => (
              <Grid item xs={12} sm={6} key={alertType.value}>
                <TextField
                  label={`Edit by Core9 Team - ${alertType.label}`}
                  type="number"
                  value={editCore9[alertType.value] || 0}
                  onChange={(e) => handleInputChange(alertType.value, e.target.value)}
                  disabled={isDataTeam && isEditInputsLocked}
                  fullWidth
                  inputProps={{ min: 0, step: 1 }}
                />
              </Grid>
            ))}

            <Grid item xs={12}>
              {isDataTeam && (
                <Button
                  variant="outlined"
                  onClick={handleSaveEditInputs}
                  disabled={savingInputs || isEditInputsLocked || !startDate || !endDate || !isDateRangeValid}
                  fullWidth
                  size="large"
                  sx={{ mb: 1 }}
                >
                  {savingInputs ? (
                    <>
                      <CircularProgress size={20} sx={{ mr: 1 }} />
                      Saving...
                    </>
                  ) : (
                    isEditInputsLocked ? 'Saved (Locked)' : 'Save'
                  )}
                </Button>
              )}
              <Button
                variant="contained"
                onClick={handleGenerateReport}
                disabled={loading || !startDate || !endDate || !isDateRangeValid}
                fullWidth
                size="large"
              >
                {loading ? (
                  <>
                    <CircularProgress size={20} sx={{ mr: 1 }} />
                    Generating Report...
                  </>
                ) : (
                  'Generate Report'
                )}
              </Button>
            </Grid>
          </Grid>
        </Paper>

        {startDate && endDate && !isDateRangeValid && (
          <Alert severity="error" sx={{ mb: 2 }}>
            End date cannot be earlier than start date.
          </Alert>
        )}

        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        {successMessage && (
          <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccessMessage(null)}>
            {successMessage}
          </Alert>
        )}

        {/* Report Data Table / Graph */}
        {reportData && totals && (
          <Paper sx={{ p: 3, mt: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Box>
                <Typography variant="h6">
                  Report Data
                </Typography>
                {reportDateRange && (
                  <Typography variant="body2" color="text.secondary">
                    Date Range: {new Date(reportDateRange.startDate).toLocaleDateString('en-GB')} - {new Date(reportDateRange.endDate).toLocaleDateString('en-GB')}
                  </Typography>
                )}
              </Box>
              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                <Button
                  variant={reportViewMode === 'table' ? 'outlined' : 'contained'}
                  onClick={() => setReportViewMode(reportViewMode === 'table' ? 'graph' : 'table')}
                  startIcon={reportViewMode === 'table' ? <BarChartIcon /> : <TableChartIcon />}
                >
                  {reportViewMode === 'table' ? 'Show Graph' : 'Show Table'}
                </Button>
                <Button
                  variant="contained"
                  onClick={() => handleDownloadExcel()}
                  disabled={!reportData}
                >
                  Download Excel
                </Button>
              </Box>
            </Box>
            {reportViewMode === 'table' ? (
              <TableContainer>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>Alert Type</TableCell>
                      <TableCell>Total Alerts</TableCell>
                      <TableCell>Total Processed by Model</TableCell>
                      <TableCell>{columnLabels.markedByModel}</TableCell>
                      <TableCell>Edit by AI Team</TableCell>
                      <TableCell>Accuracy of AI Team</TableCell>
                      <TableCell>Edit by Core9 Team</TableCell>
                      <TableCell>After Edit Count</TableCell>
                      <TableCell>{columnLabels.modelAccuracy}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {reportData.map((row: any, index: number) => (
                      <TableRow key={index}>
                        <TableCell>{row.type}</TableCell>
                        <TableCell>{row.total_alerts_fetched}</TableCell>
                        <TableCell>{row.total_alerts}</TableCell>
                        <TableCell>{row.marked_by_model}</TableCell>
                        <TableCell>{row.edit_ai_team}</TableCell>
                        <TableCell>{row.accuracy_ai_team}%</TableCell>
                        <TableCell>{row.edit_core9}</TableCell>
                        <TableCell>{row.after_edit_count}</TableCell>
                        <TableCell>{row.model_accuracy}%</TableCell>
                      </TableRow>
                    ))}
                    <TableRow sx={{ backgroundColor: 'action.hover', fontWeight: 'bold' }}>
                      <TableCell><strong>Total</strong></TableCell>
                      <TableCell><strong>{totals.totalAlertsFetched}</strong></TableCell>
                      <TableCell><strong>{totals.totalAlerts}</strong></TableCell>
                      <TableCell><strong>{totals.totalMarkedByModel}</strong></TableCell>
                      <TableCell><strong>{totals.totalEditAITeam}</strong></TableCell>
                      <TableCell><strong>{totals.totalAccuracyAITeam}%</strong></TableCell>
                      <TableCell><strong>{totals.totalEditCore9}</strong></TableCell>
                      <TableCell><strong>{totals.totalAfterEditCount}</strong></TableCell>
                      <TableCell><strong>{totals.totalModelAccuracy}%</strong></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </TableContainer>
            ) : (
              <ResponsiveContainer width="100%" height={400}>
                <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 60 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="type" angle={-45} textAnchor="end" height={80} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  {GRAPH_KEYS.map(({ key, label, color }) => (
                    <Bar key={key} dataKey={key} name={label} fill={color} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </Paper>
        )}

        {/* Graph by calendar day: Total count (left axis) + category accuracy % from report (right axis) */}
        {isDateRangeValid && (
          <Paper sx={{ p: 3, mt: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 2, mb: 2 }}>
              <Box>
                <Typography variant="h6" gutterBottom>
                  Reports in range (by date)
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Total count per day (bars) and model accuracy % per category (lines, from report for that date). ({dailyChartData.length} day(s))
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button
                  variant={rangeGraphType === 'bar' ? 'contained' : 'outlined'}
                  size="small"
                  onClick={() => setRangeGraphType('bar')}
                  startIcon={<BarChartIcon />}
                >
                  Bar
                </Button>
                <Button
                  variant={rangeGraphType === 'line' ? 'contained' : 'outlined'}
                  size="small"
                  onClick={() => setRangeGraphType('line')}
                  startIcon={<ShowChartIcon />}
                >
                  Line
                </Button>
              </Box>
            </Box>
            <ResponsiveContainer width="100%" height={440}>
              <ComposedChart data={dailyChartDataWithPadding} margin={{ top: 50, right: 60, left: 56, bottom: 120 }}>
                <Legend
                  verticalAlign="top"
                  wrapperStyle={{ paddingBottom: 8 }}
                  content={() => (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, justifyContent: 'center', alignItems: 'center' }}>
                      {dailyLeftAxisSeries.map(({ key, label, color }) => {
                        const visible = visibleCountKeys[key] !== false;
                        return (
                          <Box
                            key={`count-${key}`}
                            component="span"
                            onClick={() => setVisibleCountKeys((prev) => ({ ...prev, [key]: !prev[key] }))}
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 0.5,
                              cursor: 'pointer',
                              opacity: visible ? 1 : 0.45,
                              '&:hover': { opacity: 1 },
                            }}
                          >
                            <Box sx={{ width: 14, height: 14, bgcolor: color, borderRadius: 0.5 }} />
                            <Typography component="span" variant="caption">{label}</Typography>
                          </Box>
                        );
                      })}
                    </Box>
                  )}
                />
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  dataKey="dateLabel"
                  angle={-45}
                  textAnchor="end"
                  height={90}
                  interval={0}
                  tick={{ fontSize: 10 }}
                  label={{ value: 'Date', position: 'insideBottom', offset: -10 }}
                  padding={{ left: 40, right: 40 }}
                />
                <YAxis yAxisId="left" orientation="left" label={{ value: 'Count', angle: -90, position: 'insideLeft' }} />
                <YAxis yAxisId="right" orientation="right" domain={[0, 100]} label={{ value: 'Accuracy %', angle: 90, position: 'insideRight' }} />
                <Tooltip content={renderDailyTooltip} />
                {dailyLeftAxisSeries
                  .filter(({ key }) => visibleCountKeys[key] !== false)
                  .map(({ key, label, color }) =>
                    rangeGraphType === 'bar' ? (
                      <Bar key={key} dataKey={key} name={label} fill={color} yAxisId="left" />
                    ) : (
                      <Line
                        key={key}
                        type="monotone"
                        dataKey={key}
                        name={label}
                        stroke={color}
                        strokeWidth={2}
                        dot={{ r: 4 }}
                        yAxisId="left"
                      />
                    )
                  )}
                {ACCURACY_GRAPH_KEYS
                  .filter(({ key }) => isAccuracySeriesVisible(key))
                  .map(({ key, name, color }) =>
                  rangeGraphType === 'bar' ? (
                    <Line key={key} type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2} dot={{ r: 3 }} yAxisId="right" />
                  ) : (
                    <Line key={key} type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2} dot={{ r: 4 }} yAxisId="right" />
                  )
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </Paper>
        )}

        {/* All Reports in Date Range */}
        {allReportsInRange.length > 0 && (
          <Paper sx={{ p: 3, mt: 3 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: expandedReportsSection ? 2 : 0 }}>
              <Typography variant="h6">
                All Reports in Selected Date Range ({allReportsInRange.length})
              </Typography>
              <IconButton
                onClick={() => setExpandedReportsSection(!expandedReportsSection)}
                aria-expanded={expandedReportsSection}
                aria-label="show more"
              >
                {expandedReportsSection ? <ExpandLessIcon /> : <ExpandMoreIcon />}
              </IconButton>
            </Box>
            <Collapse in={expandedReportsSection}>
              {allReportsInRange.map((report, index) => (
                <ReportCard
                  key={`${report.start_date}-${report.end_date}-${index}`}
                  report={report}
                  index={index}
                  isSafetyHazard={isSafetyHazard}
                  onDownload={handleDownloadExcel}
                  onUpdate={handleUpdateReport}
                  loading={loading}
                  canUpdate={!isDataTeam}
                />
              ))}
            </Collapse>
          </Paper>
        )}
      </Container>
    </LocalizationProvider>
  );
};

export default AccuracyReports;

