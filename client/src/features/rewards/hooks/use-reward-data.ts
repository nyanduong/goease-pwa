import { useEffect, useState } from 'react';
export function useRewardData<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setError('');
    load(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setData(null);
          setError('Chưa tải được dữ liệu.');
        }
      });
    return () => controller.abort();
  }, [load, attempt]);
  return { data, error, retry: () => setAttempt((n) => n + 1) };
}
