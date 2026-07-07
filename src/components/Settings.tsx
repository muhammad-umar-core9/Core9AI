import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Container,
  TextField,
  Switch,
  FormControlLabel,
  Button,
  Grid,
  Divider,
  Alert,
  Snackbar,
  CircularProgress,
  Accordion,
  AccordionSummary,
  AccordionDetails,
  Chip,
  IconButton,
} from '@mui/material';
import {
  Settings as SettingsIcon,
  ExpandMore,
  Save,
  Refresh,
  Tune,
  Visibility,
  CloudUpload,
  Delete,
  Add,
  DirectionsCar,
} from '@mui/icons-material';
import Header from './Header';
import { BACKEND_URL, clearFleetOptionsCache } from '../config';

interface ConfigData {
  threshold: {
    seatbelt_conf_threshold: number;
    phone_conf_threshold: number;
    smoking_conf_threshold: number;
    fatigue_conf_threshold: number;
    distracted_conf_threshold: number;
  };
  ocr: {
    fatigue: boolean;
    distraction: boolean;
  };
  'data-posting': {
    seatbelt: boolean;
    phone: boolean;
    smoking: boolean;
    fatigue: boolean;
    distraction: boolean;
  };
  fleets?: {
    [port: string]: string[];
  };
}

const Settings: React.FC = () => {
  const [config, setConfig] = useState<ConfigData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [currentPort, setCurrentPort] = useState<string>('');
  const [newFleetName, setNewFleetName] = useState<string>('');
  const [alertFleetNames, setAlertFleetNames] = useState<string[]>([]);
  const [loadingAlertFleets, setLoadingAlertFleets] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({ open: false, message: '', severity: 'success' });
  const [clientName, setClientName] = useState<string>('');

  const fetchConfig = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/config`);
      let configData: ConfigData | null = null;
      if (response.ok) {
        configData = await response.json();
        setConfig(configData);
      } else {
        throw new Error('Failed to fetch configuration');
      }
      
      // Fetch current port and fleet options
      const fleetResponse = await fetch(`${BACKEND_URL}/api/fleet-options`);
      if (fleetResponse.ok && configData) {
        const fleetData = await fleetResponse.json();
        setCurrentPort(fleetData.port);
        // Initialize fleets in config if not present
        if (!configData.fleets) {
          setConfig(prevConfig => ({
            ...prevConfig!,
            fleets: { [fleetData.port]: fleetData.fleets }
          }));
        } else if (!configData.fleets[fleetData.port]) {
          setConfig(prevConfig => ({
            ...prevConfig!,
            fleets: {
              ...prevConfig!.fleets,
              [fleetData.port]: fleetData.fleets
            }
          }));
        }
      }
    } catch (error) {
      console.error('Error fetching configuration:', error);
      setSnackbar({
        open: true,
        message: 'Failed to fetch configuration',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchClientName = async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/client-name`);
      if (response.ok) {
        const data = await response.json();
        setClientName(typeof data.clientName === 'string' ? data.clientName : '');
      }
    } catch (error) {
      console.error('Error fetching client name:', error);
    }
  };

  useEffect(() => {
    fetchConfig();
    fetchAlertFleetNames();
    fetchClientName();
  }, []);

  const fetchAlertFleetNames = async () => {
    setLoadingAlertFleets(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/alert-fleet-names`);
      if (response.ok) {
        const data = await response.json();
        setAlertFleetNames(data.fleetNames || []);
      }
    } catch (error) {
      console.error('Error fetching alert fleet names:', error);
    } finally {
      setLoadingAlertFleets(false);
    }
  };

  const handleThresholdChange = (field: string, value: number) => {
    if (!config) return;
    setConfig({
      ...config,
      threshold: {
        ...config.threshold,
        [field]: value
      }
    });
  };

  const handleOcrChange = (field: string, value: boolean) => {
    if (!config) return;
    setConfig({
      ...config,
      ocr: {
        ...config.ocr,
        [field]: value
      }
    });
  };

  const handleDataPostingChange = (field: string, value: boolean) => {
    if (!config) return;
    setConfig({
      ...config,
      'data-posting': {
        ...config['data-posting'],
        [field]: value
      }
    });
  };

  const handleAddFleet = (fleetNameToAdd?: string) => {
    if (!config || !currentPort) return;
    
    const fleetName = fleetNameToAdd || newFleetName.trim();
    if (!fleetName) return;
    
    const currentFleets = config.fleets?.[currentPort] || [];
    
    if (currentFleets.includes(fleetName)) {
      setSnackbar({
        open: true,
        message: 'Fleet name already exists',
        severity: 'error',
      });
      return;
    }
    
    setConfig({
      ...config,
      fleets: {
        ...config.fleets,
        [currentPort]: [...currentFleets, fleetName]
      }
    });
    
    if (!fleetNameToAdd) {
      setNewFleetName('');
    }
  };

  const handleAddFleetClick = () => {
    handleAddFleet();
  };

  const handleRemoveFleet = (fleetName: string) => {
    if (!config || !currentPort) return;
    
    const currentFleets = config.fleets?.[currentPort] || [];
    setConfig({
      ...config,
      fleets: {
        ...config.fleets,
        [currentPort]: currentFleets.filter(f => f !== fleetName)
      }
    });
  };

  const handleSave = async () => {
    if (!config) return;
    
    setSaving(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(config),
      });

      if (response.ok) {
        const result = await response.json();
        // Clear fleet options cache so it refreshes
        clearFleetOptionsCache();
        const cnResponse = await fetch(`${BACKEND_URL}/api/client-name`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientName }),
        });
        if (!cnResponse.ok) {
          const err = await cnResponse.json().catch(() => ({}));
          throw new Error(err.error || 'Failed to save client name');
        }
        window.dispatchEvent(new CustomEvent('client-name-changed'));
        setSnackbar({
          open: true,
          message: result.message,
          severity: 'success',
        });
        // Refresh config to get updated fleet options
        await fetchConfig();
        await fetchClientName();
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save configuration');
      }
    } catch (error) {
      console.error('Error saving configuration:', error);
      setSnackbar({
        open: true,
        message: error instanceof Error ? error.message : 'Failed to save configuration',
        severity: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = () => {
    fetchConfig();
    fetchClientName();
  };

  if (loading) {
    return (
      <Box>
        <Header />
        <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
            <CircularProgress />
          </Box>
        </Container>
      </Box>
    );
  }

  if (!config) {
    return (
      <Box>
        <Header />
        <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
          <Alert severity="error">
            Configuration not available. Please check if the YAML file is properly configured.
          </Alert>
        </Container>
      </Box>
    );
  }

  return (
    <Box>
      <Header />
      <Container maxWidth="lg" sx={{ mt: 4, mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1" gutterBottom>
            <SettingsIcon sx={{ mr: 2, verticalAlign: 'middle' }} />
            Settings
          </Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              startIcon={<Refresh />}
              onClick={handleRefresh}
              disabled={saving}
            >
              Refresh
            </Button>
            <Button
              variant="contained"
              startIcon={saving ? <CircularProgress size={20} /> : <Save />}
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </Box>
        </Box>

        <Grid container spacing={3}>
          <Grid item xs={12}>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <SettingsIcon color="primary" />
                  <Typography variant="h6">Client name</Typography>
                  <Chip label="Header display" size="small" color="primary" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                  Shown in the app header next to the signed-in user (e.g. ADMIN ( KSA )). Admins only; saved to a file on the server.
                </Typography>
                <TextField
                  fullWidth
                  label="Client name"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="e.g. KSA"
                  inputProps={{ maxLength: 200 }}
                  helperText="Leave empty to hide the client name in the header."
                />
              </AccordionDetails>
            </Accordion>
          </Grid>

          {/* Threshold Settings */}
          <Grid item xs={12}>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Tune color="primary" />
                  <Typography variant="h6">Detection Thresholds</Typography>
                  <Chip label="Confidence Levels" size="small" color="primary" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Grid container spacing={3}>
                  <Grid item xs={12} sm={6} md={4}>
                    <TextField
                      fullWidth
                      label="Seatbelt Confidence Threshold"
                      type="number"
                      value={config.threshold.seatbelt_conf_threshold}
                      onChange={(e) => handleThresholdChange('seatbelt_conf_threshold', parseFloat(e.target.value))}
                      inputProps={{ 
                        min: 0, 
                        max: 1, 
                        step: 0.01 
                      }}
                      helperText="Range: 0.0 - 1.0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <TextField
                      fullWidth
                      label="Phone Confidence Threshold"
                      type="number"
                      value={config.threshold.phone_conf_threshold}
                      onChange={(e) => handleThresholdChange('phone_conf_threshold', parseFloat(e.target.value))}
                      inputProps={{ 
                        min: 0, 
                        max: 1, 
                        step: 0.01 
                      }}
                      helperText="Range: 0.0 - 1.0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <TextField
                      fullWidth
                      label="Smoking Confidence Threshold"
                      type="number"
                      value={config.threshold.smoking_conf_threshold}
                      onChange={(e) => handleThresholdChange('smoking_conf_threshold', parseFloat(e.target.value))}
                      inputProps={{ 
                        min: 0, 
                        max: 1, 
                        step: 0.01 
                      }}
                      helperText="Range: 0.0 - 1.0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <TextField
                      fullWidth
                      label="Fatigue Confidence Threshold"
                      type="number"
                      value={config.threshold.fatigue_conf_threshold}
                      onChange={(e) => handleThresholdChange('fatigue_conf_threshold', parseFloat(e.target.value))}
                      inputProps={{ 
                        min: 0, 
                        max: 1, 
                        step: 0.01 
                      }}
                      helperText="Range: 0.0 - 1.0"
                    />
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <TextField
                      fullWidth
                      label="Distracted Confidence Threshold"
                      type="number"
                      value={config.threshold.distracted_conf_threshold}
                      onChange={(e) => handleThresholdChange('distracted_conf_threshold', parseFloat(e.target.value))}
                      inputProps={{ 
                        min: 0, 
                        max: 1, 
                        step: 0.01 
                      }}
                      helperText="Range: 0.0 - 1.0"
                    />
                  </Grid>
                </Grid>
              </AccordionDetails>
            </Accordion>
          </Grid>

          {/* OCR Settings */}
          <Grid item xs={12}>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Visibility color="primary" />
                  <Typography variant="h6">OCR Settings</Typography>
                  <Chip label="Text Recognition" size="small" color="primary" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Grid container spacing={3}>
                  <Grid item xs={12} sm={6}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config.ocr?.fatigue}
                          onChange={(e) => handleOcrChange('fatigue', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Fatigue GPS Fluctuation"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable OCR(GPS Fluctuation) processing for fatigue detection
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config.ocr?.distraction}
                          onChange={(e) => handleOcrChange('distraction', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Distraction GPS Fluctuation"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable OCR(GPS Fluctuation) processing for distraction detection
                    </Typography>
                  </Grid>
                </Grid>
              </AccordionDetails>
            </Accordion>
          </Grid>

          {/* Data Posting Settings */}
          <Grid item xs={12}>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <CloudUpload color="primary" />
                  <Typography variant="h6">Data Posting Settings</Typography>
                  <Chip label="API Integration" size="small" color="primary" variant="outlined" />
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Grid container spacing={3}>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config['data-posting'].seatbelt}
                          onChange={(e) => handleDataPostingChange('seatbelt', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Seatbelt Data Posting"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable data posting for seatbelt alerts
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config['data-posting'].phone}
                          onChange={(e) => handleDataPostingChange('phone', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Phone Data Posting"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable data posting for phone usage alerts
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config['data-posting'].smoking}
                          onChange={(e) => handleDataPostingChange('smoking', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Smoking Data Posting"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable data posting for smoking alerts
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config['data-posting'].fatigue}
                          onChange={(e) => handleDataPostingChange('fatigue', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Fatigue Data Posting"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable data posting for fatigue alerts
                    </Typography>
                  </Grid>
                  <Grid item xs={12} sm={6} md={4}>
                    <FormControlLabel
                      control={
                        <Switch
                          checked={config['data-posting'].distraction}
                          onChange={(e) => handleDataPostingChange('distraction', e.target.checked)}
                          color="primary"
                        />
                      }
                      label="Distraction Data Posting"
                    />
                    <Typography variant="body2" color="text.secondary" sx={{ ml: 4 }}>
                      Enable data posting for distraction alerts
                    </Typography>
                  </Grid>
                </Grid>
              </AccordionDetails>
            </Accordion>
          </Grid>

          {/* Fleet Management Settings */}
          <Grid item xs={12}>
            <Accordion defaultExpanded>
              <AccordionSummary expandIcon={<ExpandMore />}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <DirectionsCar color="primary" />
                  <Typography variant="h6">Fleet Management</Typography>
                </Box>
              </AccordionSummary>
              <AccordionDetails>
                <Box sx={{ mb: 3 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    Manage fleet options. These options will appear in the fleet dropdown across the application.
                  </Typography>
                  <Box sx={{ display: 'flex', gap: 2, mb: 3, alignItems: 'center' }}>
                    <TextField
                      label="New Fleet Name"
                      value={newFleetName}
                      onChange={(e) => setNewFleetName(e.target.value)}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          handleAddFleet();
                        }
                      }}
                      size="small"
                      sx={{ flexGrow: 1, maxWidth: 300 }}
                      placeholder="Enter fleet name"
                    />
                    <Button
                      variant="contained"
                      startIcon={<Add />}
                      onClick={handleAddFleetClick}
                      disabled={!newFleetName.trim()}
                    >
                      Add Fleet
                    </Button>
                  </Box>
                  <Grid container spacing={2}>
                    {(config.fleets?.[currentPort] || []).map((fleet, index) => (
                      <Grid item xs={12} sm={6} md={4} key={index}>
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            p: 1.5,
                            border: '1px solid',
                            borderColor: 'divider',
                            borderRadius: 1,
                            bgcolor: 'background.paper',
                          }}
                        >
                          <Typography variant="body1">{fleet}</Typography>
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => handleRemoveFleet(fleet)}
                            sx={{ ml: 1 }}
                          >
                            <Delete fontSize="small" />
                          </IconButton>
                        </Box>
                      </Grid>
                    ))}
                    {(!config.fleets?.[currentPort] || config.fleets[currentPort].length === 0) && (
                      <Grid item xs={12}>
                        <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                          No fleets configured. Add a fleet name above to get started.
                        </Typography>
                      </Grid>
                    )}
                  </Grid>

                  {/* New Fleet Names from Alerts Section */}
                  <Box sx={{ mt: 4 }}>
                    <Divider sx={{ mb: 2 }} />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                      <Box>
                        <Typography variant="h6" sx={{ mb: 1 }}>
                          New Fleet Names Found in Alerts
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          Fleet names extracted from previous day's alerts. Click "Add to list" to add them to your fleet list.
                        </Typography>
                      </Box>
                      <Button
                        variant="outlined"
                        startIcon={<Refresh />}
                        onClick={fetchAlertFleetNames}
                        disabled={loadingAlertFleets}
                        size="small"
                      >
                        Refresh
                      </Button>
                    </Box>
                      {loadingAlertFleets ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                          <CircularProgress size={24} />
                        </Box>
                      ) : (
                        <Grid container spacing={2}>
                          {alertFleetNames
                            .filter(fleetName => {
                              const currentFleets = config.fleets?.[currentPort] || [];
                              return !currentFleets.includes(fleetName);
                            })
                            .map((fleetName, index) => (
                              <Grid item xs={12} sm={6} md={4} key={index}>
                                <Box
                                  sx={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    p: 1.5,
                                    border: '1px solid',
                                    borderColor: 'primary.main',
                                    borderRadius: 1,
                                    bgcolor: 'primary.light',
                                  }}
                                >
                                  <Typography variant="body1" sx={{ color: 'primary.contrastText' }}>
                                    {fleetName}
                                  </Typography>
                                  <Button
                                    variant="contained"
                                    size="small"
                                    onClick={(e) => {
                                      e.preventDefault();
                                      handleAddFleet(fleetName);
                                    }}
                                    sx={{ ml: 1 }}
                                  >
                                    Add to list
                                  </Button>
                                </Box>
                              </Grid>
                            ))}
                          {alertFleetNames.filter(fleetName => {
                            const currentFleets = config.fleets?.[currentPort] || [];
                            return !currentFleets.includes(fleetName);
                          }).length === 0 && alertFleetNames.length > 0 && (
                            <Grid item xs={12}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                                All fleet names from alerts are already in your list.
                              </Typography>
                            </Grid>
                          )}
                          {alertFleetNames.length === 0 && !loadingAlertFleets && (
                            <Grid item xs={12}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                                No fleet names found in recent alerts. The cron job runs daily to extract fleet names from alerts.
                              </Typography>
                            </Grid>
                          )}
                        </Grid>
                      )}
                  </Box>
                </Box>
              </AccordionDetails>
            </Accordion>
          </Grid>
        </Grid>
      </Container>

      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
      >
        <Alert
          onClose={() => setSnackbar({ ...snackbar, open: false })}
          severity={snackbar.severity}
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default Settings; 