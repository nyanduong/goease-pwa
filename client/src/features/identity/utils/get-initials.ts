export function getInitials(displayName: string, email: string): string {
  const source = (displayName || email).trim();
  if (!source) return 'G';
  const parts = source.split(/[\s@._-]+/).filter(Boolean);
  const first = parts[0]?.[0];
  const second = parts[1]?.[0];
  if (first && second) {
    return (first + second).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}
