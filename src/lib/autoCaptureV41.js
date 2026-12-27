// Client helpers for Auto-Capture Bank/QRIS/VA keys & templates (Lar Finance V4.1).

export const CAPTURE_FUNCTION_PATH = '/functions/v1/capture-notification';

export function getCaptureEndpointUrl() {
  const baseUrl = String(import.meta.env?.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  if (!baseUrl) return '';
  return `${baseUrl}${CAPTURE_FUNCTION_PATH}`;
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function generateCaptureKeyPair() {
  const raw = new Uint8Array(20);
  crypto.getRandomValues(raw);
  const plainKey = `lf_${bytesToHex(raw)}`;
  const keyHash = await sha256Hex(plainKey);
  const keyPrefix = `${plainKey.slice(0, 7)}••••${plainKey.slice(-4)}`;
  return { plainKey, keyHash, keyPrefix };
}

export async function fetchActiveCaptureKey(supabase, userId) {
  if (!supabase || !userId) return { data: null, error: null };
  const { data, error } = await supabase
    .from('inbox_capture_keys')
    .select('id, key_prefix, label, is_active, last_used_at, capture_count, created_at, updated_at')
    .eq('user_id', userId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return { data: data || null, error };
}

export async function rotateCaptureKey(supabase, userId, label = 'HP Utama') {
  if (!supabase || !userId) {
    return { plainKey: '', record: null, error: new Error('Sesi pengguna tidak ditemukan') };
  }

  const pair = await generateCaptureKeyPair();

  // Deactivate previous keys first for this user
  const { error: deactivateErr } = await supabase
    .from('inbox_capture_keys')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_active', true);

  if (deactivateErr) {
    return { plainKey: '', record: null, error: deactivateErr };
  }

  const { data, error } = await supabase
    .from('inbox_capture_keys')
    .insert([{
      user_id: userId,
      key_hash: pair.keyHash,
      key_prefix: pair.keyPrefix,
      label: String(label || 'HP Utama').trim().slice(0, 48),
      is_active: true,
    }])
    .select('id, key_prefix, label, is_active, last_used_at, capture_count, created_at, updated_at')
    .single();

  if (error) {
    return { plainKey: '', record: null, error };
  }

  return { plainKey: pair.plainKey, record: data, error: null };
}

export async function revokeCaptureKey(supabase, userId, keyId) {
  if (!supabase || !userId || !keyId) {
    return { error: new Error('Data kunci tidak lengkap') };
  }

  const { error } = await supabase
    .from('inbox_capture_keys')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', keyId)
    .eq('user_id', userId);

  return { error };
}

export function buildMacroDroidBodyTemplate(keyValue = 'ISI_KUNCI_LF_DISINI') {
  return JSON.stringify(
    {
      key: keyValue,
      app: '[not_app_name]',
      title: '[not_title]',
      body: '[not_body]',
    },
    null,
    2
  );
}

export function buildGmailAppsScriptTemplate(endpointUrl = '', keyValue = 'ISI_KUNCI_LF_DISINI') {
  const safeEndpoint = String(endpointUrl || 'https://<project>.supabase.co/functions/v1/capture-notification');
  const safeKey = String(keyValue || 'ISI_KUNCI_LF_DISINI');

  return `// Lar Finance V4.1 — Auto-Capture Email Notifikasi Bank / E-Wallet
// Pasang Trigger: Time-driven -> Minutes timer -> Every 5 minutes

const LAR_ENDPOINT = '${safeEndpoint}';
const LAR_KEY = '${safeKey}';
const PROCESSED_LABEL = 'LarFinanceCaptured';

// Filter pengirim / kata kunci notifikasi transaksi bank Indonesia
const GMAIL_QUERY = 'is:unread -label:' + PROCESSED_LABEL + ' (QRIS OR "Virtual Account" OR "Transfer" OR "Pembayaran berhasil" OR "Dana masuk" OR from:(bca.co.id OR bankmandiri.co.id OR bri.co.id OR bni.co.id OR seabank.co.id OR jago.com OR gopay.co.id))';

function captureBankEmails() {
  const label = GmailApp.getUserLabelByName(PROCESSED_LABEL) || GmailApp.createLabel(PROCESSED_LABEL);
  const threads = GmailApp.search(GMAIL_QUERY, 0, 15);

  threads.forEach((thread) => {
    const messages = thread.getMessages();
    const last = messages[messages.length - 1];
    const subject = last.getSubject() || '';
    const plainBody = (last.getPlainBody() || '').slice(0, 1200);
    const from = last.getFrom() || 'Email Bank';

    try {
      const res = UrlFetchApp.fetch(LAR_ENDPOINT, {
        method: 'post',
        contentType: 'application/json',
        muteHttpExceptions: true,
        payload: JSON.stringify({
          key: LAR_KEY,
          app: from,
          title: subject,
          body: plainBody,
        }),
      });
      const code = res.getResponseCode();
      if (code >= 200 && code < 300) {
        thread.addLabel(label);
      }
    } catch (err) {
      Logger.log('Gagal kirim: ' + err);
    }
  });
}
`;
}
