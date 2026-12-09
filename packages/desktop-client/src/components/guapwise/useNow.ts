import { useEffect, useState } from 'react';

/**
 * The current time, refreshed now and then so a screen left open keeps
 * saying the right thing ("in 12 days" turns into "in 11 days").
 */
export function useNow(refreshMs = 60 * 1000) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), refreshMs);
    return () => clearInterval(timer);
  }, [refreshMs]);

  return now;
}
