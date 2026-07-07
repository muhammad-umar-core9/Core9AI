export const BACKEND_URL = 'http://localhost:3001'; 
//export const BACKEND_URL = 'http://35.223.150.84:3001';
//export const BACKEND_URL = 'http://205.164.130.170:3001';


// Extract port from BACKEND_URL
const getPort = (): string => {
  try {
    const url = new URL(BACKEND_URL);
    // If port is explicitly specified, use it
    if (url.port) {
      return url.port;
    }
    // Otherwise, infer from protocol
    return url.protocol === 'https:' ? '443' : '80';
  } catch (error) {
    console.error('Error parsing BACKEND_URL:', error);
    // Default to 3001 if URL parsing fails
    return '3001';
  }
};

// Fleet options based on port - now fetched dynamically from API
let fleetOptionsCache: string[] | null = null;
let fleetOptionsPromise: Promise<string[]> | null = null;

export const getFleetOptions = async (): Promise<string[]> => {
  // Return cached value if available
  if (fleetOptionsCache !== null) {
    return fleetOptionsCache;
  }
  
  // If a request is already in progress, return that promise
  if (fleetOptionsPromise) {
    return fleetOptionsPromise;
  }
  
  // Create new request
  fleetOptionsPromise = fetch(`${BACKEND_URL}/api/fleet-options`)
    .then(response => {
      if (!response.ok) {
        throw new Error('Failed to fetch fleet options');
      }
      return response.json();
    })
    .then(data => {
      const fleets = data.fleets || [];
      fleetOptionsCache = fleets;
      return fleets;
    })
    .catch(error => {
      console.error('Error fetching fleet options:', error);
      // Fallback to default values based on port
      const port = getPort();
      let fallbackFleets: string[] = [];
      switch (port) {
        case '3001': // KSA
          fallbackFleets = ['Bahrain', 'Dammam', 'Jeddah_Tamer','Jeddah_Nestle', 'Madina_Nestle','Madina_Tamer', 'Riyadh', 'Tabuk', 'Tamer'];
          break;
        case '4001': // UAE
          fallbackFleets = ['Abu_Dhabi', 'Sharjah', 'Dubai'];
          break;
        case '5001': // PAK
          fallbackFleets = [
            'Walls-Pool', 'Walls-CC', 'Unilever', 'S_Indus_Logistics', 'S_Celerity_RYK',
            'S_Celerity_KHI', 'S_Celerity_FSD', 'S_BSL_RYK', 'S_BSL_KHI', 'S_BSL_HYD',
            'POC', 'PC_UPFL', 'PC_RYKMSU', 'PC_MUXMSU', 'PC_LHRMSU', 'PC_ISBMSU',
            'PC_HYDMSU', 'PC_HO', 'PC_FSDMSU', 'P_Leeds', 'P_FaisalGoods', 'P_Celerity',
            'P_BSL_Local_RYK', 'P_BSL_Local_KHI', 'P_BSL_LH', 'P_BSL_1122', 'P_BSGT',
            'Magnum_Secondary', 'Emirates_ESCS', 'Emirates Logistics', 'Allied_Islamabad', 'Allied'
          ];
          break;
        default:
          fallbackFleets = [];
      }
      fleetOptionsCache = fallbackFleets;
      return fallbackFleets;
    })
    .finally(() => {
      fleetOptionsPromise = null;
    });
  
  return fleetOptionsPromise;
};

// Synchronous version for backward compatibility (returns empty array initially, will be populated async)
export const getFleetOptionsSync = (): string[] => {
  return fleetOptionsCache || [];
};

// Function to clear cache (useful after updating fleets in settings)
export const clearFleetOptionsCache = () => {
  fleetOptionsCache = null;
  fleetOptionsPromise = null;
};  
