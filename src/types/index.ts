export interface User {
  username: string;
  password: string;
}

export interface Alert {
  id: string;
  type: 'seatbelt' | 'snoring' | 'distraction' | 'fatigue' | 'smoking' | 'phone';
  status: 'valid' | 'invalid';
  timestamp: string;
  imageUrl: string;
  location: string;
  confidence: number;
  metadata: {
    cameraId: string;
    vehicleId: string;
    frameNumber: string;
  };
}

export interface AlertFilters {
  status: 'valid' | 'invalid' | 'all';
  dateRange: {
    start: Date | null;
    end: Date | null;
  };
} 