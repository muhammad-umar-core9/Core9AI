import React, { useState, useEffect, useCallback } from 'react';
import { 
  AppBar, 
  Toolbar, 
  Typography, 
  IconButton, 
  Menu, 
  MenuItem, 
  Box,
  Avatar,
  Button,
  useMediaQuery,
  useTheme
} from '@mui/material';
import { useNavigate, useLocation } from 'react-router-dom';
import AccountCircleIcon from '@mui/icons-material/AccountCircle';
import LogoutIcon from '@mui/icons-material/Logout';
import TerminalIcon from '@mui/icons-material/Terminal';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PersonIcon from '@mui/icons-material/Person';
import SettingsIcon from '@mui/icons-material/Settings';
import TableChartIcon from '@mui/icons-material/TableChart';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import { authApi } from '../mockApi';
import { BACKEND_URL } from '../config';

interface NavItem {
  label: string;
  path: string;
  icon?: React.ReactNode;
  adminOnly?: boolean;
}

const Header: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const isTablet = useMediaQuery(theme.breakpoints.down('lg'));
  
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [moreMenuAnchorEl, setMoreMenuAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);
  const moreMenuOpen = Boolean(moreMenuAnchorEl);
  const userRole = authApi.getUserRole();
  const username = authApi.getUsername();
  const [clientName, setClientName] = useState<string>('');

  const loadClientName = useCallback(async () => {
    try {
      const response = await fetch(`${BACKEND_URL}/api/client-name`);
      if (response.ok) {
        const data = await response.json();
        setClientName(typeof data.clientName === 'string' ? data.clientName : '');
      }
    } catch {
      // keep previous / empty
    }
  }, []);

  useEffect(() => {
    loadClientName();
    const onClientNameChanged = () => loadClientName();
    window.addEventListener('client-name-changed', onClientNameChanged);
    return () => window.removeEventListener('client-name-changed', onClientNameChanged);
  }, [loadClientName]);

  const allNavItems: NavItem[] = [
    { label: 'Logs', path: '/logs' },
    { label: 'Summary', path: '/summary' },
    { label: 'Reports', path: '/reports' },
    { label: 'Manual Posting', path: '/excel-viewer', icon: <TableChartIcon /> },
    { label: 'Accuracy Reports', path: '/accuracy-reports' },
    { label: 'Command Prompt', path: '/command-prompt', icon: <TerminalIcon /> ,adminOnly: true },
    { label: 'Documentation', path: '/documentation', icon: <MenuBookIcon /> ,adminOnly: true },
    { label: 'Settings', path: '/settings', icon: <SettingsIcon />, adminOnly: true },
    // { label: 'Drivers', path: '/drivers', icon: <PersonIcon /> }
  ];

  // Filter items based on user role
  const visibleNavItems = allNavItems.filter((item) => {
    if (userRole === 'dataTeam') {
      return item.path === '/accuracy-reports';
    }
    return !item.adminOnly || userRole === 'admin';
  });

  // On mobile: show only first 2 items, rest in "More" menu
  // On tablet: show first 4 items, rest in "More" menu
  // On desktop: show all items
  const getVisibleItems = () => {
    if (isMobile) {
      return visibleNavItems.slice(0, 2);
    } else if (isTablet) {
      return visibleNavItems.slice(0, 4);
    }
    return visibleNavItems;
  };

  const getMoreMenuItems = () => {
    const visibleCount = isMobile ? 2 : isTablet ? 4 : visibleNavItems.length;
    return visibleNavItems.slice(visibleCount);
  };

  const visibleItems = getVisibleItems();
  const moreMenuItems = getMoreMenuItems();

  const handleMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleMoreMenu = (event: React.MouseEvent<HTMLElement>) => {
    setMoreMenuAnchorEl(event.currentTarget);
  };

  const handleMoreMenuClose = () => {
    setMoreMenuAnchorEl(null);
  };

  const handleLogout = () => {
    authApi.logout();
    handleClose();
    navigate('/login');
  };

  const handleNavigation = (path: string) => {
    navigate(path);
    handleMoreMenuClose();
  };

  const isActive = (path: string) => {
    return location.pathname === path;
  };

  return (
    <AppBar position="static" sx={{ backgroundColor: '#1976d2' }}>
      <Toolbar sx={{ flexWrap: { xs: 'wrap', md: 'nowrap' } }}>
        <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', minWidth: 0 }}>
          <Typography 
            variant="h6" 
            component="div" 
            sx={{ 
              fontWeight: 'bold',
              cursor: 'pointer',
              fontSize: { xs: '1rem', sm: '1.25rem' },
              whiteSpace: 'nowrap'
            }}
            onClick={() => navigate(userRole === 'dataTeam' ? '/accuracy-reports' : '/dashboard')}
          >
            Alert Monitor
          </Typography>
          <Box 
            sx={{ 
              display: 'flex', 
              gap: { xs: 0.5, sm: 1, md: 2 }, 
              ml: { xs: 1, sm: 2, md: 4 },
              flexWrap: 'nowrap',
              overflow: 'hidden'
            }}
          >
            {visibleItems.map((item) => (
              <Button
                key={item.path}
                color="inherit"
                onClick={() => navigate(item.path)}
                startIcon={item.icon}
                sx={{
                  fontWeight: isActive(item.path) ? 'bold' : 'normal',
                  borderBottom: isActive(item.path) ? '2px solid white' : 'none',
                  fontSize: { xs: '0.75rem', sm: '0.875rem' },
                  px: { xs: 1, sm: 1.5 },
                  whiteSpace: 'nowrap',
                  minWidth: 'auto'
                }}
              >
                {item.label}
              </Button>
            ))}
            
            {moreMenuItems.length > 0 && (
              <>
                <Button
                  color="inherit"
                  onClick={handleMoreMenu}
                  startIcon={<MoreVertIcon />}
                  sx={{
                    fontWeight: moreMenuItems.some(item => isActive(item.path)) ? 'bold' : 'normal',
                    borderBottom: moreMenuItems.some(item => isActive(item.path)) ? '2px solid white' : 'none',
                    fontSize: { xs: '0.75rem', sm: '0.875rem' },
                    px: { xs: 1, sm: 1.5 },
                    whiteSpace: 'nowrap',
                    minWidth: 'auto'
                  }}
                >
                  More
                </Button>
                <Menu
                  anchorEl={moreMenuAnchorEl}
                  open={moreMenuOpen}
                  onClose={handleMoreMenuClose}
                  anchorOrigin={{
                    vertical: 'bottom',
                    horizontal: 'right',
                  }}
                  transformOrigin={{
                    vertical: 'top',
                    horizontal: 'right',
                  }}
                >
                  {moreMenuItems.map((item) => (
                    <MenuItem
                      key={item.path}
                      onClick={() => handleNavigation(item.path)}
                      selected={isActive(item.path)}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {item.icon}
                        {item.label}
                      </Box>
                    </MenuItem>
                  ))}
                </Menu>
              </>
            )}
          </Box>
        </Box>
        
        <Box 
          sx={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: 1,
            ml: { xs: 1, sm: 2 },
            flexShrink: 0
          }}
        >
          <Typography 
            variant="body2" 
            sx={{ 
              color: 'white',
              display: { xs: 'none', sm: 'block' },
              whiteSpace: 'nowrap'
            }}
          >
            {username?.toUpperCase()}
            {clientName ? ` ( ${clientName.toUpperCase()} )` : ''}
          </Typography>
          <IconButton
            size="large"
            aria-label="account of current user"
            aria-controls="menu-appbar"
            aria-haspopup="true"
            onClick={handleMenu}
            color="inherit"
            sx={{ p: { xs: 0.5, sm: 1 } }}
          >
            <AccountCircleIcon />
          </IconButton>
        </Box>
        
        <Menu
          id="menu-appbar"
          anchorEl={anchorEl}
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'right',
          }}
          keepMounted
          transformOrigin={{
            vertical: 'top',
            horizontal: 'right',
          }}
          open={open}
          onClose={handleClose}
        >
          <MenuItem onClick={handleLogout}>
            <LogoutIcon fontSize="small" sx={{ mr: 1 }} />
            Logout
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
};

export default Header; 