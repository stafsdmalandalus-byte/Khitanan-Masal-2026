import type { Participant } from '../types';
import { formatQueueNumber, parseQueueNumber } from '../utils/helpers';

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';

export interface DriveEntry {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
  isFolder: boolean;
  parentPath: string;
}

export interface DrivePhotoMatch {
  participantId: string;
  itemId: string;
  itemName: string;
  itemUrl: string;
  isFolder: boolean;
  parentPath: string;
  matchReason: 'id' | 'nama' | 'nomor_urut' | 'manual';
  matchedCount: number;
}

export interface DriveScanSummary {
  folderId: string;
  scannedAt: string;
  totalEntries: number;
  matches: Record<string, DrivePhotoMatch>;
  unmatchedEntries: DriveEntry[];
}

export class DriveUnauthorizedError extends Error {
  constructor(message = 'Sesi Google Drive sudah berakhir. Silakan masuk ulang dengan Google.') {
    super(message);
    this.name = 'DriveUnauthorizedError';
  }
}

export function extractDriveFolderId(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) return null;

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];

  try {
    const parsed = new URL(trimmed);
    const idParam = parsed.searchParams.get('id');
    if (idParam && /^[a-zA-Z0-9_-]{10,}$/.test(idParam)) {
      return idParam;
    }
  } catch {
    // not a valid URL, check raw folder ID below
  }

  if (/^[a-zA-Z0-9_-]{15,}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

interface DriveApiFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
}

interface DriveListResponse {
  files?: DriveApiFile[];
  nextPageToken?: string;
  error?: { code?: number; message?: string };
}

async function listFolderChildren(
  accessToken: string,
  folderId: string,
  parentPath: string
): Promise<DriveEntry[]> {
  const results: DriveEntry[] = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({
      q: `'${folderId.replace(/'/g, '')}' in parents and trashed = false`,
      fields: 'nextPageToken,files(id,name,mimeType,webViewLink)',
      pageSize: '1000',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) {
      params.set('pageToken', pageToken);
    }

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (res.status === 401) {
      throw new DriveUnauthorizedError();
    }

    const json = (await res.json()) as DriveListResponse;
    if (!res.ok) {
      throw new Error(
        json.error?.message || `Gagal membaca isi folder Google Drive (status ${res.status}).`
      );
    }

    for (const file of json.files ?? []) {
      const isFolder = file.mimeType === DRIVE_FOLDER_MIME;
      const defaultLink = isFolder
        ? `https://drive.google.com/drive/folders/${file.id}`
        : `https://drive.google.com/file/d/${file.id}/view`;
      results.push({
        id: file.id,
        name: file.name,
        mimeType: file.mimeType,
        webViewLink: file.webViewLink || defaultLink,
        isFolder,
        parentPath,
      });
    }

    pageToken = json.nextPageToken || '';
  } while (pageToken);

  return results;
}

function stripFileExtension(name: string): string {
  return name.replace(/\.(jpg|jpeg|png|heic|heif|webp|gif|bmp|tiff|raw|cr2|arw|pdf|mp4|mov|zip|rar)$/i, '');
}

const NAME_STOP_WORDS = new Set([
  'ananda',
  'anak',
  'bin',
  'binti',
  'alm',
  'foto',
  'booth',
  'photobooth',
  'fotobooth',
  'khitan',
  'massal',
  'sesi',
  'copy',
  'salinan',
  'img',
  'dsc',
  'pxl',
  'wa',
]);

