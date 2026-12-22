import { useCallback, useEffect, useState } from 'react';
import { getDeviceTimezoneOffsetMinutes } from '../utils/formatters';

interface UseClockResult {
  timestamp: Date;
  timezoneOffsetMinutes: number;
  isManualTime: boolean;
  setManualTime: (date: Date, tzOffsetMinutes?: number) => void;
  setTimezoneOffsetMinutes: (offsetMinutes: number) => void;
  resetToAutoTime: () => void;
}

export function useClock(): UseClockResult {
  const [timestamp, setTimestamp] = useState<Date>(() => new Date());
  const [timezoneOffsetMinutes, setTimezoneOffsetMinutes] = useState<number>(() =>
    getDeviceTimezoneOffsetMinutes()
  );
  const [isManualTime, setIsManualTime] = useState(false);

  useEffect(() => {
    if (isManualTime) return;
    setTimestamp(new Date());
    const id = window.setInterval(() => {
      setTimestamp(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, [isManualTime]);

  const setManualTime = useCallback((date: Date, nextOffset?: number) => {
    setIsManualTime(true);
    setTimestamp(date);
    if (typeof nextOffset === 'number' && Number.isFinite(nextOffset)) {
      setTimezoneOffsetMinutes(nextOffset);
    }
  }, []);

  const resetToAutoTime = useCallback(() => {
    setIsManualTime(false);
    setTimestamp(new Date());
    setTimezoneOffsetMinutes(getDeviceTimezoneOffsetMinutes());
  }, []);

  return {
    timestamp,
    timezoneOffsetMinutes,
    isManualTime,
    setManualTime,
    setTimezoneOffsetMinutes,
    resetToAutoTime,
  };
}
