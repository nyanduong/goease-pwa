import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArrowLeftIcon, WarningCircleIcon } from '@phosphor-icons/react';
import type { CatalogWrite } from '@goease/contracts';
import { ApiRequestError } from '../../../shared/api/client';
import { useDiscoveryMetadata } from '../../discover/hooks/use-discovery-metadata';
import { createAdminCatalogItem } from '../api/admin-catalog-api';
import { CatalogItemForm } from '../components/catalog-item-form';

export function AdminCatalogCreatePage() {
  const navigate = useNavigate();
  const metadata = useDiscoveryMetadata();
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleCreate(payload: CatalogWrite) {
    setBusy(true);
    setErrorMessage(null);
    try {
      const created = await createAdminCatalogItem(payload);
      navigate(`/admin/noi-dung/${created.id}`, {
        replace: true,
        state: {
          banner:
            'Đã tạo bản nháp mới. Tiếp theo, hãy thêm nguồn xác minh để hoàn tất kiểm tra.',
        },
      });
    } catch (err: unknown) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(
          err.serverMessage ??
            'Không thể tạo nội dung. Vui lòng kiểm tra lại thông tin đã nhập.',
        );
      } else {
        setErrorMessage('Không thể kết nối máy chủ. Vui lòng thử lại.');
      }
      throw err;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeftIcon size={15} aria-hidden="true" />
          <span>Quay lại Danh mục nội dung</span>
        </Link>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-card bg-warm-surface p-4 text-xs font-semibold text-warm-ink"
        >
          <WarningCircleIcon size={18} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {metadata.status === 'loading' && (
        <div className="rounded-card border border-divider bg-surface p-6 text-xs text-ink-secondary">
          Đang tải danh mục khu vực và chủ đề…
        </div>
      )}

      {metadata.status === 'error' && (
        <div className="rounded-card bg-warm-surface p-4 text-xs text-warm-ink">
          {metadata.error}
          <button
            type="button"
            onClick={metadata.retry}
            className="ml-3 font-semibold underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {metadata.status === 'ready' && (
        <CatalogItemForm
          mode="create"
          metadata={metadata.data}
          busy={busy}
          onSubmit={handleCreate}
          onCancel={() => navigate('/admin')}
        />
      )}
    </div>
  );
}
