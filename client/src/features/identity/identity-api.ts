export async function request(path: string, body?: unknown) {
  const response = await fetch('/api/v1/auth/' + path, {
    method: body ? 'POST' : 'GET',
    ...(body
      ? {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : {}),
    credentials: 'same-origin',
  }).catch(() => {
    throw new Error('Không thể kết nối máy chủ. Vui lòng thử lại.');
  });
  const result = await response.json().catch(() => {
    throw new Error('Máy chủ tạm thời gián đoạn. Vui lòng thử lại.');
  });
  if (
    !result ||
    typeof result !== 'object' ||
    (response.ok && (result.ok !== true || !('data' in result)))
  )
    throw new Error('Phản hồi máy chủ không hợp lệ. Vui lòng thử lại.');
  if (!response.ok)
    throw new Error(
      result.error?.message ?? 'Không thể kết nối. Vui lòng thử lại.',
    );
  return result.data;
}
