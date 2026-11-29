import { useEffect, useState } from 'react';
import type { DiscoveryMetadata } from '@goease/contracts';
import { fetchDiscoveryMetadata } from '../api/discovery-api';

type MetadataState =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: DiscoveryMetadata; error: null }
  | { status: 'error'; data: null; error: string };

export function useDiscoveryMetadata() {
  const [state, setState] = useState<MetadataState>({
    status: 'loading',
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) =>
      prev.status === 'ready'
        ? prev
        : { status: 'loading', data: null, error: null },
    );
    void fetchDiscoveryMetadata(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setState({ status: 'ready', data, error: null });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setState({
            status: 'error',
            data: null,
            error: 'Không thể tải danh mục khu vực và chủ đề. Vui lòng thử lại.',
          });
        }
      });
    return () => controller.abort();
  }, [attempt]);

  return {
    ...state,
    retry: () => setAttempt((n) => n + 1),
  };
}
