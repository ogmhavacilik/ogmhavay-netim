import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs/promises';
import { createServer as createViteServer } from 'vite';
import { setGlobalDispatcher, Agent } from 'undici';

setGlobalDispatcher(new Agent({
  headersTimeout: 90000,
  bodyTimeout: 90000,
  connectTimeout: 30000,
  keepAliveTimeout: 30000,
  keepAliveMaxTimeout: 90000,
  pipelining: 0
}));

const LOG_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbxOb6NpAHss8wBnsi-5Oe3iJ6a-zgCnxjovYUUvkSVKKm0rX9IuSdh34EJkuGkPLjzH-w/exec';
const MAIL_LOG_SHEET_ID = '1Fw-l_O3vW45_TZs9GPQ19dt_NF0LagyWez4mVBvu6Bg';
const DATA_DIR = path.join(process.cwd(), '.data');
const INBOX_STORE_PATH = path.join(DATA_DIR, 'inbox-logs.json');
const PLANNED_MAINT_STORE_PATH = path.join(DATA_DIR, 'planned-maintenance.json');

async function ensureDataDir() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch {
    // ignore
  }
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const content = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(content);
    return parsed as T;
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath: string, data: unknown): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

async function postToAppsScript(url: string, payload: Record<string, any>): Promise<{ success: boolean; data: any }> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'follow',
      signal: AbortSignal.timeout(45000),
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });
    if (!response.ok) return { success: false, data: null };
    const rawText = await response.text();
    if (rawText.includes('<!DOCTYPE html>') || rawText.includes('<html')) {
      return { success: false, data: null };
    }
    try {
      const parsed = JSON.parse(rawText);
      return { success: true, data: parsed };
    } catch {
      return { success: true, data: rawText };
    }
  } catch (err) {
    console.warn('Apps Script request warning:', err);
    return { success: false, data: null };
  }
}

function getInboxSignature(item: any): string {
  const id = String(item?.id || '').trim();
  const k = String(item?.kuyrukNo || '').trim().toUpperCase();
  const col = String(item?.kolon || '').trim().toUpperCase();
  const msg = String(item?.mesaj || '').trim();
  const t = String(item?.tarih || '').trim();
  if (id && !id.startsWith('legacy_') && !id.startsWith('sheet_')) return `id:${id}`;
  return `${t}|${k}|${col}|${msg}`;
}

