import { useEffect, useState } from 'react';
import { today } from './dates';

/** Today's date, kept right when the app stays open past midnight or the laptop wakes up. */
export function useToday() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const check = () => setDay(today());
    const timer = setInterval(check, 30_000);
    window.addEventListener('focus', check);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, []);
  return day;
}
