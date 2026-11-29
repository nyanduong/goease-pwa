import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ArrowClockwiseIcon,
  ArrowLeftIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react';
import type { AdminCatalogItem, CatalogWrite } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { useDiscoveryMetadata } from '../../discover/hooks/use-discovery-metadata';
import {
  fetchAdminCatalogItem,
  updateAdminCatalogItem,
} from '../api/admin-catalog-api';
import { CatalogItemForm } from '../components/catalog-item-form';

export function AdminCatalogEditPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const metadata = useDiscoveryMetadata();

  const [item, setItem] = useState<AdminCatalogItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState<{
    conflict: boolean;
    message: string;
  } | null>(null);

  const loadItem = useCallback(async () => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchAdminCatalogItem(id, controller.signal);
      setItem(data);
    } catch {
      setLoadError('Không thể tải nội dung để chỉnh sửa.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadItem();
  }, [loadItem]);

  async function handleUpdate(payload: CatalogWrite) {
    if (!item) return;
    setBusy(true);
    setErrorState(null);
    try {
      const updated = await updateAdminCatalogItem(item.id, {
        version: item.version,
        item: payload,
      });
      navigate(`/admin/noi-dung/${updated.id}`, {
        replace: true,
        state: {
          banner:
            'Đã lưu chỉnh sửa. Nội dung được đưa về Bản nháp để rà soát lại nguồn trước khi xuất bản.',
        },
      });
    } catch (err: unknown) {
      if (err instanceof ApiRequestError) {
        if (err.status === 409 || err.code === 'CONFLICT') {
          setErrorState({
            conflict: true,
            message:
              'Nội dung vừa được cập nhật ở nơi khác. Hãy tải lại bản mới nhất trước khi lưu.',
          });
        } else {
          setErrorState({
            conflict: false,
            message:
              err.serverMessage ??
              'Không thể lưu thay đổi. Vui lòng kiểm tra lại dữ liệu.',
          });
        }
      } else {
        setErrorState({
          conflict: false,
          message: 'Không thể kết nối máy chủ. Vui lòng thử lại.',
        });
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }

  if (loading || metadata.status === 'loading') {
    return (
      <div className="rounded-card border border-divider bg-surface p-6 text-xs text-ink-secondary">
        Đang tải dữ liệu chỉnh sửa…
      </div>
    );
  }

  if (loadError || !item || metadata.status === 'error') {
    return (
      <div className="grid gap-4 rounded-card border border-divider bg-surface p-6 shadow-card">
        <p className="text-sm font-semibold text-warm-ink">
          {loadError ?? metadata.error ?? 'Không tìm thấy nội dung.'}
        </p>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => {
              void loadItem();
              if (metadata.status === 'error') metadata.retry();
            }}
            className="action-button"
          >
            Thử lại
          </button>
          <Link to="/admin" className="return-link">
            Về Danh mục nội dung
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={`/admin/noi-dung/${item.id}`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại Chi tiết nội dung</span>
        </Link>
      </div>

      {errorState && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-warm-surface p-4 text-xs font-semibold text-warm-ink"
        >
          <div className="flex items-center gap-2">
            <WarningCircleIcon size={18} aria-hidden="true" />
            <span>{errorState.message}</span>
          </div>
          {errorState.conflict && (
            <button
              type="button"
              onClick={() => {
                setErrorState(null);
                void loadItem();
              }}
              className="inline-flex items-center gap-1 rounded-field bg-surface px-3 py-1.5 text-warm-ink shadow-card"
            >
              <ArrowClockwiseIcon size={14} aria-hidden="true" />
              <span>Tải lại bản mới nhất</span>
            </button>
          )}
        </div>
      )}

      <CatalogItemForm
        key={`${item.id}-${item.version}`}
        mode="edit"
        initialItem={item}
        metadata={metadata.data}
        busy={busy}
        onSubmit={handleUpdate}
        onCancel={() => navigate(`/admin/noi-dung/${item.id}`)}
      />
    </div>
  );
}
