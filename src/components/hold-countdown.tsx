'use client';
import { useEffect, useState } from 'react';
import { remainingHoldSeconds } from '@/lib/booking-state';

export function HoldCountdown({
  expiresAt,
  serverTime,
  active,
}: {
  expiresAt: string;
  serverTime: string;
  active: boolean;
}) {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    const offset = Date.parse(serverTime) - Date.now();
    const tick = () =>
      setRemaining(active ? remainingHoldSeconds(expiresAt, Date.now() + offset) : 0);
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, serverTime, active]);
  return (
    <p>
      Thời gian giữ ghế còn lại{' '}
      <strong data-testid="payment-countdown">
        {String(Math.floor(remaining / 60)).padStart(2, '0')}:
        {String(remaining % 60).padStart(2, '0')}
      </strong>
    </p>
  );
}
