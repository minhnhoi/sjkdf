/**
 * IMAP service wrapper around imapflow + mailparser + sanitize-html.
 * All functions accept a decrypted credentials object:
 *   { host, port, secure, user, password }
 */
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const sanitizeHtml = require('sanitize-html');

const CONNECT_TIMEOUT = Number(process.env.IMAP_FETCH_TIMEOUT_MS || 15000);

function normalizeAddress(value) {
  return String(value || '').trim().toLowerCase();
}

// So khớp "Email điều kiện (người nhận)" phải GIỮ NGUYÊN phần "+tag" của
// Gmail plus-addressing, nếu không thì mailbotptit+001@gmail.com và
// mailbotptit+002@gmail.com sẽ đều bị coi là cùng một địa chỉ và OTP bị
// chia sẻ chéo giữa các account. Ta chỉ:
//   - trim + lowercase
//   - gộp googlemail.com -> gmail.com để đồng nhất domain
//   - với gmail thì bỏ dấu '.' trong local-part (Gmail coi 'a.b' == 'ab'),
//     NHƯNG KHÔNG bỏ phần sau '+'.
function normalizeRecipientExact(value) {
  const addr = normalizeAddress(value);
  if (!addr || !addr.includes('@')) return addr;
  let [local, domain] = addr.split('@');
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') local = local.replace(/\./g, '');
  return `${local}@${domain}`;
}

function normalizeAllowedSenders(values = []) {
  if (!Array.isArray(values)) return [];
  return values.map(normalizeAddress).filter(Boolean);
}

function normalizeRecipients(values = []) {
  if (!Array.isArray(values)) return [];
  return values.map(normalizeRecipientExact).filter(Boolean);
}

function normalizePerson(person = {}) {
  const address = normalizeAddress(person.address);
  return {
    name: person.name || address || 'Unknown sender',
    address,
  };
}

function senderMatches(person, allowedSenders = []) {
  if (!allowedSenders.length) return true;
  const address = normalizeAddress(person && person.address);
  return !!address && allowedSenders.includes(address);
}

// Người nhận (To) khớp nếu có ít nhất một địa chỉ - sau khi normalize giữ
// nguyên +tag - nằm trong danh sách "Email điều kiện". Không có danh sách
// -> bỏ qua kiểm tra.
function recipientMatches(toList, recipients = []) {
  if (!recipients.length) return true;
  if (!Array.isArray(toList) || !toList.length) return false;
  return toList.some(p => {
    const norm = normalizeRecipientExact(p && p.address);
    return !!norm && recipients.includes(norm);
  });
}

function makeClient(creds) {
  const client = new ImapFlow({
    host: creds.host,
    port: Number(creds.port) || 993,
    secure: creds.secure !== false,
    auth: { user: creds.user, pass: creds.password },
    logger: false,
    socketTimeout: CONNECT_TIMEOUT,
    connectionTimeout: CONNECT_TIMEOUT,
    greetingTimeout: CONNECT_TIMEOUT,
  });
  client.on('error', (err) => {
    console.warn(`[imap] ${err && err.message ? err.message : err}`);
  });
  return client;
}

async function withMailbox(creds, mailbox, fn) {
  const client = makeClient(creds);
  let connected = false;
  try {
    await client.connect();
    connected = true;
    const lock = await client.getMailboxLock(mailbox || 'INBOX');
    try {
      return await fn(client);
    } finally {
      lock.release();
    }
  } finally {
    try { connected ? await client.logout() : await client.close(); } catch (_) {
      try { await client.close(); } catch (closeError) {
        console.warn(`[imap] close failed: ${closeError.message}`);
      }
    }
  }
}

async function testConnection(creds) {
  const client = makeClient(creds);
  let connected = false;
  try {
    await client.connect();
    connected = true;
    return true;
  } finally {
    try { connected ? await client.logout() : await client.close(); } catch (_) {
      try { await client.close(); } catch (closeError) {
        console.warn(`[imap] close failed: ${closeError.message}`);
      }
    }
  }
}

async function listRecentMails(creds, optsOrLimit = 25) {
  const opts = typeof optsOrLimit === 'number' ? { limit: optsOrLimit } : (optsOrLimit || {});
  const limit = Math.min(Number(opts.limit) || 25, 200);
  const sinceDate = opts.sinceDate ? new Date(opts.sinceDate) : null;
  const senders = normalizeAllowedSenders(opts.senders || []);
  return withMailbox(creds, 'INBOX', async (client) => {
    let uids = null;
    if (sinceDate) {
      try { uids = await client.search({ since: sinceDate }, { uid: true }); }
      catch (_) { uids = null; }
    }
    let source;
    if (uids && Array.isArray(uids)) {
      if (!uids.length) return [];
      const trimmed = uids.slice(-limit);
      source = { seq: trimmed, useUid: true };
    } else {
      const status = await client.status('INBOX', { messages: true });
      const total = status.messages || 0;
      if (!total) return [];
      const from = Math.max(1, total - limit + 1);
      source = { seq: `${from}:${total}`, useUid: false };
    }
    const items = [];
    for await (const msg of client.fetch(source.seq, { uid: true, envelope: true, flags: true, size: true }, { uid: source.useUid })) {
      const env = msg.envelope || {};
      const fromPerson = env.from && env.from[0] ? normalizePerson(env.from[0]) : normalizePerson();
      if (senders.length && !senders.includes(fromPerson.address)) continue;
      items.push({
        uid: msg.uid,
        from: fromPerson,
        to: (env.to || []).map(normalizePerson),
        subject: env.subject || '(không có tiêu đề)',
        date: env.date ? new Date(env.date).toISOString() : null,
        unread: !(msg.flags && msg.flags.has && msg.flags.has('\\Seen')),
        size: msg.size || 0,
      });
    }
    return items.reverse();
  });
}

