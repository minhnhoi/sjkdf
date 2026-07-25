// Markdown-lite: **bold**, *italic*, `code`, autolink URL, giữ xuống dòng,
// highlight @mention. Không dùng thư viện để nhẹ + kiểm soát an toàn XSS
// (không parse HTML, chỉ tạo React node).
import React from 'react';

const URL_RE = /https?:\/\/[^\s<)]+/g;
const MENTION_RE = /@[\p{L}0-9._-]+/gu;

function tokenize(text) {
  const tokens = [];
  let i = 0;
  const push = (t) => tokens.push(t);
  const src = String(text || '');
  while (i < src.length) {
    // code `...`
    if (src[i] === '`') {
      const end = src.indexOf('`', i + 1);
      if (end > i) { push({ type: 'code', v: src.slice(i + 1, end) }); i = end + 1; continue; }
    }
    // bold **...**
    if (src[i] === '*' && src[i + 1] === '*') {
      const end = src.indexOf('**', i + 2);
      if (end > i) { push({ type: 'bold', v: src.slice(i + 2, end) }); i = end + 2; continue; }
    }
    // italic *...*
    if (src[i] === '*') {
      const end = src.indexOf('*', i + 1);
      if (end > i && src[end + 1] !== '*') { push({ type: 'italic', v: src.slice(i + 1, end) }); i = end + 1; continue; }
    }
    // fallback: gom text đến ký tự đặc biệt kế tiếp
    let j = i + 1;
    while (j < src.length && !['`', '*'].includes(src[j])) j++;
    push({ type: 'text', v: src.slice(i, j) });
    i = j;
  }
  return tokens;
}

function renderTextWithLinksAndMentions(text, keyPrefix) {
  // Tách theo URL trước, sau đó tách theo mention
  const parts = [];
  let last = 0;
  const src = String(text || '');
  src.replace(URL_RE, (m, off) => {
    if (off > last) parts.push({ type: 'plain', v: src.slice(last, off) });
    parts.push({ type: 'link', v: m });
    last = off + m.length;
    return m;
  });
  if (last < src.length) parts.push({ type: 'plain', v: src.slice(last) });
  const out = [];
  parts.forEach((p, i) => {
    if (p.type === 'link') {
      out.push(<a key={`${keyPrefix}-l-${i}`} href={p.v} target="_blank" rel="noopener noreferrer">{p.v}</a>);
      return;
    }
    let l = 0;
    const s = p.v;
    s.replace(MENTION_RE, (m, off) => {
      if (off > l) out.push(<span key={`${keyPrefix}-t-${i}-${l}`}>{s.slice(l, off)}</span>);
      out.push(<span className="feed-mention" key={`${keyPrefix}-m-${i}-${off}`}>{m}</span>);
      l = off + m.length;
      return m;
    });
    if (l < s.length) out.push(<span key={`${keyPrefix}-t-${i}-end`}>{s.slice(l)}</span>);
  });
  return out;
}

export function MarkdownLite({ text }) {
  if (!text) return null;
  const lines = String(text).split('\n');
  return (
    <>
      {lines.map((line, li) => {
        const tokens = tokenize(line);
        return (
          <React.Fragment key={li}>
            {tokens.map((tk, ti) => {
              const k = `${li}-${ti}`;
              if (tk.type === 'code') return <code key={k} className="md-code">{tk.v}</code>;
              if (tk.type === 'bold') return <strong key={k}>{renderTextWithLinksAndMentions(tk.v, k)}</strong>;
              if (tk.type === 'italic') return <em key={k}>{renderTextWithLinksAndMentions(tk.v, k)}</em>;
              return <React.Fragment key={k}>{renderTextWithLinksAndMentions(tk.v, k)}</React.Fragment>;
            })}
            {li < lines.length - 1 && <br />}
          </React.Fragment>
        );
      })}
    </>
  );
}

export default MarkdownLite;
