import { extractDriveFolderId } from '../security/validation';
import type {
  DriveScanFileStatus,
  DriveSeenFileRecord,
  DriveStatementCategory,
  DriveStatementFile,
  DriveStatementFolderConfig,
} from '../types/finance';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const MAX_DRIVE_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_SEEN_FILES_STORED = 200;

interface DriveApiFileRaw {
  id?: string;
  name?: string;
  mimeType?: string;
  size?: string | number;
  modifiedTime?: string;
  md5Checksum?: string;
  trashed?: boolean;
  webViewLink?: string;
}

interface DriveApiListResponse {
  nextPageToken?: string;
  files?: DriveApiFileRaw[];
}

interface DriveApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
}

async function driveFetchJson<T>(url: string, token: string): Promise<T> {
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    let reason = '';
    let apiMessage = `Google Drive request failed (HTTP ${res.status}).`;
    try {
      const body = (await res.json()) as DriveApiErrorBody;
      reason = body.error?.errors?.[0]?.reason ?? '';
      if (body.error?.message) {
        apiMessage = body.error.message;
      }
    } catch {
      // Ignore non-JSON error responses
    }

    if (
      res.status === 403 &&
      (reason === 'accessNotConfigured' ||
        /Drive API has not been used|disabled/i.test(apiMessage))
    ) {
      throw new Error(
        'Google Drive API is not enabled in your Google Cloud project yet. Enable "Google Drive API" in APIs & Services → Library (see SETUP.md Step 8).',
      );
    }

    if (
      res.status === 403 &&
      (reason === 'insufficientPermissions' || /insufficient/i.test(apiMessage))
    ) {
      throw new Error(
        'Missing Google Drive read-only permission. Tap "Grant Drive Read-Only" and approve the read-only Drive scope.',
      );
    }

    if (res.status === 401) {
      throw new Error('Google sign-in expired. Please sign in again.');
    }

    throw new Error(apiMessage);
  }

  return (await res.json()) as T;
}

export function buildDriveFolderUrl(folderId: string): string {
  return `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`;
}

export async function verifyDriveFolder(
  folderId: string,
  token: string,
): Promise<{ folderId: string; folderName: string; folderUrl: string }> {
  const cleanId = extractDriveFolderId(folderId);
  if (!cleanId) {
    throw new Error('Invalid Google Drive folder ID.');
  }
  const url =
    `${DRIVE_API_BASE}/${encodeURIComponent(cleanId)}` +
    '?fields=id,name,mimeType,trashed,webViewLink&supportsAllDrives=true&includeItemsFromAllDrives=true';
  const res = await driveFetchJson<DriveApiFileRaw>(url, token);

  if (res.trashed) {
    throw new Error('This Google Drive folder is currently in Trash.');
  }
  if (res.mimeType !== DRIVE_FOLDER_MIME) {
    throw new Error('The pasted Google Drive link is not a folder.');
  }

  const resolvedId = res.id || cleanId;
  return {
    folderId: resolvedId,
    folderName: (res.name ?? '').trim() || 'Linked Folder',
    folderUrl: res.webViewLink || buildDriveFolderUrl(resolvedId),
  };
}

export function isSupportedStatementDriveFile(file: {
  name?: string;
  mimeType?: string;
  size?: string | number;
}): boolean {
  const name = (file.name ?? '').trim().toLowerCase();
  const mime = (file.mimeType ?? '').trim().toLowerCase();
  if (mime.startsWith('application/vnd.google-apps.')) {
    return false;
  }

  const sizeNum =
    typeof file.size === 'number'
      ? file.size
      : typeof file.size === 'string' && file.size.trim() !== ''
        ? Number(file.size)
        : 0;
  if (!Number.isFinite(sizeNum) || sizeNum < 0 || sizeNum > MAX_DRIVE_FILE_BYTES) {
    return false;
  }

  const isPdf = name.endsWith('.pdf') || mime === 'application/pdf';
  const isCsv =
    name.endsWith('.csv') ||
    mime === 'text/csv' ||
    mime === 'application/csv' ||
    mime === 'application/vnd.ms-excel';

  return isPdf || isCsv;
}

