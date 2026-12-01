'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client';
export function useResource<T>(url: string | null, interval = 0) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    if (!url) return;
    try {
      setData(await api<T>(url));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Có lỗi xảy ra.');
    } finally {
      setLoading(false);
    }
  }, [url]);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setLoading(true);
    setData(null);
    if (!url) {
      setLoading(false);
      return;
    }
    const run = async () => {
      try {
        const v = await api<T>(url);
        if (active) {
          setData(v);
          setError('');
        }
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Có lỗi xảy ra.');
      } finally {
        if (active) setLoading(false);
        // Schedule after completion so slow responses cannot pile up concurrent polls.
        if (active && interval) timer = setTimeout(run, interval);
      }
    };
    void run();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [url, interval]);
  return { data, error, loading, refresh };
}
