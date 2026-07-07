# Alert Monitor Application

This application displays and filters images from your Documents folder.

## Project Structure

The project is split into two separate parts:

1. **Frontend**: React application in the root directory
2. **Backend**: Express server in the `backend` directory

## Setup Instructions

### 1. Directory Structure for Images

Create the following directory structure for your images in your Documents folder:

```
~/Documents/
└── frames/
    ├── seatbelt/
    │   ├── valid/
    │   │   └── [image files]
    │   └── invalid/
    │       └── [image files]
    └── phone/
        ├── valid/
        │   └── [image files]
        └── invalid/
            └── [image files]
```

### 2. Backend Setup

```bash
# Navigate to the backend directory
cd backend

# Install dependencies
npm install

# Start the server
npm run dev
```

The backend server will run on port 3001 and serve images from your Documents/frames directory.

### 3. Frontend Setup

```bash
# In a separate terminal, from the root directory
npm install

# Start the React application
npm start
```

The frontend will run on port 3000.

## How It Works

1. The Express server (`backend/server.js`) serves images from your Documents/frames directory
2. The React application fetches image paths from the server
3. Images are displayed in a grid with filtering options by type, status, and date range

## Troubleshooting

- If images don't load, check that:
  - The directory structure is correct in your Documents folder
  - Image filenames contain timestamps (e.g., `1744197877.jpeg`)
  - The backend server is running on port 3001
  - CORS is properly configured