export async function listDriveStatementFiles(
  folderId: string,
  token: string,
  opts?: {
    includeSubfolders?: boolean;
    maxDepth?: number;
    maxFiles?: number;
  },
): Promise<DriveStatementFile[]> {
  const cleanRootId = extractDriveFolderId(folderId);
  if (!cleanRootId) {
    throw new Error('Invalid Google Drive folder ID.');
  }

  const includeSubfolders = opts?.includeSubfolders ?? true;
  const maxDepth = Math.max(0, opts?.maxDepth ?? 2);
  const maxFiles = Math.max(1, opts?.maxFiles ?? 100);

  const visitedFolders = new Set<string>([cleanRootId]);
  const queue: Array<{
    id: string;
    depth: number;
    folderName?: string;
  }> = [{ id: cleanRootId, depth: 0 }];
  const collected: DriveStatementFile[] = [];

  while (queue.length > 0 && collected.length < maxFiles) {
    const current = queue.shift();
    if (!current) break;

    let pageToken: string | undefined;
    do {
      const safeParent = current.id.replace(/['\\]/g, '');
      const params = new URLSearchParams({
        q: `'${safeParent}' in parents and trashed = false`,
        fields:
          'nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum,webViewLink)',
        pageSize: '100',
        supportsAllDrives: 'true',
        includeItemsFromAllDrives: 'true',
      });
      if (pageToken) {
        params.set('pageToken', pageToken);
      }

      const listRes = await driveFetchJson<DriveApiListResponse>(
        `${DRIVE_API_BASE}?${params.toString()}`,
        token,
      );

      for (const raw of listRes.files ?? []) {
        if (!raw.id || !raw.name) continue;
        if (raw.mimeType === DRIVE_FOLDER_MIME) {
          if (
            includeSubfolders &&
            current.depth < maxDepth &&
            !visitedFolders.has(raw.id)
          ) {
            visitedFolders.add(raw.id);
            queue.push({
              id: raw.id,
              depth: current.depth + 1,
              folderName: raw.name,
            });
          }
          continue;
        }

        if (!isSupportedStatementDriveFile(raw)) {
          continue;
        }

        const sizeBytes =
          typeof raw.size === 'number'
            ? raw.size
            : Number(raw.size ?? 0) || 0;

        collected.push({
          id: raw.id,
          name: raw.name,
          mimeType:
            raw.mimeType ||
            (raw.name.toLowerCase().endsWith('.pdf')
              ? 'application/pdf'
              : 'text/csv'),
          sizeBytes,
          modifiedTime: raw.modifiedTime || new Date().toISOString(),
          ...(raw.md5Checksum ? { md5Checksum: raw.md5Checksum } : {}),
          ...(current.folderName ? { parentFolderName: current.folderName } : {}),
          ...(raw.webViewLink ? { webViewLink: raw.webViewLink } : {}),
        });

        if (collected.length >= maxFiles) {
          break;
        }
      }

      pageToken = listRes.nextPageToken;
    } while (pageToken && collected.length < maxFiles);
  }

  return collected.sort((a, b) =>
    b.modifiedTime.localeCompare(a.modifiedTime),
  );
}

export function classifyDriveStatementKind(
  fileName: string,
  csvHeadSample?: string,
): DriveStatementCategory {
  if (typeof csvHeadSample === 'string' && csvHeadSample.trim().length > 0) {
    if (
      /^(Statement|Transaction History|Open Positions|Trades|Dividends),Header/m.test(
        csvHeadSample,
      ) ||
      /Interactive Brokers/i.test(csvHeadSample)
    ) {
      return 'ibkr';
    }
    return 'bank';
  }

  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.pdf')) {
    return 'bank';
  }
  if (
    /(^|[^a-z])(ibkr|interactive)([^a-z]|$)/i.test(lower) ||
    /transactions\.\d{8}/i.test(lower) ||
    /^u\d{5,}[._]/i.test(lower)
  ) {
    return 'ibkr';
  }
  return 'bank';
}

export function classifyDriveFileStatus(
  file: DriveStatementFile,
  seenFiles: Record<string, DriveSeenFileRecord> | undefined,
): DriveScanFileStatus {
  const seen = seenFiles?.[file.id];
  if (!seen) {
    return 'new';
  }

  const unchanged =
    file.md5Checksum && seen.md5Checksum
      ? file.md5Checksum === seen.md5Checksum
      : seen.modifiedTime === file.modifiedTime;

  return unchanged ? seen.status : 'updated';
}

export async function downloadDriveFileAsFile(
  file: DriveStatementFile,
  token: string,
): Promise<File> {
  const url = `${DRIVE_API_BASE}/${encodeURIComponent(file.id)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Google sign-in expired while downloading file. Sign in again.');
    }
    if (res.status === 403) {
      throw new Error(
        `Permission denied downloading "${file.name}". Ensure Drive read-only access is granted.`,
      );
    }
    throw new Error(`Failed to download "${file.name}" (HTTP ${res.status}).`);
  }

  const buffer = await res.arrayBuffer();
  if (buffer.byteLength > MAX_DRIVE_FILE_BYTES) {
    throw new Error(`"${file.name}" exceeds the 25 MB browser safety limit.`);
  }

  const fallbackMime = file.name.toLowerCase().endsWith('.pdf')
    ? 'application/pdf'
    : 'text/csv';
  return new File([buffer], file.name, {
    type: file.mimeType || fallbackMime,
  });
}

export function capSeenFilesRecord(
  seenFiles: Record<string, DriveSeenFileRecord>,
): Record<string, DriveSeenFileRecord> {
  const entries = Object.values(seenFiles)
    .filter(
      (rec) =>
        rec &&
        typeof rec.fileId === 'string' &&
        rec.fileId.length > 0 &&
        (rec.status === 'imported' || rec.status === 'ignored'),
    )
    .sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || ''))
    .slice(0, MAX_SEEN_FILES_STORED);

  const out: Record<string, DriveSeenFileRecord> = {};
  for (const rec of entries) {
    out[rec.fileId] = rec;
  }
  return out;
}

export function serializeDriveFolderConfig(
  cfg: DriveStatementFolderConfig | null | undefined,
): string {
  if (!cfg || !extractDriveFolderId(cfg.folderId)) {
    return '';
  }
  return JSON.stringify({
    folderId: cfg.folderId,
    folderName: cfg.folderName,
    folderUrl: cfg.folderUrl,
    includeSubfolders: Boolean(cfg.includeSubfolders),
    autoScanOnOpen: Boolean(cfg.autoScanOnOpen),
    linkedAt: cfg.linkedAt,
    ...(cfg.lastScannedAt ? { lastScannedAt: cfg.lastScannedAt } : {}),
    seenFiles: capSeenFilesRecord(cfg.seenFiles ?? {}),
  });
}

export function parseDriveFolderConfigJson(
  raw: string | undefined,
): DriveStatementFolderConfig | null {
  const text = String(raw ?? '').trim();
  if (!text) return null;

  try {
    const parsed = JSON.parse(text) as Partial<DriveStatementFolderConfig>;
    const cleanId = parsed.folderId
      ? extractDriveFolderId(parsed.folderId)
      : null;
    if (!cleanId) return null;

    const rawSeen =
      parsed.seenFiles && typeof parsed.seenFiles === 'object'
        ? (parsed.seenFiles as Record<string, DriveSeenFileRecord>)
        : {};

    return {
      folderId: cleanId,
      folderName:
        typeof parsed.folderName === 'string' && parsed.folderName.trim()
          ? parsed.folderName.trim()
          : 'Linked Folder',
      folderUrl:
        typeof parsed.folderUrl === 'string' &&
        parsed.folderUrl.startsWith('https://drive.google.com/')
          ? parsed.folderUrl
          : buildDriveFolderUrl(cleanId),
      includeSubfolders:
        typeof parsed.includeSubfolders === 'boolean'
          ? parsed.includeSubfolders
          : true,
      autoScanOnOpen:
        typeof parsed.autoScanOnOpen === 'boolean'
          ? parsed.autoScanOnOpen
          : true,
      linkedAt:
        typeof parsed.linkedAt === 'string' && parsed.linkedAt
          ? parsed.linkedAt
          : new Date().toISOString(),
      ...(typeof parsed.lastScannedAt === 'string' && parsed.lastScannedAt
        ? { lastScannedAt: parsed.lastScannedAt }
        : {}),
      seenFiles: capSeenFilesRecord(rawSeen),
    };
  } catch {
    return null;
  }
}

export function mergeDriveFolderConfigs(
  localCfg: DriveStatementFolderConfig | null,
  remoteCfg: DriveStatementFolderConfig | null,
): DriveStatementFolderConfig | null {
  if (!remoteCfg) return localCfg;
  if (!localCfg || localCfg.folderId !== remoteCfg.folderId) {
    return remoteCfg;
  }

  const mergedSeen: Record<string, DriveSeenFileRecord> = {
    ...remoteCfg.seenFiles,
  };
  for (const [fileId, localRec] of Object.entries(localCfg.seenFiles)) {
    const remoteRec = mergedSeen[fileId];
    if (
      !remoteRec ||
      (localRec.recordedAt || '').localeCompare(remoteRec.recordedAt || '') >= 0
    ) {
      mergedSeen[fileId] = localRec;
    }
  }

  const latestScan =
    (localCfg.lastScannedAt || '') >= (remoteCfg.lastScannedAt || '')
      ? localCfg.lastScannedAt
      : remoteCfg.lastScannedAt;

  return {
    ...remoteCfg,
    includeSubfolders: localCfg.includeSubfolders,
    autoScanOnOpen: localCfg.autoScanOnOpen,
    ...(latestScan ? { lastScannedAt: latestScan } : {}),
    seenFiles: capSeenFilesRecord(mergedSeen),
  };
}

export interface DemoDriveScanEntry {
  file: DriveStatementFile;
  category: DriveStatementCategory;
  buildBrowserFile: () => File;
}

export function createDemoDriveScanBundle(): DemoDriveScanEntry[] {
  const bankCsv = [
    'Account Details,DBS Multiplier Demo',
    'Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1',
    '11 Dec 2026,NETS,42.80,,COLD STORAGE SINGAPORE',
    '10 Dec 2026,BUS/MRT,18.50,,MRT SIMPLYGO TRANSIT',
  ].join('\n');

  const ibkrCsv = [
    'Statement,Header,Field Name,Field Value',
    'Statement,Data,Title,Activity Statement',
    'Statement,Data,Period,"January 1, 2026 - December 11, 2026"',
    'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code',
    'Open Positions,Data,Summary,Stocks,USD,CSPX,14,1,565.00,7910.00,620.00,8680.00,770.00,',
    'Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code',
    'Financial Instrument Information,Data,Stocks,CSPX,ISHARES CORE S&P 500,123456,,CSPX,LSEETF,1,ETF,',
  ].join('\n');

  return [
    {
      file: {
        id: 'demo-drive-bank-202612',
        name: 'DBS_Multiplier_2026-12_Demo.csv',
        mimeType: 'text/csv',
        sizeBytes: bankCsv.length,
        modifiedTime: '2026-12-11T09:15:00Z',
        md5Checksum: 'demo-dbs-202612-v1',
        parentFolderName: 'Bank Statements',
      },
      category: 'bank',
      buildBrowserFile: () =>
        new File([bankCsv], 'DBS_Multiplier_2026-12_Demo.csv', {
          type: 'text/csv',
        }),
    },
    {
      file: {
        id: 'demo-drive-ibkr-202612',
        name: 'IBKR_YTD_2026_Demo.csv',
        mimeType: 'text/csv',
        sizeBytes: ibkrCsv.length,
        modifiedTime: '2026-12-11T09:20:00Z',
        md5Checksum: 'demo-ibkr-202612-v1',
        parentFolderName: 'Brokerage',
      },
      category: 'ibkr',
      buildBrowserFile: () =>
        new File([ibkrCsv], 'IBKR_YTD_2026_Demo.csv', {
          type: 'text/csv',
        }),
    },
  ];
}