function getInboxContentSignature(item: any): string {
  const k = String(item?.kuyrukNo || '').trim().toUpperCase();
  const col = String(item?.kolon || '').trim().toUpperCase();
  const msg = String(item?.mesaj || '').trim();
  const t = String(item?.tarih || '').trim();
  return `${t}|${k}|${col}|${msg}`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json({ limit: '20mb' }));

  // In-memory cache and request deduplication for read-heavy Google Apps Script endpoints
  interface CacheEntry {
    data: any;
    status: number;
    timestamp: number;
  }
  const proxyCache = new Map<string, CacheEntry>();
  const inFlightRequests = new Map<string, Promise<{ success: boolean; data: any; status: number }>>();

  const READ_ACTIONS = new Set([
    'getAircraftData',
    'getAircraftSpecificData',
    'getAT802BakimTakipData',
    'get_init_data',
    'get_attendance',
    'onGetAdminPanelData',
    'getEnvanterLogs',
    'fetchHistory',
    'get_data',
    'getFileMetadata',
    'getVersionHistory',
    'getSurumGecmisi',
    'getFileLastUpdated',
    'getInboxNotifications',
    'getPlannedMaintenance'
  ]);

  // --- GELEN KUTUSU PERSISTENCE API (server.ts <-> "hava araçları durum logkayıt" -> "Gelen Kutusu" sayfası) ---
  app.get('/api/inbox', async (_req, res) => {
    try {
      const localItems = await readJsonFile<any[]>(INBOX_STORE_PATH, []);
      let remoteItems: any[] = [];

      const remoteRes = await postToAppsScript(LOG_SCRIPT_URL, {
        action: 'getInboxNotifications',
        sheetId: MAIL_LOG_SHEET_ID
      });

      if (remoteRes.success && remoteRes.data) {
        const d = remoteRes.data?.data ?? remoteRes.data;
        if (Array.isArray(d)) {
          remoteItems = d;
        } else if (Array.isArray(d?.items)) {
          remoteItems = d.items;
        }
      }

      const mergedMap = new Map<string, any>();
      [...remoteItems, ...localItems].forEach(item => {
        if (!item || !item.mesaj) return;
        const sig = getInboxSignature(item);
        const itemIsRead = Boolean(item.isRead) || String(item.durum || '').toUpperCase() === 'OKUNDU';
        const existing = mergedMap.get(sig);
        if (!existing) {
          mergedMap.set(sig, {
            ...item,
            isRead: itemIsRead,
            durum: itemIsRead ? 'OKUNDU' : 'OKUNMADI'
          });
        } else if (itemIsRead && !existing.isRead) {
          mergedMap.set(sig, {
            ...existing,
            isRead: true,
            durum: 'OKUNDU',
            readAt: item.readAt || existing.readAt
          });
        }
      });

      const merged = Array.from(mergedMap.values()).slice(0, 500);
      const hasReadChange = merged.some((m, idx) => {
        const l = localItems[idx];
        return !l || Boolean(l.isRead) !== Boolean(m.isRead) || getInboxSignature(l) !== getInboxSignature(m);
      });
      if (merged.length !== localItems.length || hasReadChange) {
        await writeJsonFile(INBOX_STORE_PATH, merged);
      }

      res.json({ success: true, items: merged });
    } catch (error) {
      console.error('GET /api/inbox error:', error);
      const localItems = await readJsonFile<any[]>(INBOX_STORE_PATH, []);
      res.json({ success: true, items: localItems });
    }
  });

  app.post('/api/inbox', async (req, res) => {
    try {
      const incoming: any[] = Array.isArray(req.body?.items) ? req.body.items : [];
      if (incoming.length === 0) {
        return res.json({ success: true, savedCount: 0, sheetSynced: true });
      }

      const localItems = await readJsonFile<any[]>(INBOX_STORE_PATH, []);
      const existingSigs = new Set(localItems.map(getInboxSignature));
      const newlyAdded = incoming
        .filter(item => {
          if (!item || !item.mesaj) return false;
          const sig = getInboxSignature(item);
          if (existingSigs.has(sig)) return false;
          existingSigs.add(sig);
          return true;
        })
        .map(item => {
          const itemIsRead = Boolean(item.isRead) || String(item.durum || '').toUpperCase() === 'OKUNDU';
          return {
            ...item,
            isRead: itemIsRead,
            durum: itemIsRead ? 'OKUNDU' : 'OKUNMADI'
          };
        });

      const updatedLocal = [...newlyAdded, ...localItems].slice(0, 500);
      await writeJsonFile(INBOX_STORE_PATH, updatedLocal);

      // Sync to Google Sheet ("hava araçları durum logkayıt" -> "Gelen Kutusu" sayfası)
      const itemsToPush = newlyAdded.length > 0 ? newlyAdded : incoming;
      const scriptRes = await postToAppsScript(LOG_SCRIPT_URL, {
        action: 'saveInboxNotifications',
        sheetId: MAIL_LOG_SHEET_ID,
        sheetName: 'Gelen Kutusu',
        items: itemsToPush
      });

      const sheetSynced = Boolean(scriptRes.success && scriptRes.data?.success !== false);
      res.json({
        success: true,
        savedCount: newlyAdded.length,
        totalCount: updatedLocal.length,
        sheetSynced
      });
    } catch (error) {
      console.error('POST /api/inbox error:', error);
      res.status(500).json({ success: false, error: 'Gelen kutusu kaydedilirken hata oluştu.' });
    }
  });

  app.post('/api/inbox/read', async (req, res) => {
    try {
      const ids: string[] | undefined = Array.isArray(req.body?.ids) && req.body.ids.length > 0
        ? req.body.ids.slice(0, 1000).map((id: unknown) => String(id).trim()).filter(Boolean)
        : undefined;
      const signatures: string[] | undefined = Array.isArray(req.body?.signatures) && req.body.signatures.length > 0
        ? req.body.signatures.slice(0, 1000).map((sig: unknown) => String(sig).trim()).filter(Boolean)
        : undefined;
      const markAll = Boolean(req.body?.markAll) || (!ids && !signatures);
      const idSet = ids ? new Set(ids) : null;
      const sigSet = signatures ? new Set(signatures) : null;
      const readAt = new Date().toISOString();

      const localItems = await readJsonFile<any[]>(INBOX_STORE_PATH, []);
      let updatedCount = 0;
      const updatedLocal = localItems.map(item => {
        const itemId = String(item?.id || '').trim();
        const itemSig = getInboxContentSignature(item);
        const matches = markAll || Boolean(idSet && idSet.has(itemId)) || Boolean(sigSet && sigSet.has(itemSig));
        const alreadyOkundu = Boolean(item?.isRead) && String(item?.durum || '').toUpperCase() === 'OKUNDU';
        if (matches && !alreadyOkundu) {
          updatedCount++;
          return { ...item, isRead: true, durum: 'OKUNDU', readAt: item?.readAt || readAt };
        }
        return item;
      });
      await writeJsonFile(INBOX_STORE_PATH, updatedLocal);

      const scriptRes = await postToAppsScript(LOG_SCRIPT_URL, {
        action: 'markInboxNotificationsRead',
        sheetId: MAIL_LOG_SHEET_ID,
        sheetName: 'Gelen Kutusu',
        markAll,
        ids: ids || [],
        signatures: signatures || []
      });

      res.json({
        success: true,
        updatedCount,
        sheetSynced: Boolean(scriptRes.success && scriptRes.data?.success !== false)
      });
    } catch (error) {
      console.error('POST /api/inbox/read error:', error);
      res.status(500).json({ success: false, error: 'Gelen kutusu okundu olarak işaretlenemedi.' });
    }
  });

  // --- PLANLI BAKIM TAKİP CETVELİ PERSISTENCE API ("Planlı bakım tarihleri verisi") ---
  const PLANNED_MAINT_SHEET_NAME = 'Planlı bakım tarihleri verisi';

  app.get('/api/planned-maintenance', async (_req, res) => {
    try {
      const remoteRes = await postToAppsScript(LOG_SCRIPT_URL, {
        action: 'getPlannedMaintenance',
        sheetId: MAIL_LOG_SHEET_ID,
        sheetName: PLANNED_MAINT_SHEET_NAME
      });

      const remoteSucceeded = Boolean(remoteRes.success && remoteRes.data && remoteRes.data.success !== false);
      if (remoteSucceeded) {
        const d = remoteRes.data?.data ?? remoteRes.data;
        const remoteItems = Array.isArray(d) ? d : (Array.isArray(d?.items) ? d.items : null);
        if (remoteItems !== null) {
          await writeJsonFile(PLANNED_MAINT_STORE_PATH, remoteItems);
          return res.json({ success: true, items: remoteItems, source: 'sheet' });
        }
      }

      const localItems = await readJsonFile<any[]>(PLANNED_MAINT_STORE_PATH, []);
      res.json({ success: true, items: localItems, source: 'cache' });
    } catch (error) {
      console.error('GET /api/planned-maintenance error:', error);
      const localItems = await readJsonFile<any[]>(PLANNED_MAINT_STORE_PATH, []);
      res.json({ success: true, items: localItems, source: 'cache' });
    }
  });

  app.post('/api/planned-maintenance', async (req, res) => {
    try {
      const items: any[] = Array.isArray(req.body?.items) ? req.body.items : [];
      await writeJsonFile(PLANNED_MAINT_STORE_PATH, items);

      const scriptRes = await postToAppsScript(LOG_SCRIPT_URL, {
        action: 'savePlannedMaintenance',
        sheetId: MAIL_LOG_SHEET_ID,
        sheetName: PLANNED_MAINT_SHEET_NAME,
        items
      });

      res.json({
        success: true,
        count: items.length,
        sheetSynced: Boolean(scriptRes.success && scriptRes.data?.success !== false)
      });
    } catch (error) {
      console.error('POST /api/planned-maintenance error:', error);
      res.status(500).json({ success: false, error: 'Planlı bakım verileri kaydedilemedi.' });
    }
  });

  // Proxy endpoint for Google Apps Script
  app.post('/api/proxy', async (req, res) => {
    const { url, body, method = 'POST' } = req.body;

    if (!url) {
      return res.status(400).json({ success: false, error: 'URL is required' });
    }

    const action = body && typeof body === 'object' ? body.action : undefined;
    const bypassCache = body && typeof body === 'object' ? Boolean(body.bypassCache || body.nocache || body.force) : false;
    const isReadAction = action && READ_ACTIONS.has(action);
    const serializedBody = typeof body === 'string' ? body : JSON.stringify(body || {});
    const cacheKey = `${method.toUpperCase()}:${url}:${serializedBody}`;

    // 1. Invalidate cache on mutations or when bypassCache is requested
    if ((action && !isReadAction) || bypassCache) {
      for (const key of proxyCache.keys()) {
        if (key.includes(url)) {
          proxyCache.delete(key);
        }
      }
    }

    // 2. Check read cache (skipped if bypassCache is true)
    if (isReadAction && !bypassCache) {
      const cached = proxyCache.get(cacheKey);
      const ttl = action === 'get_attendance' ? 60000 : 25000;
      if (cached && (Date.now() - cached.timestamp < ttl)) {
        return res.status(200).json({
          success: true,
          data: cached.data,
          status: cached.status,
          cached: true
        });
      }
    }

    // 3. Deduplicate in-flight requests
    if (isReadAction && inFlightRequests.has(cacheKey)) {
      try {
        const result = await inFlightRequests.get(cacheKey)!;
        return res.status(200).json(result);
      } catch {
        // If in-flight fails, continue to execute fresh attempt
      }
    }

    const executeFetch = async (): Promise<{ success: boolean; data: any; status: number }> => {
      let targetUrl = url;
      const fetchOptions: RequestInit = {
        redirect: 'follow',
        signal: AbortSignal.timeout(90000)
      };

      if (method.toUpperCase() === 'GET') {
        fetchOptions.method = 'GET';
        if (body && typeof body === 'object') {
          const params = new URLSearchParams();
          Object.keys(body).forEach(k => {
            if (body[k] !== undefined && body[k] !== null) {
              params.append(k, String(body[k]));
            }
          });
          targetUrl = url.includes('?') ? `${url}&${params.toString()}` : `${url}?${params.toString()}`;
        }
      } else {
        fetchOptions.method = 'POST';
        fetchOptions.headers = {
          'Content-Type': 'text/plain;charset=utf-8',
        };
        fetchOptions.body = serializedBody;
      }

      let response: Response | undefined;
      let parsedData: any = null;

      const maxAttempts = isReadAction ? 2 : 1;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          response = await fetch(targetUrl, fetchOptions);

          if (response.ok) {
            const rawText = await response.text();
            const isHtml = rawText.includes('<!DOCTYPE html>') || rawText.includes('<html') || rawText.includes('Google Docs');
            if (isHtml) {
              return {
                success: false,
                data: null,
                status: 200
              };
            }
            try {
              parsedData = JSON.parse(rawText);
            } catch {
              parsedData = rawText;
            }
            break;
          } else {
            if (response.status !== 429 && response.status >= 400 && response.status < 500) {
              break;
            }
          }
        } catch {
          if (attempt === 2) {
            return {
              success: false,
              data: null,
              status: 504
            };
          }
        }

        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 800));
        }
      }

      if (parsedData !== null) {
        const status = response ? response.status : 200;
        if (isReadAction) {
          proxyCache.set(cacheKey, { data: parsedData, status, timestamp: Date.now() });
        }
        return {
          success: true,
          data: parsedData,
          status
        };
      }

      return {
        success: false,
        data: null,
        status: response ? response.status : 504
      };
    };

    try {
      if (isReadAction) {
        const reqPromise = executeFetch();
        inFlightRequests.set(cacheKey, reqPromise);
        try {
          const result = await reqPromise;
          return res.status(200).json(result);
        } finally {
          inFlightRequests.delete(cacheKey);
        }
      } else {
        const result = await executeFetch();
        return res.status(200).json(result);
      }
    } catch (error: any) {
      res.status(200).json({
        success: false,
        data: null,
        error: error instanceof Error ? error.message : 'Internal Server Error'
      });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use('/ogmhavay-netim', express.static(distPath));
    app.use(express.static(distPath));
    app.get(['/ogmhavay-netim/*all', '*all'], (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
