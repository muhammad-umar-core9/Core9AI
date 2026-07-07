import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { ThemeProvider, createTheme, CssBaseline, AppBar, Toolbar, Box, Typography, Button, IconButton, Menu, MenuItem } from '@mui/material';
import { AccountCircle as AccountCircleIcon, Logout as LogoutIcon, Settings as SettingsIcon, MenuBook as MenuBookIcon, Terminal as TerminalIcon } from '@mui/icons-material';
import Login from './components/Login';
import Dashboard from './components/Dashboard';
import AlertDetails from './components/AlertDetails';
import Logs from './components/Logs';
import Reports from './components/Reports';
import Drivers from './components/Drivers';
import Settings from './components/Settings';
import CommandPrompt from './pages/CommandPrompt';
import Documentation from './pages/Documentation';
import { authApi } from './mockApi';
import ExcelViewer from './components/ExcelViewer';
import AccuracyReports from './components/AccuracyReports';

const theme = createTheme({
  palette: {
    primary: {
      main: '#1976d2',
    },
    secondary: {
      main: '#dc004e',
    },
  },
  typography: {
    fontFamily: '"Roboto", "Helvetica", "Arial", sans-serif',
  },
  components: {
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 12,
          boxShadow: '0 4px 6px rgba(0, 0, 0, 0.1)',
        },
      },
    },
  },
});

const PrivateRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = authApi.isAuthenticated();
  const userRole = authApi.getUserRole();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (userRole === 'dataTeam') {
    return <Navigate to="/accuracy-reports" replace />;
  }
  return <>{children}</>;
};

const AccuracyReportsRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = authApi.isAuthenticated();
  const userRole = authApi.getUserRole();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (userRole !== 'admin' && userRole !== 'user' && userRole !== 'dataTeam') {
    return <Navigate to="/dashboard" replace />;
  }
  return <>{children}</>;
};

const RootRedirect: React.FC = () => {
  if (!authApi.isAuthenticated()) {
    return <Navigate to="/login" replace />;
  }
  if (authApi.getUserRole() === 'dataTeam') {
    return <Navigate to="/accuracy-reports" replace />;
  }
  return <Navigate to="/dashboard" replace />;
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isAuthenticated = authApi.isAuthenticated();
  const userRole = authApi.getUserRole();
  
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  
  if (userRole !== 'admin') {
    return <Navigate to="/dashboard" replace />;
  }
  
  return <>{children}</>;
};

function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Router>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<Login />} />
          <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/alerts/:type" element={<PrivateRoute><AlertDetails /></PrivateRoute>} />
          <Route path="/logs" element={<PrivateRoute><Logs /></PrivateRoute>} />
          <Route path="/reports" element={<PrivateRoute><Reports /></PrivateRoute>} />
          <Route path="/drivers" element={<PrivateRoute><Drivers /></PrivateRoute>} />
          <Route path="/settings" element={<AdminRoute><Settings /></AdminRoute>} />
          <Route path="/summary" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/command-prompt" element={<PrivateRoute><CommandPrompt /></PrivateRoute>} />
          <Route path="/documentation" element={<PrivateRoute><Documentation /></PrivateRoute>} />
          <Route path="/excel-viewer" element={<PrivateRoute><ExcelViewer /></PrivateRoute>} />
          <Route path="/accuracy-reports" element={<AccuracyReportsRoute><AccuracyReports /></AccuracyReportsRoute>} />
        </Routes>
      </Router>
    </ThemeProvider>
  );
}

export default App;
