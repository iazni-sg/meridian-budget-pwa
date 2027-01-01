export const MERIDIAN_APPS_SCRIPT_TEMPLATE = `/**
 * Meridian Private Sync Bridge — Google Apps Script (Sheets + Read-Only Drive Folder)
 *
 * One-time 2-minute setup inside your own Google Sheet ($0/month, stays completely private):
 * 1. Open your Meridian Google Sheet -> Extensions -> Apps Script.
 * 2. Delete the starter code in Code.gs and paste this entire script. Save (Ctrl/Cmd+S).
 * 3. In Project Settings (gear icon) -> Script properties -> Add script property:
 *      - Name:  MERIDIAN_BRIDGE_SECRET
 *      - Value: <paste the secret generated inside Meridian -> Sheets Vault>
 *      (Optional read-only folder lock)
 *      - Name:  MERIDIAN_ALLOWED_FOLDER_ID
 *      - Value: <your Google Drive statement folder ID>
 *      (Optional Apple Pay / iOS Shortcuts append-only webhook)
 *      - Name:  MERIDIAN_SHORTCUT_TOKEN
 *      - Value: <32+ char shortcut-only token; permits appendQuickAdd ONLY>
 * 4. Click Deploy -> New deployment -> Type: Web app:
 *      - Execute as: Me
 *      - Who has access: Anyone   (protected by your 256-bit MERIDIAN_BRIDGE_SECRET)
 *    Approve the consent prompt for your own account, copy the https://script.google.com/macros/s/.../exec URL,
 *    and paste URL + secret into Meridian -> Sheets Vault -> Test & Enable Seamless Sync.
 */

var MERIDIAN_MAX_DRIVE_FILE_BYTES = 25 * 1024 * 1024;
var MERIDIAN_KNOWN_TABS = [
  'Transactions',
  'Budgets',
  'Recurring',
  'Investment_Txns',
  'Holdings',
  'Accounts',
  'Merchant_Rules',
  'Import_Log',
  'Settings',
  'NetWorth_Log',
  'Price_History',
  'Goals',
];

function constantTimeEquals_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  var maxLen = Math.max(a.length, b.length);
  var diff = a.length ^ b.length;
  for (var i = 0; i < maxLen; i += 1) {
    var ca = i < a.length ? a.charCodeAt(i) : 0;
    var cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}

function formatCellValue_(val, tz) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date) {
    var timePart = Utilities.formatDate(val, tz, 'HH:mm:ss');
    if (timePart === '00:00:00') {
      return Utilities.formatDate(val, tz, 'yyyy-MM-dd');
    }
    return val.toISOString();
  }
  return String(val);
}

function padGridRows_(rows) {
  var width = 0;
  for (var i = 0; i < rows.length; i += 1) {
    if (rows[i].length > width) width = rows[i].length;
  }
  if (width === 0) return [];
  var out = [];
  for (var r = 0; r < rows.length; r += 1) {
    var copy = [];
    for (var c = 0; c < width; c += 1) {
      copy.push(c < rows[r].length ? rows[r][c] : '');
    }
    out.push(copy);
  }
  return out;
}

function isSupportedStatementFile_(name, mimeType, sizeBytes) {
  if (!name || typeof sizeBytes !== 'number' || sizeBytes > MERIDIAN_MAX_DRIVE_FILE_BYTES) {
    return false;
  }
  var mime = String(mimeType || '').toLowerCase();
  if (mime.indexOf('application/vnd.google-apps.') === 0) {
    return false;
  }
  var lower = String(name).trim().toLowerCase();
  return (
    lower.slice(-4) === '.pdf' ||
    lower.slice(-4) === '.csv' ||
    mime === 'application/pdf' ||
    mime === 'text/csv' ||
    mime === 'application/csv' ||
    mime === 'application/vnd.ms-excel'
  );
}

function assertAllowedFolder_(folderId, allowedFolderId) {
  if (!allowedFolderId) return;
  if (folderId === allowedFolderId) return;
  throw new Error('Folder access restricted by MERIDIAN_ALLOWED_FOLDER_ID.');
}

function folderContainsFile_(rootFolderId, targetFileId, includeSubfolders, maxDepth) {
  var rootFolder = DriveApp.getFolderById(rootFolderId);
  var queue = [{ folder: rootFolder, depth: 0 }];
  var visited = {};
  visited[rootFolder.getId()] = true;

  while (queue.length > 0) {
    var current = queue.shift();
    var files = current.folder.getFiles();
    while (files.hasNext()) {
      var file = files.next();
      if (!file.isTrashed() && file.getId() === targetFileId) {
        return file;
      }
    }
    if (includeSubfolders && current.depth < maxDepth) {
      var subFolders = current.folder.getFolders();
      while (subFolders.hasNext()) {
        var sub = subFolders.next();
        var subId = sub.getId();
        if (!sub.isTrashed() && !visited[subId]) {
          visited[subId] = true;
          queue.push({ folder: sub, depth: current.depth + 1 });
        }
      }
    }
  }
  return null;
}

function handleFetchWorkbook_(ss) {
  var tz = ss.getSpreadsheetTimeZone() || 'UTC';
  var sheets = ss.getSheets();
  var tabTitles = [];
  var rawTabs = {};
  var knownMap = {};
  for (var k = 0; k < MERIDIAN_KNOWN_TABS.length; k += 1) {
    knownMap[MERIDIAN_KNOWN_TABS[k]] = true;
  }

  for (var i = 0; i < sheets.length; i += 1) {
    var sheet = sheets[i];
    var title = sheet.getName();
    tabTitles.push(title);
    if (!knownMap[title]) continue;
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow <= 0 || lastCol <= 0) {
      rawTabs[title] = [];
      continue;
    }
    var values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var textRows = [];
    for (var r = 0; r < values.length; r += 1) {
      var textRow = [];
      for (var c = 0; c < values[r].length; c += 1) {
        textRow.push(formatCellValue_(values[r][c], tz));
      }
      textRows.push(textRow);
    }
    rawTabs[title] = textRows;
  }

  return {
    ok: true,
    spreadsheetId: ss.getId(),
    title: ss.getName(),
    url: ss.getUrl(),
    tabTitles: tabTitles,
    rawTabs: rawTabs,
  };
}

function handleSyncWorkbook_(ss, payload) {
  var ensureTabs = Array.isArray(payload.ensureTabs) ? payload.ensureTabs : [];
  for (var i = 0; i < ensureTabs.length; i += 1) {
    var spec = ensureTabs[i];
    if (!spec || !spec.name) continue;
    var existing = ss.getSheetByName(spec.name);
    if (!existing) {
      existing = ss.insertSheet(spec.name);
      existing.setFrozenRows(1);
    }
    if (spec.hidden === true && !existing.isSheetHidden()) {
      existing.hideSheet();
    }
    if (Array.isArray(spec.headers) && spec.headers.length > 0 && existing.getLastRow() === 0) {
      existing.getRange(1, 1, 1, spec.headers.length).setValues([spec.headers]);
    }
  }

  var clearRanges = Array.isArray(payload.clearRanges) ? payload.clearRanges : [];
  for (var cIdx = 0; cIdx < clearRanges.length; cIdx += 1) {
    var cr = clearRanges[cIdx];
    if (!cr || !cr.tab) continue;
    var sheetToClear = ss.getSheetByName(cr.tab);
    if (!sheetToClear) continue;
    var lastRow = sheetToClear.getLastRow();
    var startRow = Math.max(1, Number(cr.startRow) || 2);
    var startCol = Math.max(1, Number(cr.startCol) || 1);
    var numCols = Math.max(1, Number(cr.numCols) || 1);
    if (lastRow >= startRow) {
      sheetToClear
        .getRange(startRow, startCol, lastRow - startRow + 1, numCols)
        .clearContent();
    }
  }

  var updates = Array.isArray(payload.updates) ? payload.updates : [];
  for (var uIdx = 0; uIdx < updates.length; uIdx += 1) {
    var up = updates[uIdx];
    if (!up || !up.tab || !Array.isArray(up.values) || up.values.length === 0) {
      continue;
    }
    var targetSheet = ss.getSheetByName(up.tab);
    if (!targetSheet) {
      targetSheet = ss.insertSheet(up.tab);
      targetSheet.setFrozenRows(1);
    }
    var padded = padGridRows_(up.values);
    if (padded.length === 0) continue;
    var rowStart = Math.max(1, Number(up.startRow) || 1);
    var colStart = Math.max(1, Number(up.startCol) || 1);
    targetSheet
      .getRange(rowStart, colStart, padded.length, padded[0].length)
      .setValues(padded);
  }

  SpreadsheetApp.flush();
  return {
    ok: true,
    spreadsheetId: ss.getId(),
    title: ss.getName(),
    url: ss.getUrl(),
    lastSyncedAt: new Date().toISOString(),
  };
}

function handleListDriveFiles_(payload, allowedFolderId) {
  var folderId = String(payload.folderId || '').trim();
  if (!folderId) throw new Error('Drive folderId is required.');
  assertAllowedFolder_(folderId, allowedFolderId);

  var includeSubfolders = payload.includeSubfolders !== false;
  var maxDepth = typeof payload.maxDepth === 'number' ? Math.max(0, Math.min(2, payload.maxDepth)) : 2;
  var maxFiles = typeof payload.maxFiles === 'number' ? Math.max(1, Math.min(100, payload.maxFiles)) : 100;

  var rootFolder = DriveApp.getFolderById(folderId);
  if (rootFolder.isTrashed()) {
    throw new Error('This Google Drive folder is currently in Trash.');
  }

  var queue = [{ folder: rootFolder, depth: 0, folderName: null }];
  var visited = {};
  visited[rootFolder.getId()] = true;
  var collected = [];

  while (queue.length > 0 && collected.length < maxFiles) {
    var current = queue.shift();
    var files = current.folder.getFiles();
    while (files.hasNext() && collected.length < maxFiles) {
      var f = files.next();
      if (f.isTrashed()) continue;
      var name = f.getName();
      var mimeType = f.getMimeType();
      var sizeBytes = f.getSize();
      if (!isSupportedStatementFile_(name, mimeType, sizeBytes)) continue;

      collected.push({
        id: f.getId(),
        name: name,
        mimeType: mimeType,
        sizeBytes: sizeBytes,
        modifiedTime: f.getLastUpdated().toISOString(),
        parentFolderName: current.folderName || undefined,
        webViewLink: f.getUrl(),
      });
    }

    if (includeSubfolders && current.depth < maxDepth) {
      var subs = current.folder.getFolders();
      while (subs.hasNext()) {
        var sub = subs.next();
        var subId = sub.getId();
        if (!sub.isTrashed() && !visited[subId]) {
          visited[subId] = true;
          queue.push({ folder: sub, depth: current.depth + 1, folderName: sub.getName() });
        }
      }
    }
  }

  collected.sort(function (a, b) {
    return b.modifiedTime.localeCompare(a.modifiedTime);
  });

  return {
    ok: true,
    folderId: rootFolder.getId(),
    folderName: rootFolder.getName(),
    folderUrl: rootFolder.getUrl(),
    files: collected,
  };
}

function sanitizeCell_(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value;
  var text = String(value).replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]/g, '');
  if (text.charAt(0) === "'") return text;
  if (
    /^[=+\\-@\\t\\r]/.test(text) ||
    /^[ \\n\\u00A0]*[=+\\-@\\t\\r]/.test(text) ||
    /^[=+\\-@\\t\\r]/.test(text.replace(/^\\s+/, ''))
  ) {
    return "'" + text;
  }
  return text;
}

function trimQuickAddText_(value, maxLen) {
  if (value === null || value === undefined) return '';
  var text = String(value).trim();
  if (text.length > maxLen) return text.slice(0, maxLen);
  return text;
}

function validateQuickAddDate_(value, tz) {
  var raw = trimQuickAddText_(value, 10);
  if (!raw) {
    raw = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  }
  var match = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(raw);
  if (!match) throw new Error('Invalid quick-add date (YYYY-MM-DD).');
  var year = Number(match[1]);
  var month = Number(match[2]);
  var day = Number(match[3]);
  var parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new Error('Invalid quick-add date (YYYY-MM-DD).');
  }
  return raw;
}

function handleAppendQuickAdd_(ss, payload) {
  var rawAmount = payload.amount;
  var amount;
  if (typeof rawAmount === 'number') {
    amount = rawAmount;
  } else {
    var amountText = String(rawAmount === null || rawAmount === undefined ? '' : rawAmount)
      .trim()
      .replace(/^(?:SGD|S\\$|\\$)\\s*/i, '')
      .replace(/,/g, '');
    if (!/^\\d+(\\.\\d+)?$/.test(amountText)) {
      throw new Error('Invalid quick-add amount.');
    }
    amount = Number(amountText);
  }
  if (!isFinite(amount) || amount <= 0 || amount > 1000000) {
    throw new Error('Invalid quick-add amount.');
  }
  amount = Math.round(amount * 100) / 100;
  if (amount <= 0) throw new Error('Invalid quick-add amount.');

  var tz = ss.getSpreadsheetTimeZone() || 'UTC';
  var dateText = validateQuickAddDate_(payload.date, tz);

  var rawType = trimQuickAddText_(payload.type, 20).toLowerCase();
  var type = 'Expense';
  if (rawType === 'income') {
    type = 'Income';
  } else if (rawType === 'savings') {
    type = 'Savings';
  } else if (rawType && rawType !== 'expense') {
    throw new Error('Invalid quick-add type.');
  }

  var merchant = trimQuickAddText_(payload.merchant, 120) || trimQuickAddText_(payload.note, 120);
  if (!merchant) throw new Error('Quick-add merchant is required.');
  var category = trimQuickAddText_(payload.category, 60) || 'Shopping';
  var note = trimQuickAddText_(payload.note, 120) || merchant;
  var card =
    trimQuickAddText_(payload.card, 60) || trimQuickAddText_(payload.account, 60);
  var source = trimQuickAddText_(payload.source, 60) || 'Apple Pay';
  var owner = trimQuickAddText_(payload.owner, 60);
  var subcategory = trimQuickAddText_(payload.subcategory, 60);
  var suppliedExternalRef = trimQuickAddText_(payload.externalRef, 120);
  var externalRef = suppliedExternalRef || 'shortcut-' + Utilities.getUuid();

  var cache = null;
  try {
    cache = CacheService.getScriptCache();
  } catch (cacheErr) {
    cache = null;
  }
  var cacheKey = 'mqa:' + externalRef;
  var sigCacheKey = suppliedExternalRef
    ? ''
    : 'mqa:sig:' +
      [
        dateText,
        amount.toFixed(2),
        merchant.toLowerCase().replace(/\\s+/g, ' ').trim(),
        card.toLowerCase().replace(/\\s+/g, ' ').trim(),
      ].join('|');
  if (cache && (cache.get(cacheKey) || (sigCacheKey && cache.get(sigCacheKey)))) {
    return {
      ok: true,
      appended: false,
      duplicate: true,
      externalRef: externalRef,
    };
  }

  var sheet = ss.getSheetByName('Transactions');
  if (!sheet) {
    throw new Error('Transactions tab not found. Connect Meridian once to create it.');
  }

  var transactionId = 'txn-' + Utilities.getUuid().slice(0, 8);
  var row = [
    sanitizeCell_(transactionId),
    sanitizeCell_(dateText),
    sanitizeCell_(type),
    sanitizeCell_(category),
    sanitizeCell_(amount),
    sanitizeCell_(note),
    '',
    '',
    sanitizeCell_(card),
    sanitizeCell_(source),
    sanitizeCell_(externalRef),
    sanitizeCell_('Cleared'),
    sanitizeCell_(subcategory),
    sanitizeCell_(owner),
  ];
  sheet.appendRow(row);
  if (cache) {
    try {
      cache.put(cacheKey, '1', 21600);
      if (sigCacheKey) {
        cache.put(sigCacheKey, '1', 60);
      }
    } catch (putErr) {
      // Best-effort recent idempotency; append already succeeded.
    }
  }

  return {
    ok: true,
    appended: true,
    duplicate: false,
    transactionId: transactionId,
    externalRef: externalRef,
  };
}

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var bodyText = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(bodyText);
    var action = String(payload && payload.action || '');
    var suppliedShortcutToken = String(payload && payload.shortcutToken || '').trim();

    if (action === 'appendQuickAdd' || suppliedShortcutToken) {
      var expectedShortcutToken = String(
        props.getProperty('MERIDIAN_SHORTCUT_TOKEN') || '',
      ).trim();
      if (expectedShortcutToken.length < 32) {
        return jsonOut_({
          ok: false,
          error: 'MERIDIAN_SHORTCUT_TOKEN script property (32+ chars) is not configured.',
        });
      }
      if (action !== 'appendQuickAdd') {
        return jsonOut_({
          ok: false,
          error: 'Shortcut token only permits appendQuickAdd.',
        });
      }
      if (!constantTimeEquals_(suppliedShortcutToken, expectedShortcutToken)) {
        return jsonOut_({ ok: false, error: 'Unauthorized shortcut token.' });
      }
      var shortcutSs = SpreadsheetApp.getActiveSpreadsheet();
      if (!shortcutSs) {
        return jsonOut_({
          ok: false,
          error: 'Deploy this script as a bound script from inside your Google Sheet (Extensions -> Apps Script).',
        });
      }
      return jsonOut_(handleAppendQuickAdd_(shortcutSs, payload));
    }

    var expectedSecret = String(props.getProperty('MERIDIAN_BRIDGE_SECRET') || '').trim();
    var allowedFolderId = String(props.getProperty('MERIDIAN_ALLOWED_FOLDER_ID') || '').trim();

    if (expectedSecret.length < 32) {
      return jsonOut_({
        ok: false,
        error: 'MERIDIAN_BRIDGE_SECRET script property (32+ chars) is not configured.',
      });
    }

    if (!payload || !constantTimeEquals_(String(payload.secret || '').trim(), expectedSecret)) {
      return jsonOut_({ ok: false, error: 'Unauthorized bridge secret.' });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) {
      return jsonOut_({
        ok: false,
        error: 'Deploy this script as a bound script from inside your Google Sheet (Extensions -> Apps Script).',
      });
    }

    if (action === 'ping') {
      var sheets = ss.getSheets();
      var names = [];
      for (var i = 0; i < sheets.length; i += 1) {
        names.push(sheets[i].getName());
      }
      return jsonOut_({
        ok: true,
        spreadsheetId: ss.getId(),
        title: ss.getName(),
        url: ss.getUrl(),
        tabTitles: names,
        driveReady: true,
        allowedFolderLocked: Boolean(allowedFolderId),
      });
    }

    if (action === 'fetchWorkbook') {
      return jsonOut_(handleFetchWorkbook_(ss));
    }

    if (action === 'syncWorkbook' || action === 'repairWorkbook') {
      return jsonOut_(handleSyncWorkbook_(ss, payload));
    }

    if (action === 'verifyDriveFolder') {
      var vfId = String(payload.folderId || '').trim();
      if (!vfId) throw new Error('Drive folderId is required.');
      assertAllowedFolder_(vfId, allowedFolderId);
      var folder = DriveApp.getFolderById(vfId);
      if (folder.isTrashed()) {
        throw new Error('This Google Drive folder is currently in Trash.');
      }
      return jsonOut_({
        ok: true,
        folderId: folder.getId(),
        folderName: folder.getName(),
        folderUrl: folder.getUrl(),
      });
    }

    if (action === 'listDriveFiles') {
      return jsonOut_(handleListDriveFiles_(payload, allowedFolderId));
    }

    if (action === 'downloadDriveFile') {
      var dfFolderId = String(payload.folderId || '').trim();
      var dfFileId = String(payload.fileId || '').trim();
      if (!dfFolderId || !dfFileId) {
        throw new Error('folderId and fileId are required.');
      }
      assertAllowedFolder_(dfFolderId, allowedFolderId);
      var matchedFile = folderContainsFile_(dfFolderId, dfFileId, true, 2);
      if (!matchedFile) {
        throw new Error('File does not reside in the linked Drive statement folder.');
      }
      var size = matchedFile.getSize();
      if (size > MERIDIAN_MAX_DRIVE_FILE_BYTES) {
        throw new Error('File exceeds the 25 MB safety limit.');
      }
      var blob = matchedFile.getBlob();
      return jsonOut_({
        ok: true,
        id: matchedFile.getId(),
        name: matchedFile.getName(),
        mimeType: matchedFile.getMimeType() || blob.getContentType(),
        sizeBytes: size,
        base64: Utilities.base64Encode(blob.getBytes()),
      });
    }

    return jsonOut_({ ok: false, error: 'Unsupported bridge action: ' + action });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: err && err.message ? String(err.message) : 'Apps Script bridge error.',
    });
  }
}
`;
