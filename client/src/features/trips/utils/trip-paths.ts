export const newTripPath = '/di-choi/chuyen-di/moi';

export function tripDetailPath(id: string) {
  return `/di-choi/chuyen-di/${encodeURIComponent(id)}`;
}

export function tripEditPath(id: string) {
  return `${tripDetailPath(id)}/chinh-sua`;
}
