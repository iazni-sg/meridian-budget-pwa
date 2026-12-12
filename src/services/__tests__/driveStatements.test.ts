import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildDriveFolderUrl,
  classifyDriveFileStatus,
  classifyDriveStatementKind,
  createDemoDriveScanBundle,
  downloadDriveFileAsFile,
  isSupportedStatementDriveFile,
  listDriveStatementFiles,
  MAX_DRIVE_FILE_BYTES,
  MAX_SEEN_FILES_STORED,
  mergeDriveFolderConfigs,
  parseDriveFolderConfigJson,
  serializeDriveFolderConfig,
  verifyDriveFolder,
} from '../driveStatements';
import type {
  DriveSeenFileRecord,
  DriveStatementFile,
  DriveStatementFolderConfig,
} from '../../types/finance';

describe('driveStatements service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('verifies valid Drive folders and rejects trashed or non-folder items', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: '1FolderAbcDefGhIjKl',
            name: 'SG Bank & IBKR Statements',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: false,
            webViewLink: 'https://drive.google.com/drive/folders/1FolderAbcDefGhIjKl',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const verified = await verifyDriveFolder('1FolderAbcDefGhIjKl', 'tok-123');
    expect(verified).toEqual({
      folderId: '1FolderAbcDefGhIjKl',
      folderName: 'SG Bank & IBKR Statements',
      folderUrl: 'https://drive.google.com/drive/folders/1FolderAbcDefGhIjKl',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: '1FolderAbcDefGhIjKl',
            name: 'Old Folder',
            mimeType: 'application/vnd.google-apps.folder',
            trashed: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    await expect(
      verifyDriveFolder('1FolderAbcDefGhIjKl', 'tok-123'),
    ).rejects.toThrow(/Trash/i);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            id: '1FolderAbcDefGhIjKl',
            name: 'Not A Folder',
            mimeType: 'application/pdf',
            trashed: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );
    await expect(
      verifyDriveFolder('1FolderAbcDefGhIjKl', 'tok-123'),
    ).rejects.toThrow(/not a folder/i);
  });

  it('lists PDF & CSV statements recursively (depth <= 2), ignores native Google Docs and >25MB files', async () => {
    expect(
      isSupportedStatementDriveFile({
        name: 'SheetDoc',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        size: '100',
      }),
    ).toBe(false);
    expect(
      isSupportedStatementDriveFile({
        name: 'Huge.pdf',
        mimeType: 'application/pdf',
        size: String(MAX_DRIVE_FILE_BYTES + 1),
      }),
    ).toBe(false);

    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes('1RootFolderId123')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'sub-1',
                name: '2026 Bank',
                mimeType: 'application/vnd.google-apps.folder',
              },
              {
                id: 'gdoc-1',
                name: 'Notes',
                mimeType: 'application/vnd.google-apps.document',
              },
              {
                id: 'ibkr-1',
                name: 'U999999_20260101_20261211.csv',
                mimeType: 'text/csv',
                size: '4096',
                modifiedTime: '2026-12-11T10:00:00Z',
                md5Checksum: 'abc123',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('sub-1')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'uob-pdf-1',
                name: 'uob-stmt-dec2026.pdf',
                mimeType: 'application/pdf',
                size: '51200',
                modifiedTime: '2026-12-10T08:00:00Z',
                md5Checksum: 'pdfhash1',
              },
              {
                id: 'too-big',
                name: 'archive.pdf',
                mimeType: 'application/pdf',
                size: String(MAX_DRIVE_FILE_BYTES + 100),
                modifiedTime: '2026-12-12T00:00:00Z',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ files: [] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const listed = await listDriveStatementFiles('1RootFolderId123', 'tok-123', {
      includeSubfolders: true,
    });
    expect(listed.map((f) => f.id)).toEqual(['ibkr-1', 'uob-pdf-1']);
    expect(listed[1].parentFolderName).toBe('2026 Bank');
  });

  it('classifies IBKR vs Bank by filename and CSV header content', () => {
    expect(classifyDriveStatementKind('uob_card_dec.pdf')).toBe('bank');
    expect(classifyDriveStatementKind('IBKR_YTD_2026.csv')).toBe('ibkr');
    expect(
      classifyDriveStatementKind('statement.csv', 'Statement,Header,Field Name,Field Value\n'),
    ).toBe('ibkr');
    expect(
      classifyDriveStatementKind('statement.csv', 'Transaction Date,Reference,Debit Amount\n'),
    ).toBe('bank');
  });

  it('detects new, imported, updated (changed md5/time), and ignored file statuses', () => {
    const file: DriveStatementFile = {
      id: 'f1',
      name: 'dec.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      modifiedTime: '2026-12-11T00:00:00Z',
      md5Checksum: 'hash-v1',
    };
    expect(classifyDriveFileStatus(file, undefined)).toBe('new');
    expect(
      classifyDriveFileStatus(file, {
        f1: {
          fileId: 'f1',
          name: 'dec.pdf',
          modifiedTime: '2026-12-11T00:00:00Z',
          md5Checksum: 'hash-v1',
          status: 'imported',
          recordedAt: '2026-12-11T01:00:00Z',
        },
      }),
    ).toBe('imported');
    expect(
      classifyDriveFileStatus(
        { ...file, md5Checksum: 'hash-v2' },
        {
          f1: {
            fileId: 'f1',
            name: 'dec.pdf',
            modifiedTime: '2026-12-11T00:00:00Z',
            md5Checksum: 'hash-v1',
            status: 'imported',
            recordedAt: '2026-12-11T01:00:00Z',
          },
        },
      ),
    ).toBe('updated');
    expect(
      classifyDriveFileStatus(file, {
        f1: {
          fileId: 'f1',
          name: 'dec.pdf',
          modifiedTime: '2026-12-11T00:00:00Z',
          md5Checksum: 'hash-v1',
          status: 'ignored',
          recordedAt: '2026-12-11T01:00:00Z',
        },
      }),
    ).toBe('ignored');
  });

  it('serializes, parses, caps seenFiles at 200, and merges remote Drive configs', () => {
    const manySeen: Record<string, DriveSeenFileRecord> = {};
    for (let i = 0; i < 230; i += 1) {
      const id = `file-${String(i).padStart(3, '0')}`;
      manySeen[id] = {
        fileId: id,
        name: `${id}.csv`,
        modifiedTime: '2026-12-11T00:00:00Z',
        status: 'imported',
        recordedAt: `2026-12-${String(10 + Math.floor(i / 20)).padStart(2, '0')}T00:00:${String(i % 60).padStart(2, '0')}Z`,
      };
    }

    const cfg: DriveStatementFolderConfig = {
      folderId: '1AbCdEfGhIjKlMnOp',
      folderName: 'Statements',
      folderUrl: buildDriveFolderUrl('1AbCdEfGhIjKlMnOp'),
      includeSubfolders: true,
      autoScanOnOpen: true,
      linkedAt: '2026-12-11T00:00:00Z',
      seenFiles: manySeen,
    };

    const json = serializeDriveFolderConfig(cfg);
    const parsed = parseDriveFolderConfigJson(json);
    expect(parsed).not.toBeNull();
    expect(Object.keys(parsed?.seenFiles ?? {})).toHaveLength(MAX_SEEN_FILES_STORED);

    const merged = mergeDriveFolderConfigs(
      {
        ...parsed!,
        seenFiles: {
          localOnly: {
            fileId: 'localOnly',
            name: 'local.csv',
            modifiedTime: '2026-12-12T00:00:00Z',
            status: 'ignored',
            recordedAt: '2026-12-12T00:00:00Z',
          },
        },
      },
      {
        ...parsed!,
        folderName: 'Renamed Statements',
        seenFiles: {
          remoteOnly: {
            fileId: 'remoteOnly',
            name: 'remote.csv',
            modifiedTime: '2026-12-11T12:00:00Z',
            status: 'imported',
            recordedAt: '2026-12-11T12:00:00Z',
          },
        },
      },
    );

    expect(merged?.folderName).toBe('Renamed Statements');
    expect(merged?.seenFiles.localOnly?.status).toBe('ignored');
    expect(merged?.seenFiles.remoteOnly?.status).toBe('imported');
  });

  it('downloads Drive file bytes as a browser File and generates valid Demo bundle', async () => {
    const csvPayload = new TextEncoder().encode('colA,colB\n1,2\n');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(csvPayload, {
          status: 200,
          headers: { 'Content-Type': 'text/csv' },
        }),
      ),
    );

    const browserFile = await downloadDriveFileAsFile(
      {
        id: 'file-csv-1',
        name: 'test.csv',
        mimeType: 'text/csv',
        sizeBytes: csvPayload.byteLength,
        modifiedTime: '2026-12-11T00:00:00Z',
      },
      'tok-123',
    );
    expect(browserFile.name).toBe('test.csv');
    expect(await browserFile.text()).toBe('colA,colB\n1,2\n');

    const demo = createDemoDriveScanBundle();
    expect(demo).toHaveLength(2);
    expect(demo[0].category).toBe('bank');
    expect(demo[1].category).toBe('ibkr');
  });
});
