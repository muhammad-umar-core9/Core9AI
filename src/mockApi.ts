import { Alert } from './types';
import fs from 'fs';
import path from 'path';

const MOCK_ALERTS: Alert[] = [
  {
    id: '1',
    timestamp: '2024-04-09T10:00:00',
    type: 'seatbelt',
    location: 'Camera 1',
    confidence: 0.95,
    status: 'valid',
    imageUrl: '/frames/seatbelt/valid/1744197877.jpeg',
    metadata: {
      cameraId: 'CAM001',
      vehicleId: 'VEH001',
      frameNumber: '1234'
    }
  },
  {
    id: '2',
    timestamp: '2024-04-09T10:05:00',
    type: 'seatbelt',
    location: 'Camera 2',
    confidence: 0.85,
    status: 'invalid',
    imageUrl: '/frames/seatbelt/invalid/1744197877.jpeg',
    metadata: {
      cameraId: 'CAM002',
      vehicleId: 'VEH002',
      frameNumber: '1235'
    }
  },
  {
    id: '3',
    timestamp: '2024-04-09T10:10:00',
    type: 'seatbelt',
    location: 'Camera 3',
    confidence: 0.92,
    status: 'valid',
    imageUrl: '/frames/seatbelt/valid/1744197877.jpeg',
    metadata: {
      cameraId: 'CAM003',
      vehicleId: 'VEH003',
      frameNumber: '1236'
    }
  }
];

export const mockApi = {
  getAlerts: async (): Promise<Alert[]> => {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, 1000));
    return MOCK_ALERTS;
  },

  getAlertById: async (id: string): Promise<Alert | undefined> => {
    await new Promise(resolve => setTimeout(resolve, 500));
    return MOCK_ALERTS.find(alert => alert.id === id);
  },

  getFramesByAlertId: async (alertId: string): Promise<string[]> => {
    await new Promise(resolve => setTimeout(resolve, 500));
    const alert = MOCK_ALERTS.find(a => a.id === alertId);
    if (!alert) return [];

    // Return frames based on alert type and status
    if (alert.type === 'seatbelt') {
      // Use the actual image path without modifying it
      return [alert.imageUrl];
    }
    return [];
  }
};

// Mock API for images
// This file simulates API calls for image data

// Base URL for the API
const API_BASE_URL = 'http://localhost:3001/api';

// Helper function to format date for API
const formatDate = (date: Date | null): string | null => {
  if (!date) return null;
  
  // Format as YYYY-MM-DD HH:MM:SS
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};

// Mock API for images
export const imageApi = {
  // Get all images from a specific folder based on type and status
  getImages: async (type: string, status: string): Promise<string[]> => {
    try {
      const response = await fetch(`${API_BASE_URL}/images?type=${type}&status=${status}`);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error('Error fetching images:', error);
      return [];
    }
  },
  
  // Get images filtered by date range
  getImagesByDateRange: async (
    type: string, 
    status: string, 
    startDate: Date | null, 
    endDate: Date | null
  ): Promise<string[]> => {
    try {
      const formattedStartDate = formatDate(startDate);
      const formattedEndDate = formatDate(endDate);
      
      const url = new URL(`${API_BASE_URL}/images/date-range`);
      url.searchParams.append('type', type);
      url.searchParams.append('status', status);
      
      if (formattedStartDate) {
        url.searchParams.append('startDate', formattedStartDate);
      }
      
      if (formattedEndDate) {
        url.searchParams.append('endDate', formattedEndDate);
      }
      
      const response = await fetch(url.toString());
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error('Error filtering images by date range:', error);
      return [];
    }
  }
};

export const authApi = {
  login: async (username: string, password: string): Promise<{ success: boolean; user?: { username: string; role: 'admin' | 'user' | 'dataTeam' } }> => {
    // Define valid credentials with roles
    const validCredentials = [
      {
        username: 'admin',
        password: 'admin@7122',
        role: 'admin' as const
      },
      {
        username: 'user',
        password: 'user@1271',
        role: 'user' as const
      },
      {
        username: 'sidra',
        password: 'sidra@1901',
        role: 'dataTeam' as const
      }
    ];
    
    const user = validCredentials.find(
      cred => cred.username === username && cred.password === password
    );
    
    if (user) {
      localStorage.setItem('isAuthenticated', 'true');
      localStorage.setItem('userRole', user.role);
      localStorage.setItem('username', user.username);
      return { success: true, user: { username: user.username, role: user.role } };
    }
    return { success: false };
  },
  logout: () => {
    localStorage.removeItem('isAuthenticated');
    localStorage.removeItem('userRole');
    localStorage.removeItem('username');
  },
  isAuthenticated: () => {
    return localStorage.getItem('isAuthenticated') === 'true';
  },
  getUserRole: () => {
    return localStorage.getItem('userRole') as 'admin' | 'user' | 'dataTeam' | null;
  },
  getUsername: () => {
    return localStorage.getItem('username');
  }
}; 