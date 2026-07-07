import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Container,
  Grid,
  CircularProgress,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  Alert,
  Snackbar,
  CardMedia,
  IconButton,
  Tooltip,
  Pagination,
  FormControlLabel,
  Switch,
  TextField,
} from '@mui/material';
import {
  Person,
  Merge,
  CheckCircle,
  Cancel,
  Refresh,
  NavigateNext,
  NavigateBefore,
  Visibility,
  Close,
  Delete,
  Star,
  StarBorder,
  CloudUpload,
} from '@mui/icons-material';
import Header from './Header';
import { BACKEND_URL } from '../config';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';

interface Driver {
  driverId: string;
  totalImages: number;
  previewImage: string;
  firstImageName: string;
  lastModified: string;
  licenseNumbers?: string[];
  fleetNames?: string[];
  registrationDate?: string;
  hasMerged?: boolean;
}

interface DriversResponse {
  drivers: Driver[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface DriverImage {
  filename: string;
  url: string;
  fullPath: string;
  isDefault?: boolean;
}

interface DriverImagesResponse {
  driverId: string;
  images: DriverImage[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface MergeDialogProps {
  open: boolean;
  onClose: () => void;
  onMerge: (targetDriverId: string, sourceDriverIds: string[]) => void;
  drivers: Driver[];
  selectedDrivers: string[];
}

const MergeDialog: React.FC<MergeDialogProps> = ({
  open,
  onClose,
  onMerge,
  drivers,
  selectedDrivers,
}) => {
  const [targetDriverId, setTargetDriverId] = useState<string>('');
  const [isMerging, setIsMerging] = useState(false);

  const handleMerge = async () => {
    if (!targetDriverId) return;
    
    setIsMerging(true);
    try {
      // Remove the target driver from the source list to avoid deleting it
      const sourceDrivers = selectedDrivers.filter(id => id !== targetDriverId);
      await onMerge(targetDriverId, sourceDrivers);
      setTargetDriverId('');
      onClose();
    } finally {
      setIsMerging(false);
    }
  };

  // Create target options from selected drivers
  // Note: We can only show drivers that are on the current page
  // For drivers selected from other pages, we'll show them as driver IDs only
  const currentPageSelectedDrivers = drivers.filter(driver => selectedDrivers.includes(driver.driverId));
  const otherPageSelectedDrivers = selectedDrivers.filter(id => 
    !drivers.some(driver => driver.driverId === id)
  );
  
  const availableTargets = [
    ...currentPageSelectedDrivers,
    ...otherPageSelectedDrivers.map(id => ({
      driverId: id,
      totalImages: 0, // We don't have this info for other pages
      previewImage: '',
      firstImageName: '',
      lastModified: new Date().toISOString()
    }))
  ];

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Merge Drivers</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Select a target driver to merge the selected drivers into:
        </Typography>
        
        <Box sx={{ mb: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>
            Drivers to merge:
          </Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {selectedDrivers.map((driverId) => (
              <Chip
                key={driverId}
                label={`Driver ${driverId}`}
                color="primary"
                variant="outlined"
              />
            ))}
          </Box>
        </Box>

        <FormControl fullWidth>
          <InputLabel>Target Driver</InputLabel>
          <Select
            value={targetDriverId}
            onChange={(e) => setTargetDriverId(e.target.value)}
            label="Target Driver"
          >
            {availableTargets.map((driver) => (
              <MenuItem key={driver.driverId} value={driver.driverId}>
                Driver {driver.driverId} 
                {driver.totalImages > 0 ? ` (${driver.totalImages} images)` : ''}
              </MenuItem>
            ))}
          </Select>
        </FormControl>

        <Alert severity="warning" sx={{ mt: 2 }}>
          This action will move all images from the selected drivers into the target driver folder and delete the source folders.
        </Alert>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={isMerging}>
          Cancel
        </Button>
        <Button
          onClick={handleMerge}
          disabled={!targetDriverId || isMerging}
          variant="contained"
          color="primary"
          startIcon={isMerging ? <CircularProgress size={20} /> : <Merge />}
        >
          {isMerging ? 'Merging...' : 'Merge'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

interface ViewImagesDialogProps {
  open: boolean;
  onClose: () => void;
  driverId: string;
}

const ViewImagesDialog: React.FC<ViewImagesDialogProps> = ({
  open,
  onClose,
  driverId,
}) => {
  const [images, setImages] = useState<DriverImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalImages, setTotalImages] = useState(0);
  const [pageSize] = useState(30);
  const [deletingImage, setDeletingImage] = useState<string | null>(null);
  const [settingDefault, setSettingDefault] = useState<string | null>(null);
  const [selectedImages, setSelectedImages] = useState<string[]>([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const fetchImages = async (page: number = 1) => {
    if (!driverId) return;
    
    setLoading(true);
    try {
      const response = await fetch(`${BACKEND_URL}/api/drivers/${driverId}/images?page=${page}&pageSize=${pageSize}`);
      if (response.ok) {
        const data: DriverImagesResponse = await response.json();
        setImages(data.images);
        setTotalPages(data.totalPages);
        setTotalImages(data.total);
        setCurrentPage(data.page);
      } else {
        throw new Error('Failed to fetch images');
      }
    } catch (error) {
      console.error('Error fetching images:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && driverId) {
      fetchImages(1);
    }
  }, [open, driverId]);

  const handlePageChange = (event: React.ChangeEvent<unknown>, page: number) => {
    setCurrentPage(page);
    fetchImages(page);
  };

  const handleDeleteImage = async (filename: string) => {
    if (!driverId) return;
    
    setDeletingImage(filename);
    try {
      const response = await fetch(`${BACKEND_URL}/api/drivers/${driverId}/images/${filename}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        // Refresh the current page
        await fetchImages(currentPage);
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Failed to delete image');
      }
    } catch (error) {
      console.error('Error deleting image:', error);
      alert('Failed to delete image: ' + (error instanceof Error ? error.message : 'Unknown error'));
    } finally {
      setDeletingImage(null);
    }
  };

  const toggleImageSelection = (filename: string) => {
    setSelectedImages(prev =>
      prev.includes(filename) ? prev.filter(f => f !== filename) : [...prev, filename]
    );
  };

  const handleDeleteSelected = async () => {
    if (!driverId || selectedImages.length === 0) return;
    if (!window.confirm(`Delete ${selectedImages.length} selected frame(s)?`)) return;
    setBulkDeleting(true);
    try {
      for (const filename of selectedImages) {
        await fetch(`${BACKEND_URL}/api/drivers/${driverId}/images/${filename}`, {
          method: 'DELETE',
        });
      }
      setSelectedImages([]);
      await fetchImages(currentPage);
    } catch (error) {
      console.error('Bulk delete error:', error);
      alert('Failed to delete some images.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleSetDefault = async (filename: string) => {
    if (!driverId) return;
    
    setSettingDefault(filename);
    try {
      const response = await fetch(`${BACKEND_URL}/api/drivers/${driverId}/images/${filename}/set-default`, {
        method: 'POST',
      });

      if (response.ok) {
        // Refresh the current page
        await fetchImages(currentPage);
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Failed to set default image');
      }
    } catch (error) {
      console.error('Error setting default image:', error);
      alert('Failed to set default image: ' + (error instanceof Error ? error.message : 'Unknown error'));
    } finally {
      setSettingDefault(null);
    }
  };

  return (
    <Dialog 
      open={open} 
      onClose={onClose} 
      maxWidth="lg" 
      fullWidth
      PaperProps={{
        sx: { height: '90vh' }
      }}
    >
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h6">
          Driver {driverId} Images ({totalImages} total)
        </Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button
            size="small"
            variant="outlined"
            color="error"
            onClick={handleDeleteSelected}
            disabled={selectedImages.length === 0 || bulkDeleting}
          >
            {bulkDeleting ? 'Deleting…' : `Delete Selected${selectedImages.length ? ` (${selectedImages.length})` : ''}`}
          </Button>
          <Button
            size="small"
            variant="text"
            onClick={() => setSelectedImages([])}
            disabled={selectedImages.length === 0}
          >
            Clear Selection
          </Button>
          <IconButton onClick={onClose}>
            <Close />
          </IconButton>
        </Box>
      </DialogTitle>
      <DialogContent sx={{ p: 0 }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            <CircularProgress />
          </Box>
        ) : images.length === 0 ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
            <Typography variant="h6" color="text.secondary">
              No images found
            </Typography>
          </Box>
        ) : (
          <Box sx={{ p: 2 }}>
            <Grid container spacing={2}>
              {images.map((image) => (
                <Grid item xs={12} sm={6} md={4} lg={4} key={image.filename}>
                  <Card
                    sx={{
                      height: '100%',
                      position: 'relative',
                      border: selectedImages.includes(image.filename) ? 2 : 1,
                      borderColor: selectedImages.includes(image.filename) ? 'primary.main' : 'divider'
                    }}
                    onClick={() => toggleImageSelection(image.filename)}
                  >
                    <CardMedia
                      component="img"
                      height="300"
                      image={`${BACKEND_URL}${image.url}`}
                      alt={image.filename}
                       sx={{ 
                            objectFit: 'contain',
                            backgroundColor: '#f5f5f5',
                            width: '100%',
                            minHeight: '160px'
                          }}
                    />
                    <Box
                      sx={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        backgroundColor: 'rgba(255,255,255,0.9)',
                        borderRadius: 1,
                        px: 1,
                        py: 0.2,
                        fontSize: '12px',
                        border: '1px solid',
                        borderColor: selectedImages.includes(image.filename) ? 'primary.main' : 'divider'
                      }}
                    >
                      {selectedImages.includes(image.filename) ? 'Selected' : 'Select'}
                    </Box>
                    {image.isDefault && (
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 8,
                          right: 8,
                          backgroundColor: 'rgba(255, 193, 7, 0.9)',
                          borderRadius: '50%',
                          p: 0.5,
                        }}
                      >
                        <Star sx={{ color: 'white', fontSize: '1.2rem' }} />
                      </Box>
                    )}
                    <CardContent sx={{ p: 1 }}>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {image.filename}
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 1, mt: 1, justifyContent: 'center' }}>
                        <Button
                          size="small"
                          variant="outlined"
                          color="primary"
                          startIcon={settingDefault === image.filename ? <CircularProgress size={16} /> : (image.isDefault ? <Star /> : <StarBorder />)}
                          onClick={() => handleSetDefault(image.filename)}
                          disabled={settingDefault === image.filename || deletingImage === image.filename}
                          sx={{ minWidth: 'auto', px: 1 }}
                        >
                          {image.isDefault ? 'Default' : 'Set Default'}
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          startIcon={deletingImage === image.filename ? <CircularProgress size={16} /> : <Delete />}
                          onClick={() => {
                            if (window.confirm(`Are you sure you want to delete ${image.filename}?`)) {
                              handleDeleteImage(image.filename);
                            }
                          }}
                          disabled={deletingImage === image.filename || settingDefault === image.filename}
                          sx={{ minWidth: 'auto', px: 1 }}
                        >
                          Delete
                        </Button>
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
            
            {totalPages > 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
                <Pagination
                  count={totalPages}
                  page={currentPage}
                  onChange={handlePageChange}
                  color="primary"
                  size="large"
                  showFirstButton
                  showLastButton
                />
              </Box>
            )}
          </Box>
        )}
      </DialogContent>
    </Dialog>
  );
};

const Drivers: React.FC = () => {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDrivers, setSelectedDrivers] = useState<string[]>([]);
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error';
  }>({ open: false, message: '', severity: 'success' });
  
  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(30);
  const [totalPages, setTotalPages] = useState(1);
  const [totalDrivers, setTotalDrivers] = useState(0);
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [viewImagesDialogOpen, setViewImagesDialogOpen] = useState(false);
  const [selectedDriverForView, setSelectedDriverForView] = useState<string>('');
  const [uploadingDefault, setUploadingDefault] = useState<string | null>(null);

  // Filter state - add driverId filter
  const [licenseNumFilter, setLicenseNumFilter] = useState<string>('');
  const [fleetNameFilter, setFleetNameFilter] = useState<string>('');
  const [registrationDateFilter, setRegistrationDateFilter] = useState<string>('');
  const [hasMergedFilter, setHasMergedFilter] = useState<string>('');
  const [driverIdFilter, setDriverIdFilter] = useState<string>('');

  const fetchDrivers = async (page: number = currentPage, size: number = pageSize) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('pageSize', String(size));
      if (licenseNumFilter.trim()) params.set('license_num', licenseNumFilter.trim());
      if (fleetNameFilter.trim()) params.set('fleet_name', fleetNameFilter.trim());
      if (registrationDateFilter.trim()) params.set('registration_date', registrationDateFilter.trim());
      if (hasMergedFilter.trim()) params.set('has_merged', hasMergedFilter=='all'? '' : hasMergedFilter.trim());
      if (driverIdFilter.trim()) params.set('driver_id', driverIdFilter.trim());

      const response = await fetch(`${BACKEND_URL}/api/drivers?${params.toString()}`);
      if (response.ok) {
        const data: DriversResponse = await response.json();
        setDrivers(data.drivers);
        setTotalPages(data.totalPages);
        setTotalDrivers(data.total);
        // Preserve current page and pageSize; do not override from server response
      } else {
        throw new Error('Failed to fetch drivers');
      }
    } catch (error) {
      console.error('Error fetching drivers:', error);
      setSnackbar({
        open: true,
        message: 'Failed to fetch drivers',
        severity: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrivers();
  }, [currentPage, pageSize, licenseNumFilter, fleetNameFilter, registrationDateFilter, hasMergedFilter, driverIdFilter]);

  const handlePageChange = (event: React.ChangeEvent<unknown>, page: number) => {
    setCurrentPage(page);
    fetchDrivers(page, pageSize);
  };

  const handleRefresh = () => {
    fetchDrivers(currentPage, pageSize);
  };

  const applyFilters = () => {
    setCurrentPage(1);
    fetchDrivers(1, pageSize);
  };

  const clearFilters = () => {
    setLicenseNumFilter('');
    setFleetNameFilter('');
    setRegistrationDateFilter('');
    setHasMergedFilter('');
    setDriverIdFilter('');
    setCurrentPage(1);
    fetchDrivers(1, pageSize);
  };

  const handleDriverSelect = (driverId: string) => {
    setSelectedDrivers(prev =>
      prev.includes(driverId)
        ? prev.filter(id => id !== driverId)
        : [...prev, driverId]
    );
  };

  const handleMerge = async (targetDriverId: string, sourceDriverIds: string[]) => {
    try {
      // Preserve current scroll position before merge refresh
      const currentScrollPosition = window.pageYOffset || document.documentElement.scrollTop;
      const response = await fetch(`${BACKEND_URL}/api/drivers/merge`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          targetDriverId,
          sourceDriverIds,
        }),
      });

      if (response.ok) {
        const result = await response.json();
        setSnackbar({
          open: true,
          message: result.message,
          severity: 'success',
        });
        setSelectedDrivers([]);
        // Refresh the list while keeping the same page, then restore scroll position
        await fetchDrivers(currentPage, pageSize);
        setTimeout(() => {
          window.scrollTo({
            top: currentScrollPosition,
            behavior: 'smooth'
          });
        }, 100);
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Merge failed');
      }
    } catch (error) {
      console.error('Error merging drivers:', error);
      setSnackbar({
        open: true,
        message: error instanceof Error ? error.message : 'Merge failed',
        severity: 'error',
      });
    }
  };

  const handleSelectAll = () => {
    const currentPageDriverIds = drivers.map(d => d.driverId);
    const allSelected = currentPageDriverIds.every(id => selectedDrivers.includes(id));
    
    if (allSelected) {
      // Deselect all current page drivers
      setSelectedDrivers(prev => prev.filter(id => !currentPageDriverIds.includes(id)));
    } else {
      // Select all current page drivers (add to existing selection)
      setSelectedDrivers(prev => {
        const newSelection = [...prev];
        currentPageDriverIds.forEach(id => {
          if (!newSelection.includes(id)) {
            newSelection.push(id);
          }
        });
        return newSelection;
      });
    }
  };

  const handleSelectAllGlobal = () => {
    if (selectedDrivers.length === totalDrivers) {
      setSelectedDrivers([]);
    } else {
      // This would require fetching all driver IDs, which might be expensive
      // For now, we'll just select all visible drivers
      const currentPageDriverIds = drivers.map(d => d.driverId);
      setSelectedDrivers(prev => {
        const newSelection = [...prev];
        currentPageDriverIds.forEach(id => {
          if (!newSelection.includes(id)) {
            newSelection.push(id);
          }
        });
        return newSelection;
      });
    }
  };

  const handleViewImages = (driverId: string) => {
    setSelectedDriverForView(driverId);
    setViewImagesDialogOpen(true);
  };

  const handleUploadDefault = async (driverId: string, file: File) => {
    setUploadingDefault(driverId);
    try {
      const formData = new FormData();
      formData.append('image', file);

      const response = await fetch(`${BACKEND_URL}/api/drivers/${driverId}/upload-default`, {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const result = await response.json();
        setSnackbar({
          open: true,
          message: result.message,
          severity: 'success',
        });
        // Refresh the drivers list to show updated preview
        await fetchDrivers(currentPage, pageSize);
      } else {
        const error = await response.json();
        throw new Error(error.error || 'Failed to upload default image');
      }
    } catch (error) {
      console.error('Error uploading default image:', error);
      setSnackbar({
        open: true,
        message: error instanceof Error ? error.message : 'Failed to upload default image',
        severity: 'error',
      });
    } finally {
      setUploadingDefault(null);
    }
  };

  const handleFileSelect = (driverId: string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // Validate file type
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/bmp'];
      if (!allowedTypes.includes(file.type)) {
        setSnackbar({
          open: true,
          message: 'Invalid file type. Please select an image file.',
          severity: 'error',
        });
        return;
      }
      
      // Validate file size (max 10MB)
      if (file.size > 10 * 1024 * 1024) {
        setSnackbar({
          open: true,
          message: 'File size too large. Please select an image smaller than 10MB.',
          severity: 'error',
        });
        return;
      }

      handleUploadDefault(driverId, file);
    }
    // Reset the input value so the same file can be selected again
    event.target.value = '';
  };

  return (
    <Box>
      <Header />
      <Container maxWidth="xl" sx={{ mt: 4, mb: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1" gutterBottom>
            Driver Management
          </Typography>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center' }}>
            <Button
              variant="outlined"
              startIcon={<Refresh />}
              onClick={handleRefresh}
              disabled={loading}
            >
              Refresh
            </Button>
            {selectedDrivers.length > 0 && (
              <>
                <Typography variant="body2" color="text.secondary">
                  {selectedDrivers.length} driver(s) selected across all pages
                </Typography>
                <Button
                  variant="contained"
                  startIcon={<Merge />}
                  onClick={() => setMergeDialogOpen(true)}
                  disabled={selectedDrivers.length < 2}
                >
                  Merge Selected
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => setSelectedDrivers([])}
                >
                  Clear Selection
                </Button>
              </>
            )}
          </Box>
        </Box>

        <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', mb: 2, flexWrap: 'wrap' }}>
          <TextField
            size="small"
            label="Driver ID(s)"
            placeholder="e.g., 12345,67890"
            value={driverIdFilter}
            onChange={(e) => setDriverIdFilter(e.target.value)}
            sx={{ minWidth: 200 }}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            size="small"
            label="License Number(s)"
            placeholder="e.g., R-596,J-471"
            value={licenseNumFilter}
            onChange={(e) => setLicenseNumFilter(e.target.value)}
            sx={{ minWidth: 260 }}
            InputLabelProps={{ shrink: true }}
          />
          <TextField
            size="small"
            label="Fleet Name(s)"
            placeholder="e.g., Riyadh,Jeddah"
            value={fleetNameFilter}
            onChange={(e) => setFleetNameFilter(e.target.value)}
            sx={{ minWidth: 260 }}
            InputLabelProps={{ shrink: true }}
          />
          <LocalizationProvider dateAdapter={AdapterDateFns}>
            <DatePicker
              label="Registration Date"
              value={registrationDateFilter ? new Date(registrationDateFilter) : null}
              onChange={(newValue) => {
                if (newValue) {
                  const year = newValue.getFullYear();
                  const month = String(newValue.getMonth() + 1).padStart(2, '0');
                  const day = String(newValue.getDate()).padStart(2, '0');
                  setRegistrationDateFilter(`${year}-${month}-${day}`);
                } else {
                  setRegistrationDateFilter('');
                }
              }}
              format="dd/MM/yyyy"
              slotProps={{
                textField: {
                  size: 'small',
                  sx: { minWidth: 200 },
                  InputLabelProps: { shrink: true }
                }
              }}
            />
          </LocalizationProvider>
          <FormControl size="small" sx={{ minWidth: 150 }}>
            <InputLabel id="merged-status-label">Merged Status</InputLabel>
            <Select
              labelId="merged-status-label"
              value={hasMergedFilter}
              onChange={(e) => setHasMergedFilter(e.target.value)}
              label="Merged Status"
              displayEmpty
              sx={{
                '& .MuiSelect-select': {
                  paddingTop: '8px',
                  paddingBottom: '8px'
                }
              }}
            >
              <MenuItem value="all">
                All
              </MenuItem>
              <MenuItem value="true">Has Merged</MenuItem>
              <MenuItem value="false">No Merges</MenuItem>
            </Select>
          </FormControl>
          <Button variant="contained" onClick={applyFilters} disabled={loading}>Apply Filters</Button>
          <Button variant="text" onClick={clearFilters} disabled={loading}>Clear</Button>
          <Typography variant="caption" color="text.secondary">
            Tip: Enter comma-separated values in the Driver ID, License and Fleet fields (e.g., 12345,67890)
          </Typography>
        </Box>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
            <CircularProgress />
          </Box>
        ) : drivers.length === 0 ? (
          <Box sx={{ textAlign: 'center', mt: 4 }}>
            <Person sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
            <Typography variant="h6" color="text.secondary">
              No drivers found
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Make sure the DRIVER_PATH is configured correctly
            </Typography>
          </Box>
        ) : (
          <>
            <Box sx={{ mb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            
              <Typography variant="body2" color="text.secondary">
                Page {currentPage} of {totalPages} • {totalDrivers} total drivers
              </Typography>
            </Box>
            
            <Grid container spacing={3}>
              {drivers.map((driver) => (
                <Grid item xs={12} sm={6} md={4} lg={3} key={driver.driverId}>
                  <Card
                    sx={{
                      height: '100%',
                      display: 'flex',
                      flexDirection: 'column',
                      cursor: 'pointer',
                      border: selectedDrivers.includes(driver.driverId) ? 2 : 1,
                      borderColor: selectedDrivers.includes(driver.driverId) ? 'primary.main' : 'divider',
                      '&:hover': {
                        boxShadow: 4,
                      },
                    }}
                    onClick={() => handleDriverSelect(driver.driverId)}
                  >
                    <CardMedia
                      component="img"
                      height="200"
                      width="100%"
                      image={`${BACKEND_URL}${driver.previewImage}`}
                      alt={`Driver ${driver.driverId}`}
                     sx={{ 
                            objectFit: 'contain',
                            backgroundColor: '#f5f5f5',
                            width: '100%',
                            minHeight: '160px'
                          }}
                    />
                    <CardContent sx={{ flexGrow: 1 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography variant="h6" component="h2">
                          Driver {driver.driverId}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {driver.hasMerged && (
                            <Chip
                              label="Merged"
                              size="small"
                              color="secondary"
                              variant="filled"
                              sx={{ fontSize: '0.7rem', height: '20px' }}
                            />
                          )}
                          {selectedDrivers.includes(driver.driverId) && (
                            <CheckCircle color="primary" />
                          )}
                        </Box>
                      </Box>
                      {selectedDrivers.includes(driver.driverId) && (
                        <Chip
                          label="Selected"
                          size="small"
                          color="primary"
                          variant="outlined"
                          sx={{ mb: 1 }}
                        />
                      )}
                      <Typography variant="body2" color="text.secondary">
                        {driver.totalImages} image{driver.totalImages !== 1 ? 's' : ''}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Last modified: {new Date(driver.lastModified).toLocaleDateString()}
                      </Typography>

                      {(driver.licenseNumbers && driver.licenseNumbers.length > 0) && (
                        <Box sx={{ mt: 1 }}>
                          <Typography variant="body2" color="text.secondary">
                            License: {driver.licenseNumbers.join(', ')}
                          </Typography>
                        </Box>
                      )}
                      {(driver.fleetNames && driver.fleetNames.length > 0) && (
                        <Box sx={{ mt: 0.5 }}>
                          <Typography variant="body2" color="text.secondary">
                            Fleet: {driver.fleetNames.join(', ')}
                          </Typography>
                        </Box>
                      )}
                      {driver.registrationDate && (
                        <Box sx={{ mt: 0.5 }}>
                          <Typography variant="body2" color="text.secondary">
                            Registered: {driver.registrationDate}
                          </Typography>
                        </Box>
                      )}
                      
                      <Box sx={{ mt: 2, display: 'flex', justifyContent: 'center', gap: 1 }}>
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={<Visibility />}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleViewImages(driver.driverId);
                          }}
                          sx={{ minWidth: '80px' }}
                        >
                          View
                        </Button>
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          id={`upload-${driver.driverId}`}
                          onChange={(e) => handleFileSelect(driver.driverId, e)}
                        />
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={uploadingDefault === driver.driverId ? <CircularProgress size={16} /> : <CloudUpload />}
                          onClick={(e) => {
                            e.stopPropagation();
                            document.getElementById(`upload-${driver.driverId}`)?.click();
                          }}
                          disabled={uploadingDefault === driver.driverId}
                          sx={{ minWidth: '80px' }}
                        >
                          Upload
                        </Button>
                      </Box>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>
            
            {/* Pagination */}
            {totalPages > 1 && (
              <Box sx={{ display: 'flex', justifyContent: 'center', mt: 4 }}>
                <Pagination
                  count={totalPages}
                  page={currentPage}
                  onChange={handlePageChange}
                  color="primary"
                  size="large"
                  showFirstButton
                  showLastButton
                />
              </Box>
            )}
          </>
        )}
      </Container>

      <MergeDialog
        open={mergeDialogOpen}
        onClose={() => setMergeDialogOpen(false)}
        onMerge={handleMerge}
        drivers={drivers}
        selectedDrivers={selectedDrivers}
      />

      <ViewImagesDialog
        open={viewImagesDialogOpen}
        onClose={() => setViewImagesDialogOpen(false)}
        driverId={selectedDriverForView}
      />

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

export default Drivers; 