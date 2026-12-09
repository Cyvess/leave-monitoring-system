const FEED_URL = 'https://script.google.com/macros/s/AKfycbyz0eU4FqYB-quEN1GrRVoalZgbgta9qm8s_6MY0PMYvEkxE6JS4oXiDYqQ0IMh95lS/exec';

export async function readTracker(signal, onResponse) {
  const response = await fetch(FEED_URL, { credentials: 'omit', cache: 'no-store', signal });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('The leave feed is temporarily unavailable.');
  }
  onResponse?.();
  const data = await response.json();
  if (!data.years?.length || !Number.isFinite(Date.parse(data.syncedAt))) {
    throw new Error('The leave feed is temporarily unavailable.');
  }
  return data;
}