function normalizeText(raw: string): string {
  return stripFileExtension(raw)
    .toLowerCase()
    .replace(/[_.\-/\\()[\],;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getSignificantTokens(name: string): string[] {
  const words = normalizeText(name)
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !NAME_STOP_WORDS.has(w) && !/^\d+$/.test(w));
  return words;
}

function isCameraAutoFilename(name: string): boolean {
  const base = stripFileExtension(name).trim();
  return /^(IMG|DSC|DSCN|PXL|DCIM|VID|MVI|SAM|P\d{7}|Photo|Screenshot)[_\-\s]?\d+/i.test(base);
}

function extractExplicitQueueNumber(itemName: string): number | null {
  if (isCameraAutoFilename(itemName)) return null;
  const cleaned = stripFileExtension(itemName).trim();

  // Pattern: "No. 15", "No 015", "Antrean 15", "Urut 15"
  const labeledMatch = cleaned.match(/\b(?:no|nomor|urut|antrean|antrian)[.\s_-]*(\d{1,3})\b/i);
  if (labeledMatch) {
    const num = parseInt(labeledMatch[1], 10);
    if (num >= 1 && num <= 500) return num;
  }

  // Pattern: leading number like "015 - Ahmad Fauzan" or "15. Ahmad" or "15_Ahmad"
  const leadingMatch = cleaned.match(/^(\d{1,3})(?:\s*[-_.\s)]\s*|[a-zA-Z])/);
  if (leadingMatch) {
    const num = parseInt(leadingMatch[1], 10);
    if (num >= 1 && num <= 500) return num;
  }

  // Pure numeric folder/file name like "15" or "015"
  if (/^\d{1,3}$/.test(cleaned)) {
    const num = parseInt(cleaned, 10);
    if (num >= 1 && num <= 500) return num;
  }

  return null;
}

function findSingleMatchForEntry(
  entry: DriveEntry,
  participants: Participant[],
  byQueueNum: Map<number, Participant>
): { participant: Participant; reason: 'id' | 'nama' | 'nomor_urut' } | null {
  const rawUpper = entry.name.toUpperCase();
  const normEntry = normalizeText(entry.name);
  const entryTokens = new Set(getSignificantTokens(entry.name));

  // 1. Exact Participant ID match (e.g., KHT-015 / KHT015)
  const idMatch = rawUpper.match(/KHT[\s_-]?(\d{1,4})/);
  if (idMatch) {
    const targetNum = parseInt(idMatch[1], 10);
    const foundById = participants.find((p) => {
      const pMatch = p.id.toUpperCase().match(/KHT[\s_-]?(\d{1,4})/);
      return pMatch && parseInt(pMatch[1], 10) === targetNum;
    });
    if (foundById) {
      return { participant: foundById, reason: 'id' };
    }
  }

  // 2. Full normalized name containment (longest name wins to avoid partial subset collisions)
  let bestFull: { participant: Participant; len: number } | null = null;
  for (const p of participants) {
    const normName = normalizeText(p.namaAnak);
    if (normName.length < 3) continue;
    const regex = new RegExp(`(?:^| )${normName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`);
    if (regex.test(normEntry)) {
      if (!bestFull || normName.length > bestFull.len) {
        bestFull = { participant: p, len: normName.length };
      }
    }
  }
  if (bestFull) {
    return { participant: bestFull.participant, reason: 'nama' };
  }

  // 3. Multi-word token match (handles shortened names, swapped order, or middle names omitted)
  if (entryTokens.size > 0) {
    let bestToken: { participant: Participant; score: number; tied: boolean } | null = null;

    for (const p of participants) {
      const pTokens = getSignificantTokens(p.namaAnak);
      if (pTokens.length === 0) continue;

      let matchedTokens = 0;
      for (const tok of pTokens) {
        if (tok.length >= 3 && entryTokens.has(tok)) {
          matchedTokens++;
        }
      }

      // Require >= 2 matching tokens for multi-word names, OR exact 1-token match if child only has 1 word (>= 4 chars)
      const isStrong =
        (pTokens.length >= 2 && matchedTokens >= 2) ||
        (pTokens.length === 1 && matchedTokens === 1 && pTokens[0].length >= 4);

      if (!isStrong) continue;

      const score = matchedTokens * 10 + matchedTokens / pTokens.length;
      if (!bestToken || score > bestToken.score + 0.01) {
        bestToken = { participant: p, score, tied: false };
      } else if (Math.abs(score - bestToken.score) <= 0.01) {
        bestToken.tied = true;
      }
    }

    if (bestToken && !bestToken.tied) {
      return { participant: bestToken.participant, reason: 'nama' };
    }
  }

  // 4. Explicit queue number match (e.g., "015.jpg", "No 15", "015 - Rafa")
  const queueNum = extractExplicitQueueNumber(entry.name);
  if (queueNum !== null) {
    const foundByQueue = byQueueNum.get(queueNum);
    if (foundByQueue) {
      return { participant: foundByQueue, reason: 'nomor_urut' };
    }
  }

  return null;
}

function isLikelyContainerFolder(name: string): boolean {
  const norm = normalizeText(name);
  return /^(sesi\s*\d+|batch\s*\d+|folder\s*\d+|hasil|edit|edited|raw|original|asli|photobooth|fotobooth|foto|khitan.*|semua|all|export|print|cetak)$/.test(
    norm
  );
}

/**
 * Fetches Google Drive folder contents (recursing into nested subfolders up to depth 2 when needed)
 * and matches folder/file names directly to Khitan Massal 2026 participants.
 */
export async function scanAndMatchPhotoboothDrive(
  accessToken: string,
  folderUrlOrId: string,
  participants: Participant[]
): Promise<DriveScanSummary> {
  const folderId = extractDriveFolderId(folderUrlOrId);
  if (!folderId) {
    throw new Error('Link folder Google Drive tidak valid. Pastikan memakai link folder /folders/...');
  }

  const byQueueNum = new Map<number, Participant>();
  for (const p of participants) {
    const q = parseQueueNumber(p.noUrut);
    if (q !== Number.MAX_SAFE_INTEGER && q > 0 && !byQueueNum.has(q)) {
      byQueueNum.set(q, p);
    }
  }

  const matches: Record<string, DrivePhotoMatch> = {};
  const unmatchedEntries: DriveEntry[] = [];
  let totalEntries = 0;

  const registerMatch = (
    participant: Participant,
    entry: DriveEntry,
    reason: 'id' | 'nama' | 'nomor_urut'
  ) => {
    const existing = matches[participant.id];
    if (!existing) {
      matches[participant.id] = {
        participantId: participant.id,
        itemId: entry.id,
        itemName: entry.name,
        itemUrl: entry.webViewLink,
        isFolder: entry.isFolder,
        parentPath: entry.parentPath,
        matchReason: reason,
        matchedCount: 1,
      };
      return;
    }

    // Prefer a folder match over individual file, otherwise just increment matchedCount
    if (!existing.isFolder && entry.isFolder) {
      matches[participant.id] = {
        ...existing,
        itemId: entry.id,
        itemName: entry.name,
        itemUrl: entry.webViewLink,
        isFolder: true,
        parentPath: entry.parentPath,
        matchReason: reason,
        matchedCount: existing.matchedCount + 1,
      };
    } else {
      existing.matchedCount += 1;
    }
  };

  const scanFolder = async (currentId: string, pathLabel: string, depth: number) => {
    const children = await listFolderChildren(accessToken, currentId, pathLabel);

    for (const entry of children) {
      totalEntries++;
      const matched = findSingleMatchForEntry(entry, participants, byQueueNum);

      if (matched) {
        registerMatch(matched.participant, entry, matched.reason);
        continue;
      }

      if (entry.isFolder && depth < 2) {
        const nextPath = pathLabel ? `${pathLabel} / ${entry.name}` : entry.name;
        const beforeCount = totalEntries;
        await scanFolder(entry.id, nextPath, depth + 1);
        // Only surface an unmatched subfolder if it had no matched children and isn't a generic container like "Sesi 1"
        if (totalEntries === beforeCount && !isLikelyContainerFolder(entry.name)) {
          unmatchedEntries.push(entry);
        }
        continue;
      }

      if (!isLikelyContainerFolder(entry.name) && !isCameraAutoFilename(entry.name)) {
        unmatchedEntries.push(entry);
      }
    }
  };

  await scanFolder(folderId, '', 0);

  return {
    folderId,
    scannedAt: new Date().toISOString(),
    totalEntries,
    matches,
    unmatchedEntries,
  };
}

export function formatMatchBadgeLabel(match: DrivePhotoMatch): string {
  if (match.matchReason === 'id') return 'Cocok ID';
  if (match.matchReason === 'nomor_urut') return 'Cocok No. Urut';
  if (match.matchReason === 'manual') return 'Manual';
  return 'Cocok Nama';
}

export function getQueueMatchHint(p: Participant): string {
  const q = formatQueueNumber(p.noUrut);
  return q !== '-' ? `No. ${q}` : p.id;
}
