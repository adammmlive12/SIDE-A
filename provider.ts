import type { Track } from '../data/catalog';
import { normalizeRemoteTrack } from '../data/catalog';

export type ProviderStatus = { configured: boolean; provider: string; missing: string[]; message?: string };

export async function getProviderStatus(): Promise<ProviderStatus> {
  const response = await fetch('/api/status');
  if (!response.ok) throw new Error('Could not read the music provider status.');
  return response.json();
}

export async function searchLicensedCatalogue(query: string): Promise<Track[]> {
  const response = await fetch(`/api/music/search?q=${encodeURIComponent(query)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Licensed catalogue search is unavailable.');
  const candidate = Array.isArray(data) ? data : data?.items ?? data?.results ?? data?.Songs ?? data?.songs ?? data?.Data ?? data?.data;
  const entries = Array.isArray(candidate) ? candidate : candidate?.items ?? candidate?.results ?? candidate?.Songs ?? candidate?.songs ?? candidate?.Data ?? [];
  return (Array.isArray(entries) ? entries : []).map(normalizeRemoteTrack).filter(Boolean) as Track[];
}

export async function getLicensedStream(trackId: string): Promise<{ streamUrl: string; logContext?: Record<string, unknown> }> {
  const response = await fetch(`/api/music/play/${encodeURIComponent(trackId)}`, { method: 'POST' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'This track could not be played. Check your provider access.');
  if (!data.streamUrl) throw new Error('The provider did not return a playable stream URL.');
  return data;
}

export async function logLicensedPlay(payload: Record<string, unknown>): Promise<void> {
  const response = await fetch('/api/music/log', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Playback event could not be logged.');
  }
}
