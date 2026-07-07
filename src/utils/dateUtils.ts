import { format, subDays } from 'date-fns';

export interface DateRange {
  startDate: string;
  endDate: string;
  startTime?: string;
  endTime?: string;
}

export const getStoredDateRange = (): DateRange => {
  const stored = localStorage.getItem('dateRange');
  if (stored) {
    return JSON.parse(stored);
  }
  return {
    startDate: format(subDays(new Date(), 7), 'yyyy-MM-dd'),
    endDate: format(new Date(), 'yyyy-MM-dd'),
    startTime: '00:00',
    endTime: '23:59'
  };
};

export const setStoredDateRange = (dateRange: DateRange) => {
  localStorage.setItem('dateRange', JSON.stringify(dateRange));
}; 