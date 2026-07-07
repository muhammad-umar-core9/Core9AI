import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  Typography,
  Paper,
  Alert,
  CircularProgress,
} from '@mui/material';
import Header from '../components/Header';
import { BACKEND_URL } from '../config';

const Documentation: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [docUrl, setDocUrl] = useState<string | null>(null);

  useEffect(() => {
    const fetchDocUrl = async () => {
      try {
        const response = await fetch(`${BACKEND_URL}/api/documentation-url`);
        if (!response.ok) {
          throw new Error('Failed to fetch documentation URL');
        }
        const data = await response.json();
        setDocUrl(data.url);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchDocUrl();
  }, []);

  if (loading) {
    return (
      <>
        <Header />
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
          <CircularProgress />
        </Box>
      </>
    );
  }

  if (error) {
    return (
      <>
        <Header />
        <Container maxWidth="lg" sx={{ mt: 4 }}>
          <Alert severity="error">{error}</Alert>
        </Container>
      </>
    );
  }

  return (
    <>
      <Header />
      <Container maxWidth="lg" sx={{ mt: 4 }}>
        <Paper sx={{ p: 3 }}>
          <Typography variant="h5" gutterBottom>
            Documentation
          </Typography>
          
          {docUrl ? (
            <Box sx={{ height: '80vh', width: '100%' }}>
              <iframe
                src={docUrl}
                style={{
                  width: '100%',
                  height: '100%',
                  border: 'none',
                }}
                title="Documentation"
              />
            </Box>
          ) : (
            <Alert severity="info">
              No documentation URL configured. Please set up the documentation URL in the backend.
            </Alert>
          )}
        </Paper>
      </Container>
    </>
  );
};

export default Documentation; 