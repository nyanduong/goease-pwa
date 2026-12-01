import { useLayoutEffect, useRef } from 'react';

export function UnsavedOutingDialog({
  onStay,
  onDiscard,
}: {
  onStay: () => void;
  onDiscard: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby="outing-unsaved-title"
      aria-describedby="outing-unsaved-description"
      onCancel={(event) => {
        event.preventDefault();
        onStay();
      }}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-auto rounded-card border border-divider bg-surface p-5 text-ink shadow-card backdrop:bg-black/50"
    >
      <h2 id="outing-unsaved-title" className="section-title">
        Bạn có chỉnh sửa chưa lưu
      </h2>
      <p
        id="outing-unsaved-description"
        className="mt-2 text-sm text-ink-secondary"
      >
        Nếu rời trang, những thay đổi vừa thực hiện trong kèo này sẽ bị bỏ.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" onClick={onStay} className="action-button">
          Ở lại chỉnh sửa
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="min-h-11 rounded-field border border-control-border px-3 text-sm font-bold text-warm-ink"
        >
          Bỏ thay đổi và rời đi
        </button>
      </div>
    </dialog>
  );
}