async function getMailByUid(creds, uid) {
  return withMailbox(creds, 'INBOX', async (client) => {
    const msg = await client.fetchOne(uid, { source: true, envelope: true, flags: true }, { uid: true });
    if (!msg || !msg.source) return null;
    const parsed = await simpleParser(msg.source);

    let html = parsed.html || (parsed.textAsHtml ? parsed.textAsHtml : '');
    if (parsed.attachments && parsed.attachments.length && html) {
      for (const att of parsed.attachments) {
        if (att.cid && att.content) {
          const b64 = att.content.toString('base64');
          const dataUri = `data:${att.contentType};base64,${b64}`;
          const re = new RegExp(`cid:${att.cid.replace(/[.*+?^${}()|[\]\\\\]/g, '\\\\$&')}`, 'gi');
          html = html.replace(re, dataUri);
        }
      }
    }

    const safeHtml = sanitizeHtml(html || '', {
      allowedTags: sanitizeHtml.defaults.allowedTags.concat([
        'img', 'style', 'center', 'font', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'span', 'div', 'meta',
      ]),
      allowedAttributes: false,
      allowedSchemes: ['http', 'https', 'mailto', 'data', 'cid'],
      allowVulnerableTags: false,
      transformTags: {
        a: (tagName, attribs) => ({
          tagName: 'a',
          attribs: { ...attribs, target: '_blank', rel: 'noopener noreferrer' },
        }),
      },
    });

    return {
      uid,
      from: parsed.from ? normalizePerson(parsed.from.value[0]) : normalizePerson(),
      to: parsed.to ? parsed.to.value.map(normalizePerson) : [],
      cc: parsed.cc ? parsed.cc.value.map(normalizePerson) : [],
      subject: parsed.subject || '(không có tiêu đề)',
      date: parsed.date ? parsed.date.toISOString() : null,
      text: parsed.text || '',
      html: safeHtml,
      hasHtml: !!parsed.html,
    };
  });
}

const OTP_KEYWORDS = /(otp|code|verification|verify|mã|xác thực|passcode|one[-\s]?time)/i;

function extractOtp(text) {
  if (!text) return '';
  const cleaned = text.replace(/\s+/g, ' ');
  const near = cleaned.match(/(otp|code|verification|verify|mã|xác thực|passcode)[^\d]{0,20}(\d{4,8})/i);
  if (near && near[2]) return near[2];
  const any = cleaned.match(/\b(\d{4,8})\b/);
  return any ? any[1] : '';
}

async function fetchLatestOtp(creds, { maxScan = 15, allowedSenders = [], conditionalRecipients = [] } = {}) {
  const senderAllowList = normalizeAllowedSenders(allowedSenders);
  const recipientAllowList = normalizeRecipients(conditionalRecipients);
  const mails = await listRecentMails(creds, maxScan);
  for (const m of mails) {
    if (!senderMatches(m.from, senderAllowList)) continue;
    // Nếu có danh sách "Email điều kiện" và envelope đã cho biết 'to',
    // loại sớm nếu không khớp exact (không bị strip +tag).
    if (recipientAllowList.length && Array.isArray(m.to) && m.to.length
        && !recipientMatches(m.to, recipientAllowList)) continue;
    const full = await getMailByUid(creds, m.uid);
    if (!full) continue;
    if (!senderMatches(full.from, senderAllowList)) continue;
    // Sau khi parse full mail: BẮT BUỘC có recipient khớp exact nếu có
    // danh sách điều kiện. Không có 'to' hợp lệ -> loại (an toàn hơn).
    if (recipientAllowList.length) {
      if (!Array.isArray(full.to) || !full.to.length) continue;
      if (!recipientMatches(full.to, recipientAllowList)) continue;
    }
    const haystack = `${m.subject}\n${full.text || ''}`;
    if (!OTP_KEYWORDS.test(haystack) && !/\b\d{4,8}\b/.test(haystack)) continue;
    const code = extractOtp(haystack);
    if (code) {
      return {
        code,
        from: full.from ? full.from.address : '',
        fromName: full.from ? full.from.name : '',
        subject: full.subject,
        receivedAt: full.date,
        uid: m.uid,
      };
    }
  }
  return null;
}

module.exports = { testConnection, listRecentMails, getMailByUid, fetchLatestOtp, extractOtp };
