import React, { useState, useEffect } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Box, CircularProgress, Typography, FormControl, InputLabel, Select, MenuItem, FormGroup, FormControlLabel, Checkbox } from '@mui/material';
import { BACKEND_URL } from '../config';

interface TimeSeriesData {
  time: string;
  total: number;
  valid: number;
  invalid: number;
}

interface AlertTimeSeriesProps {
  type: string;
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
}

const AlertTimeSeries: React.FC<AlertTimeSeriesProps> = ({ type, startDate, endDate, startTime, endTime }) => {
  const [data, setData] = useState<TimeSeriesData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showTotal, setShowTotal] = useState(true);
  const [showValid, setShowValid] = useState(true);
  const [showInvalid, setShowInvalid] = useState(true);

  useEffect(() => {
    const fetchTimeSeriesData = async () => {
      setLoading(true);
      setError(null);
      try {
        let url = `${BACKEND_URL}/api/alert-time-series?type=${type}&startDate=${startDate}&endDate=${endDate}`;
        if (startTime && endTime) {
          url += `&startTime=${startTime}&endTime=${endTime}`;
        }
        const response = await fetch(url);
        if (!response.ok) {
          throw new Error('Failed to fetch time series data');
        }
        const result = await response.json();
        // Add padding data points at the start and end
        if (result.length > 0) {
          // For single day view (hourly data)
          if (startDate === endDate) {
            const paddedData = [
              { time: "", total: 0, valid: 0, invalid: 0 },
              ...result,
              { time: "", total: 0, valid: 0, invalid: 0 }
            ];
            setData(paddedData);
          } else {
            // For multi-day view (daily data)
            const paddedData = [
              { time: '', total: 0, valid: 0, invalid: 0 },
              ...result,
              { time: '', total: 0, valid: 0, invalid: 0 }
            ];
            setData(paddedData);
          }
        } else {
          setData(result);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchTimeSeriesData();
  }, [type, startDate, endDate, startTime, endTime]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography color="error">{error}</Typography>
      </Box>
    );
  }

  if (data.length === 0) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography>No data available for the selected period</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ width: '100%', height: 400 }}>
      <Box sx={{ mb: 2, display: 'flex', justifyContent: 'center', gap: 2 }}>
        <FormGroup row>
          <FormControlLabel
            control={
              <Checkbox
                checked={showTotal}
                onChange={(e) => setShowTotal(e.target.checked)}
                color="primary"
              />
            }
            label="Total"
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={showValid}
                onChange={(e) => setShowValid(e.target.checked)}
                color="success"
              />
            }
            label="Safety Hazard"
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={showInvalid}
                onChange={(e) => setShowInvalid(e.target.checked)}
                color="error"
              />
            }
            label="False Positive"
          />
        </FormGroup>
      </Box>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 5, right: 30, left: 20, bottom: 60 }}>
          <CartesianGrid strokeDasharray="0" />
          <XAxis 
            dataKey="time" 
            tick={{ 
              fontSize: 12,
              angle: -45,
              textAnchor: 'end',
              dy: 10,
              dx: -10
            } as any}
            interval={0}
            height={80}
          />
          <YAxis 
            tick={{ fontSize: 12 }}
            label={{ value: 'Count', angle: -90, position: 'insideLeft' }}
          />
          <Tooltip 
            contentStyle={{ 
              backgroundColor: 'rgba(255, 255, 255, 0.9)',
              border: '1px solid #ccc',
              borderRadius: '4px',
              fontSize: '14px'
            }}
          />
          {showTotal && (
            <Line
              type="monotone"
              dataKey="total"
              stroke="#8884d8"
              strokeWidth={2}
              dot={false}
            />
          )}
          {showValid && (
            <Line
              type="monotone"
              dataKey="valid"
              stroke="#82ca9d"
              strokeWidth={2}
              dot={false}
            />
          )}
          {showInvalid && (
            <Line
              type="monotone"
              dataKey="invalid"
              stroke="#ff7f7f"
              strokeWidth={2}
              dot={false}
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </Box>
  );
};

export default AlertTimeSeries; 