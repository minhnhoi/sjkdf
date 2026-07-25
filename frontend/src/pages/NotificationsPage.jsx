import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Container, Row, Col, Tab, Nav, Form, Button, Badge, InputGroup, Spinner, Overlay, Popover, Modal, Dropdown } from 'react-bootstrap';
import {
  FiSend, FiUsers, FiMessageCircle, FiBell, FiShield, FiSearch,
  FiAlertTriangle, FiLock, FiKey, FiInfo, FiCornerUpLeft,
  FiImage, FiSmile, FiX, FiThumbsUp, FiMoreHorizontal, FiEdit3, FiClock, FiSlash,
  FiTrash2, FiBookmark, FiChevronDown, FiChevronUp,
} from 'react-icons/fi';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { messagesApi } from '../api/messages';
import useRealtime from '../hooks/useRealtime';
import AppLayout from '../components/layout/AppLayout';
import UserAvatar from '../components/common/UserAvatar';
import UserProfileModal from '../components/common/UserProfileModal';
import { ICON_LIST } from '../utils/iconLibrary';
import { GiftPicker, AnimatedGift } from '../components/chat/GiftPicker';
import { IconPicker } from '../components/chat/IconPicker';
import { CloudinaryUploader } from '../components/chat/CloudinaryUploader';
import { uploadToCloudinary } from '../api/cloudinary';

// Helper dùng chung cho các composer (Feed / Edit / Chat).
// Nhận file từ <input type="file">, upload thẳng lên Cloudinary rồi
// trả về secure_url. Không bao giờ nhúng base64 vào body/imageUrl nữa —
// mọi ảnh/video của thông báo & chat đều phải nằm trong kho Cloudinary.
async function uploadPickedFile(e, { folder, setImageUrl, setBusy, maxMB = 25 }) {
  const f = e.target.files?.[0];
  e.target.value = '';
  if (!f) return;
  if (f.size > maxMB * 1024 * 1024) {
    alert(`Tệp quá lớn (tối đa ${maxMB}MB)`);
    return;
  }
  try {
    setBusy && setBusy(true);
    const att = await uploadToCloudinary(f, { folder });
    setImageUrl(att.url || att.secure_url || '');
  } catch (err) {
    console.error('[upload] Cloudinary failed', err);
    alert(err?.response?.data?.message || err.message || 'Upload Cloudinary thất bại');
  } finally {
    setBusy && setBusy(false);
  }
}

// ============================================================
// Bảng tin chung (Facebook-style feed) + DM Admin↔User
// ============================================================

const fmtTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const diff = (now - d) / 1000;
  if (diff < 60) return 'vừa xong';
  if (diff < 3600) return `${Math.floor(diff / 60)} phút`;
  if (diff < 86400 && d.toDateString() === now.toDateString()) return `${Math.floor(diff / 3600)} giờ`;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
};

// EMOJI_SET giờ được thay bằng ICON_LIST (120+ icon) từ utils/iconLibrary.
const EMOJI_SET = ICON_LIST;
const REACTION_SET = [
  { emoji: '👍', label: 'Thích' },
  { emoji: '❤️', label: 'Yêu thích' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '😮', label: 'Wow' },
  { emoji: '😢', label: 'Buồn' },
  { emoji: '😡', label: 'Phẫn nộ' },
];

// -------- helpers reactions summary --------
const summarizeReactions = (reactions = []) => {
  const map = new Map();
  for (const r of reactions) map.set(r.emoji, (map.get(r.emoji) || 0) + 1);
  const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e);
  return { top, total: reactions.length };
};
const myReactionOf = (reactions = [], meId) => {
  const r = reactions.find((x) => String(x.userId) === String(meId));
  return r ? r.emoji : null;
};

// Context để mọi <RichText> / avatar / tên trong feed đều mở được modal hồ sơ.
const MentionContext = React.createContext({ open: () => {} });
const useOpenProfile = () => React.useContext(MentionContext).open;


const RichText = ({ text, onMentionClick }) => {
  const openFromCtx = useOpenProfile();
  const openProfile = onMentionClick || openFromCtx;
  if (!text) return null;
  const parts = String(text).split(/(@[\p{L}0-9._-]+)/gu);
  return (
    <>
      {parts.map((p, i) => {
        if (!p.startsWith('@')) return <span key={i}>{p}</span>;
        const name = p.slice(1);
        return (
          <span
            key={i}
            className="feed-mention"
            role="button"
            tabIndex={0}
            title={`Xem hồ sơ ${name}`}
            onClick={(e) => { e.stopPropagation(); openProfile && openProfile({ name }); }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                openProfile && openProfile({ name });
              }
            }}
            style={{ cursor: 'pointer' }}
          >
            {p}
          </span>
        );
      })}
    </>
  );
};

// ============================================================
// REACTION BAR — hover to pick
// ============================================================
const ReactionPicker = ({ show, target, onPick, onHide }) => (
  <Overlay target={target} show={show} placement="top" rootClose onHide={onHide}>
    <Popover className="feed-react-pop">
      <Popover.Body className="d-flex gap-1">
        {REACTION_SET.map((r) => (
          <button
            key={r.emoji}
            type="button"
            className="feed-react-btn"
            title={r.label}
            onClick={() => onPick(r.emoji)}
          >
            <span>{r.emoji}</span>
          </button>
        ))}
      </Popover.Body>
    </Popover>
  </Overlay>
);

// ============================================================
// COMMENT
// ============================================================
const CommentItem = ({ c, meId, isAdmin, onReply, onReact, onOpenMod, onEdit, onDelete }) => {
  const [showPicker, setShowPicker] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(c.body || '');
  const [busy, setBusy] = useState(false);
  const btnRef = useRef(null);
  const openProfile = useOpenProfile();
  const { top, total } = summarizeReactions(c.reactions);
  const mine = myReactionOf(c.reactions, meId);
  const isSystem = c.fromRole === 'system';
  const isOwner = String(c.fromUserId || '') === String(meId);
  const canEdit = isOwner && !isSystem;
  const canDelete = (isOwner || isAdmin) && !isSystem;
  const isAdminAuthor = c.fromRole === 'admin';
  const openThisProfile = () => {
    if (isSystem) return;
    openProfile({ name: c.fromName, publicId: c.fromPublicId });
  };

  const saveEdit = async () => {
    const v = draft.trim();
    if (!v || v === c.body) { setEditing(false); return; }
    setBusy(true);
    try {
      await onEdit?.(c, v);
      setEditing(false);
    } catch (err) {
      alert(err?.response?.data?.message || err.message || 'Không sửa được');
    } finally { setBusy(false); }
  };

  const doDelete = async () => {
    if (!window.confirm('Xoá bình luận này?')) return;
    setBusy(true);
    try { await onDelete?.(c); }
    catch (err) { alert(err?.response?.data?.message || err.message || 'Không xoá được'); }
    finally { setBusy(false); }
  };

  return (
    <div className="feed-comment">
      <div
        role={isAdmin && String(c.fromUserId) !== String(meId) && c.fromRole !== 'admin' && c.fromRole !== 'system' ? 'button' : undefined}
        onClick={() => {
          if (isAdmin && String(c.fromUserId) !== String(meId) && c.fromRole !== 'admin' && c.fromRole !== 'system') {
            onOpenMod?.(c);
          }
        }}
        className="feed-comment__avatar-wrap"
        title={isAdmin && c.fromRole !== 'admin' && c.fromRole !== 'system' ? 'Click để cảnh báo / ban tạm thời' : ''}
      >
        <UserAvatar src={c.fromAvatar} name={c.fromName} role={c.fromRole} size={32} />
      </div>
      <div className="feed-comment__main">
        <div className="feed-comment__bubble">
          <div
            className={`feed-comment__name${isAdminAuthor ? ' author-name--admin' : ''}${isSystem ? ' author-name--system' : ''}`}
            role={isSystem ? undefined : 'button'}
            style={{ cursor: isSystem ? 'default' : 'pointer' }}
            onClick={openThisProfile}
            title={isSystem ? '' : `Xem hồ sơ ${c.fromName}`}
          >
            {isAdminAuthor && <FiShield size={11} className="me-1" />}
            {c.fromName}
          </div>
          {editing ? (
            <div className="feed-comment__edit">
              <Form.Control
                as="textarea"
                rows={2}
                value={draft}
                autoFocus
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                  if (e.key === 'Escape') { setEditing(false); setDraft(c.body || ''); }
                }}
                disabled={busy}
                style={{ fontSize: 14, borderRadius: 12 }}
              />
              <div className="d-flex gap-2 mt-1">
                <Button size="sm" variant="primary" onClick={saveEdit} disabled={busy || !draft.trim()}>Lưu</Button>
                <Button size="sm" variant="outline-secondary" onClick={() => { setEditing(false); setDraft(c.body || ''); }} disabled={busy}>Huỷ</Button>
              </div>
            </div>
          ) : (
            <div className="feed-comment__body">
              <RichText text={c.body} />
              {c.editedAt && <span className="text-muted small ms-1" title={new Date(c.editedAt).toLocaleString()}>· đã sửa</span>}
            </div>
          )}
          {total > 0 && (
            <div className="feed-comment__reactions">
              <span>{top.join('')}</span> <span className="text-muted">{total}</span>
            </div>
          )}
        </div>
        <div className="feed-comment__actions">
          <button
            type="button"
            ref={btnRef}
            className={`feed-comment__action ${mine ? 'is-active' : ''}`}
            onMouseEnter={() => setShowPicker(true)}
            onClick={() => onReact(c._id, mine ? mine : '👍')}
          >
            {mine ? mine + ' ' : ''}Thích
          </button>
          <button type="button" className="feed-comment__action" onClick={() => onReply(c)}>Phản hồi</button>
          {canEdit && !editing && (
            <button type="button" className="feed-comment__action" onClick={() => { setDraft(c.body || ''); setEditing(true); }}>Sửa</button>
          )}
          {canDelete && (
            <button type="button" className="feed-comment__action text-danger" onClick={doDelete} disabled={busy}>Xoá</button>
          )}
          <span className="feed-comment__time">{fmtTime(c.createdAt)}</span>
          <ReactionPicker
            show={showPicker}
            target={btnRef.current}
            onPick={(e) => { setShowPicker(false); onReact(c._id, e); }}
            onHide={() => setShowPicker(false)}
          />
        </div>
      </div>
    </div>
  );
};

// ============================================================
// COMMENT THREAD (recursive – nhánh phản hồi kiểu Facebook)
// ============================================================
const MAX_DEPTH = 1;
const CommentThread = ({ node, childrenMap, meId, isAdmin, onReply, onReact, onOpenMod, onEdit, onDelete, depth = 0 }) => {
  const kids = childrenMap.get(String(node._id)) || [];
  const [collapsed, setCollapsed] = useState(kids.length > 2 && depth >= 1);
  const effDepth = Math.min(depth, MAX_DEPTH);
  return (
    <div className={`feed-comment-thread ${depth > 0 ? 'feed-comment--nested' : ''}`}>
      <CommentItem
        c={node}
        meId={meId}
        isAdmin={isAdmin}
        onReply={onReply}
        onReact={onReact}
        onOpenMod={onOpenMod}
        onEdit={onEdit}
        onDelete={onDelete}
      />
      {kids.length > 0 && (
        <div className="feed-comment-children">
          {collapsed ? (
            <button
              type="button"
              className="feed-comment-more"
              onClick={() => setCollapsed(false)}
            >
              <FiChevronDown /> Xem {kids.length} phản hồi
            </button>
          ) : (
            <>
              {kids.map((k) => (
                <CommentThread
                  key={k._id}
                  node={k}
                  childrenMap={childrenMap}
                  meId={meId}
                  isAdmin={isAdmin}
                  onReply={onReply}
                  onReact={onReact}
                  onOpenMod={onOpenMod}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  depth={effDepth + 1}
                />
              ))}
              {kids.length > 1 && (
                <button
                  type="button"
                  className="feed-comment-more"
                  onClick={() => setCollapsed(true)}
                >
                  <FiChevronUp /> Thu gọn phản hồi
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};



// ============================================================
// POST CARD
// ============================================================
const PostCard = ({ post, meId, isAdmin, onReact, onOpenMod, onEditPost, onDeletePost, onPinPost }) => {
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [showPicker, setShowPicker] = useState(false);
  const likeRef = useRef(null);
  const inputRef = useRef(null);

  const { top, total } = summarizeReactions(post.reactions);
  const mine = myReactionOf(post.reactions, meId);

  const loadComments = async () => {
    setLoading(true);
    try {
      const r = await messagesApi.listComments(post._id);
      setComments(r.items || []);
    } finally { setLoading(false); }
  };

  const toggleComments = async () => {
    const next = !showComments;
    setShowComments(next);
    if (next && comments === null) await loadComments();
  };

  const submit = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    try {
      const r = await messagesApi.postComment(post._id, {
        body: v,
        replyToId: replyTo?._id || null,
      });
      setComments((prev) => {
        const list = prev || [];
        if (list.some((x) => String(x._id) === String(r.comment._id))) return list;
        return [...list, r.comment];
      });
      setText(''); setReplyTo(null);
    } catch (err) { alert(err.response?.data?.message || err.message); }
  };

  const startReply = (c) => {
    setReplyTo(c);
    setText(`@${c.fromName} `);
    setShowComments(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const handleEditComment = async (c, newBody) => {
    const r = await messagesApi.editBroadcast(c._id, { body: newBody });
    const updated = r.message;
    setComments((prev) => (prev || []).map((x) => x._id === c._id ? { ...x, ...updated } : x));
  };

  const handleDeleteComment = async (c) => {
    await messagesApi.deleteBroadcast(c._id);
    setComments((prev) => (prev || []).filter((x) => x._id !== c._id));
  };

  // Realtime new comments & reaction updates for this post
  useRealtime({
    'comment:new': (p) => {
      if (String(p?.postId) !== String(post._id)) return;
      if (comments !== null) {
        setComments((prev) => (prev.some((x) => String(x._id) === String(p.comment._id)) ? prev : [...prev, p.comment]));
      }
    },
    'comment:delete': (p) => {
      if (String(p?.postId) !== String(post._id)) return;
      setComments((prev) => (prev || []).filter((x) => String(x._id) !== String(p.commentId)));
    },
    'post:update': (p) => {
      // Cập nhật comment (edit) — postId là id post cha; patch có _id là id comment
      if (!p || !p.patch || !p.patch._id) return;
      if (String(p.postId) !== String(post._id)) return;
      if (String(p.patch._id) === String(post._id)) return; // là post gốc, để parent xử lý
      setComments((prev) => (prev || []).map((x) => x._id === p.patch._id ? { ...x, ...p.patch } : x));
    },
    'reaction:update': (p) => {
      if (!p) return;
      if (String(p.id) === String(post._id)) return; // handled by parent
      if (comments) {
        setComments((prev) => prev.map((c) => c._id === p.id ? { ...c, reactions: p.reactions } : c));
      }
    },
  }, [post._id, comments]);

  return (
    <div className="feed-post">
      <div className="feed-post__header">
        <UserAvatar src={post.fromAvatar} name={post.fromName} role={post.fromRole} size={44} showRing />
        <div className="feed-post__meta">
          <div className={`feed-post__author${post.fromRole === 'admin' ? ' author-name--admin' : ''}`}>
            {post.fromName || 'Admin'}
            <FiShield className="feed-post__badge" title="Quản trị viên" />
            {post.pinned && <Badge bg="warning" text="dark" className="ms-2" title="Đã ghim"><FiBookmark size={10} /> Ghim</Badge>}
            {post.editedAt && <span className="text-muted small ms-2" title={new Date(post.editedAt).toLocaleString()}>· đã sửa</span>}
          </div>
          <div className="feed-post__time">
            <FiClock size={11} /> {fmtTime(post.createdAt)} · Bảng tin chung
          </div>
        </div>
        {isAdmin && (
          <Dropdown align="end" className="feed-post__menu ms-auto">
            <Dropdown.Toggle
              as="button"
              type="button"
              className="feed-post__menu-btn"
              title="Tuỳ chọn bài đăng"
            >
              <FiMoreHorizontal />
            </Dropdown.Toggle>
            <Dropdown.Menu>
              <Dropdown.Item onClick={() => onEditPost?.(post)}>
                <FiEdit3 className="me-2" /> Chỉnh sửa
              </Dropdown.Item>
              <Dropdown.Item onClick={() => onPinPost?.(post)}>
                <FiBookmark className="me-2" /> {post.pinned ? 'Bỏ ghim' : 'Ghim lên đầu'}
              </Dropdown.Item>
              <Dropdown.Divider />
              <Dropdown.Item className="text-danger" onClick={() => onDeletePost?.(post)}>
                <FiTrash2 className="me-2" /> Xoá bài đăng
              </Dropdown.Item>
            </Dropdown.Menu>
          </Dropdown>
        )}
      </div>

      {(post.body || post.iconEmoji) && (
        <div className="feed-post__body">
          {post.iconEmoji && <span className="feed-post__emoji">{post.iconEmoji} </span>}
          <RichText text={post.body} />
        </div>
      )}

      {post.imageUrl && (
        <div className="feed-post__image">
          <img src={post.imageUrl} alt="attachment" />
        </div>
      )}
      {Array.isArray(post.attachments) && post.attachments.length > 0 && (
        <div className="feed-post__image">
          {post.attachments.map((a, i) =>
            a.type === 'video' ? (
              <video key={i} src={a.url} controls playsInline style={{ maxWidth: '100%', borderRadius: 12 }} />
            ) : (
              <img key={i} src={a.url} alt={`att-${i}`} loading="lazy" />
            )
          )}
        </div>
      )}
      {post.giftId && (
        <div className="feed-post__image" style={{ display: 'flex', justifyContent: 'center' }}>
          <AnimatedGift giftId={post.giftId} size={110} showLabel />
        </div>
      )}

      {(total > 0 || (post.commentCount || 0) > 0) && (
        <div className="feed-post__stats">
          {total > 0 && (
            <div className="feed-post__reactions">
              <span className="feed-post__react-icons">{top.join('')}</span>
              <span className="text-muted small">{total}</span>
            </div>
          )}
          {(post.commentCount || 0) > 0 && (
            <div className="text-muted small ms-auto">{post.commentCount} bình luận</div>
          )}
        </div>
      )}

      <div className="feed-post__actions">
        <button
          type="button"
          ref={likeRef}
          className={`feed-post__action ${mine ? 'is-active' : ''}`}
          onMouseEnter={() => setShowPicker(true)}
          onClick={() => onReact(post._id, mine ? mine : '👍')}
        >
          {mine ? <span className="me-1">{mine}</span> : <FiThumbsUp className="me-1" />}
          {mine ? 'Đã thả' : 'Thích'}
        </button>
        <button type="button" className="feed-post__action" onClick={toggleComments}>
          <FiMessageCircle className="me-1" /> Bình luận
        </button>
        <ReactionPicker
          show={showPicker}
          target={likeRef.current}
          onPick={(e) => { setShowPicker(false); onReact(post._id, e); }}
          onHide={() => setShowPicker(false)}
        />
      </div>

      {showComments && (
        <div className="feed-post__comments">
          <div className="feed-comment-scroll">
          {loading && <div className="text-center py-2"><Spinner size="sm" /></div>}
          {!loading && comments && comments.length === 0 && (
            <div className="text-muted small py-2">Chưa có bình luận. Hãy là người đầu tiên!</div>
          )}
          {!loading && (() => {
            const list = comments || [];
            const byId = new Map(list.map((c) => [String(c._id), c]));
            const childrenMap = new Map();
            const roots = [];
            // Chỉ 1 cấp nhánh con: tìm root ancestor cho mỗi reply, gom tất cả reply
            // (kể cả reply-của-reply) vào dưới root duy nhất để tránh nested quá sâu.
            const findRootId = (c) => {
              let cur = c;
              const seen = new Set();
              while (cur && cur.replyToId && byId.has(String(cur.replyToId))) {
                if (seen.has(String(cur._id))) break;
                seen.add(String(cur._id));
                cur = byId.get(String(cur.replyToId));
              }
              return cur ? String(cur._id) : null;
            };
            list.forEach((c) => {
              const isReply = c.replyToId && byId.has(String(c.replyToId));
              if (isReply) {
                const rid = findRootId(c);
                if (rid && rid !== String(c._id)) {
                  if (!childrenMap.has(rid)) childrenMap.set(rid, []);
                  childrenMap.get(rid).push(c);
                } else {
                  roots.push(c);
                }
              } else {
                roots.push(c);
              }
            });
            // Sắp xếp reply theo thời gian tăng dần cho tự nhiên
            childrenMap.forEach((arr) => arr.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
            return roots.map((c) => (
              <CommentThread
                key={c._id}
                node={c}
                childrenMap={childrenMap}
                meId={meId}
                isAdmin={isAdmin}
                onReply={startReply}
                onReact={(id, emoji) => onReact(id, emoji, { commentPostId: post._id })}
                onOpenMod={onOpenMod}
                onEdit={handleEditComment}
                onDelete={handleDeleteComment}
              />
            ));
          })()}
          </div>

          <Form onSubmit={submit} className="feed-comment-input">
            {replyTo && (
              <div className="feed-reply-hint">
                <FiCornerUpLeft /> Đang phản hồi <b>{replyTo.fromName}</b>
                <button type="button" onClick={() => { setReplyTo(null); setText(''); }}><FiX /></button>
              </div>
            )}
            <InputGroup>
              <Form.Control
                ref={inputRef}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Viết bình luận... (dùng @tên để nhắc)"
                autoComplete="off"
              />
              <Button type="submit" variant="primary" disabled={!text.trim()}><FiSend /></Button>
            </InputGroup>
          </Form>
        </div>
      )}
    </div>
  );
};

// ============================================================
// COMPOSER (admin post to feed)
// ============================================================
const FeedComposer = ({ meAvatar, meName, onPost }) => {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [iconEmoji, setIconEmoji] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [sending, setSending] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [giftId, setGiftId] = useState('');
  const [showGift, setShowGift] = useState(false);
  const emojiRef = useRef(null);
  const giftRef = useRef(null);
  const fileRef = useRef(null);

  const [imgBusy, setImgBusy] = useState(false);
  const pickImage = (e) =>
    uploadPickedFile(e, { folder: 'broadcast', setImageUrl, setBusy: setImgBusy });

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !imageUrl && !iconEmoji && !attachments.length && !giftId) return;
    setSending(true);
    try {
      await onPost({ body: text.trim(), imageUrl, iconEmoji, attachments, giftId });
      setText(''); setImageUrl(''); setIconEmoji(''); setAttachments([]); setGiftId(''); setOpen(false);
    } catch (err) { alert(err.response?.data?.message || err.message); }
    finally { setSending(false); }
  };

  return (
    <div className="feed-composer">
      <div className="feed-composer__head">
        <UserAvatar src={meAvatar} name={meName} role="admin" size={42} showRing />
        {!open ? (
          <button type="button" className="feed-composer__stub" onClick={() => setOpen(true)}>
            <FiEdit3 /> Đăng thông báo lên Bảng tin chung...
          </button>
        ) : (
          <div className="fw-semibold">Bài đăng mới</div>
        )}
      </div>

      {open && (
        <Form onSubmit={submit} className="feed-composer__body">
          <Form.Control
            as="textarea"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Bạn muốn thông báo gì?"
            autoFocus
          />
          {(imageUrl || iconEmoji || attachments.length > 0 || giftId) && (
            <div className="feed-composer__preview">
              {iconEmoji && <span className="feed-composer__preview-icon">{iconEmoji}<button type="button" onClick={() => setIconEmoji('')}><FiX/></button></span>}
              {imageUrl && <span className="feed-composer__preview-img"><img src={imageUrl} alt="preview"/><button type="button" onClick={() => setImageUrl('')}><FiX/></button></span>}
              {attachments.map((a, i) => (
                <span key={i} className="feed-composer__preview-img">
                  {a.type === 'video'
                    ? <video src={a.url} muted style={{ width: 60, height: 60, objectFit: 'cover' }} />
                    : <img src={a.url} alt={`att-${i}`} />}
                  <button type="button" onClick={() => setAttachments(attachments.filter((_, k) => k !== i))}><FiX/></button>
                </span>
              ))}
              {giftId && (
                <span className="feed-composer__preview-icon">
                  <AnimatedGift giftId={giftId} size={40} />
                  <button type="button" onClick={() => setGiftId('')}><FiX/></button>
                </span>
              )}
            </div>
          )}
          <div className="feed-composer__toolbar">
            <div className="d-flex gap-2">
              <button type="button" className="feed-composer__tool" onClick={() => fileRef.current?.click()} title="Đính kèm ảnh">
                <FiImage /> <span>Ảnh</span>
              </button>
              <button type="button" ref={emojiRef} className="feed-composer__tool" onClick={() => setShowEmoji((v) => !v)} title="Icon">
                <FiSmile /> <span>Icon</span>
              </button>
              <button type="button" ref={giftRef} className="feed-composer__tool" onClick={() => setShowGift((v) => !v)} title="Gift động">
                <span style={{ fontSize: 16 }}>🎁</span> <span>Gift</span>
              </button>
              <CloudinaryUploader onUploaded={(a) => setAttachments((arr) => [...arr, a].slice(0, 6))} folder="broadcast" />
              <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={pickImage} />
              <Overlay target={giftRef.current} show={showGift} placement="top" rootClose onHide={() => setShowGift(false)}>
                <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
                  <Popover.Body className="p-0">
                    <GiftPicker onPick={(gid) => { setGiftId(gid); setShowGift(false); }} onClose={() => setShowGift(false)} />
                  </Popover.Body>
                </Popover>
              </Overlay>
              <Overlay target={emojiRef.current} show={showEmoji} placement="top" rootClose onHide={() => setShowEmoji(false)}>
                <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
                  <Popover.Body className="p-0">
                    <IconPicker onPick={(e) => { setIconEmoji(e); setShowEmoji(false); }} />
                  </Popover.Body>
                </Popover>
              </Overlay>
            </div>
            <div className="d-flex gap-2">
              <Button variant="light" type="button" onClick={() => { setOpen(false); setText(''); setImageUrl(''); setIconEmoji(''); setAttachments([]); setGiftId(''); }}>Huỷ</Button>
              <Button type="submit" variant="primary" disabled={sending || (!text.trim() && !imageUrl && !iconEmoji && !attachments.length && !giftId)}>
                {sending ? <Spinner size="sm" /> : (<><FiSend className="me-1" /> Đăng bài</>)}
              </Button>
            </div>
          </div>
        </Form>
      )}
    </div>
  );
};

// ============================================================
// MODERATION MODAL (warn + ban)
// ============================================================
const EditPostModal = ({ show, post, onHide, onSaved }) => {
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [iconEmoji, setIconEmoji] = useState('');
  const [attachments, setAttachments] = useState([]);
  const [giftId, setGiftId] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [showGift, setShowGift] = useState(false);
  const [busy, setBusy] = useState(false);
  const emojiRef = useRef(null);
  const giftRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (show && post) {
      setText(post.body || '');
      setImageUrl(post.imageUrl || '');
      setIconEmoji(post.iconEmoji || '');
      setAttachments(Array.isArray(post.attachments) ? post.attachments : []);
      setGiftId(post.giftId || '');
    }
  }, [show, post]);

  if (!post) return null;

  const pickImage = (e) =>
    uploadPickedFile(e, { folder: 'broadcast', setImageUrl, setBusy });

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !imageUrl && !iconEmoji && !attachments.length && !giftId) return;
    setBusy(true);
    try {
      const r = await messagesApi.editBroadcast(post._id, {
        body: text.trim(),
        imageUrl,
        iconEmoji,
        attachments,
        giftId,
      });
      onSaved?.(r.message);
      onHide();
    } catch (err) { alert(err.response?.data?.message || err.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton>
        <Modal.Title className="d-flex align-items-center gap-2">
          <FiEdit3 /> Chỉnh sửa bài đăng
        </Modal.Title>
      </Modal.Header>
      <Form onSubmit={submit}>
        <Modal.Body>
          <Form.Control
            as="textarea"
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Nội dung bài đăng..."
            autoFocus
          />
          {(imageUrl || iconEmoji || attachments.length > 0 || giftId) && (
            <div className="feed-composer__preview mt-2">
              {iconEmoji && (
                <span className="feed-composer__preview-icon">
                  {iconEmoji}<button type="button" onClick={() => setIconEmoji('')}><FiX/></button>
                </span>
              )}
              {imageUrl && (
                <span className="feed-composer__preview-img">
                  <img src={imageUrl} alt="preview"/>
                  <button type="button" onClick={() => setImageUrl('')}><FiX/></button>
                </span>
              )}
              {attachments.map((a, i) => (
                <span key={i} className="feed-composer__preview-img">
                  {a.type === 'video'
                    ? <video src={a.url} muted style={{ width: 60, height: 60, objectFit: 'cover' }} />
                    : <img src={a.url} alt={`att-${i}`} />}
                  <button type="button" onClick={() => setAttachments(attachments.filter((_, k) => k !== i))}><FiX/></button>
                </span>
              ))}
              {giftId && (
                <span className="feed-composer__preview-icon">
                  <AnimatedGift giftId={giftId} size={40} />
                  <button type="button" onClick={() => setGiftId('')}><FiX/></button>
                </span>
              )}
            </div>
          )}
          <div className="feed-composer__toolbar mt-3">
            <div className="d-flex gap-2 flex-wrap">
              <button type="button" className="feed-composer__tool" onClick={() => fileRef.current?.click()} title="Đính kèm ảnh">
                <FiImage /> <span>Ảnh</span>
              </button>
              <button type="button" ref={emojiRef} className="feed-composer__tool" onClick={() => setShowEmoji((v) => !v)} title="Icon">
                <FiSmile /> <span>Icon</span>
              </button>
              <button type="button" ref={giftRef} className="feed-composer__tool" onClick={() => setShowGift((v) => !v)} title="Gift động">
                <span style={{ fontSize: 16 }}>🎁</span> <span>Gift</span>
              </button>
              <CloudinaryUploader onUploaded={(a) => setAttachments((arr) => [...arr, a].slice(0, 6))} folder="broadcast" />
              <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={pickImage} />
              <Overlay target={giftRef.current} show={showGift} placement="top" rootClose onHide={() => setShowGift(false)}>
                <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
                  <Popover.Body className="p-0">
                    <GiftPicker onPick={(gid) => { setGiftId(gid); setShowGift(false); }} onClose={() => setShowGift(false)} />
                  </Popover.Body>
                </Popover>
              </Overlay>
              <Overlay target={emojiRef.current} show={showEmoji} placement="top" rootClose onHide={() => setShowEmoji(false)}>
                <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
                  <Popover.Body className="p-0">
                    <IconPicker onPick={(e) => { setIconEmoji(e); setShowEmoji(false); }} />
                  </Popover.Body>
                </Popover>
              </Overlay>
            </div>
          </div>
          <div className="text-muted small mt-2">Bài đăng sau khi sửa sẽ được đánh dấu "đã sửa" cho người xem.</div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="light" onClick={onHide} disabled={busy}>Huỷ</Button>
          <Button type="submit" variant="primary" disabled={busy || (!text.trim() && !imageUrl && !iconEmoji && !attachments.length && !giftId)}>
            {busy ? <Spinner size="sm" /> : 'Lưu thay đổi'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
};

const ModerationModal = ({ show, onHide, target, onDone }) => {
  const [status, setStatus] = useState(null);
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState(30);
  const [unit, setUnit] = useState('minutes');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReason(''); setAmount(30); setUnit('minutes'); setStatus(null);
    if (show && target?.userId) {
      messagesApi.getModStatus(target.userId).then((r) => setStatus(r)).catch(() => setStatus(null));
    }
  }, [show, target?.userId]);

  if (!target) return null;

  const doWarn = async () => {
    setBusy(true);
    try {
      const r = await messagesApi.warnUser(target.userId, reason);
      alert(r.banned
        ? `Đã cảnh báo & ban tạm thời (tích luỹ đủ 5 lần).`
        : `Đã gửi cảnh báo phát ngôn (lần ${r.warnCount}/5).`);
      onDone?.();
      onHide();
    } catch (e) { alert(e.response?.data?.message || e.message); }
    finally { setBusy(false); }
  };

  const doBan = async () => {
    setBusy(true);
    try {
      await messagesApi.banUser(target.userId, { amount: Number(amount), unit, reason });
      alert('Đã ban tạm thời.');
      onDone?.();
      onHide();
    } catch (e) { alert(e.response?.data?.message || e.message); }
    finally { setBusy(false); }
  };

  const doUnban = async () => {
    setBusy(true);
    try {
      await messagesApi.unbanUser(target.userId);
      alert('Đã gỡ ban.');
      onDone?.();
      onHide();
    } catch (e) { alert(e.response?.data?.message || e.message); }
    finally { setBusy(false); }
  };

  const isBanned = status?.bannedUntil && new Date(status.bannedUntil) > new Date();

  return (
    <Modal show={show} onHide={onHide} centered>
      <Modal.Header closeButton>
        <Modal.Title className="d-flex align-items-center gap-2">
          <FiAlertTriangle /> Kiểm duyệt người dùng
        </Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="d-flex align-items-center gap-3 mb-3">
          <UserAvatar src={target.avatar} name={target.name} role="user" size={48} />
          <div>
            <div className="fw-semibold">{target.name}</div>
            <div className="text-muted small">
              Cảnh báo hiện tại: <b>{status?.warnCount ?? '-'} / 5</b>
              {isBanned && <span className="text-danger ms-2">· Đang bị ban đến {new Date(status.bannedUntil).toLocaleString()}</span>}
            </div>
          </div>
        </div>

        <div className="mod-section">
          <div className="mod-section__title"><FiAlertTriangle /> Cảnh báo phát ngôn</div>
          <div className="text-muted small mb-2">
            Gửi cảnh báo vào hộp thư người dùng. Đủ 5 lần sẽ tự động khoá tài khoản 2 ngày.
          </div>
          <Form.Control
            as="textarea"
            rows={2}
            placeholder="Lý do (tuỳ chọn)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="mt-2 text-end">
            <Button variant="warning" onClick={doWarn} disabled={busy}>
              <FiAlertTriangle className="me-1" /> Gửi cảnh báo
            </Button>
          </div>
        </div>

        <hr />

        <div className="mod-section">
          <div className="mod-section__title"><FiSlash /> Ban tạm thời</div>
          <Row className="g-2">
            <Col xs={5}>
              <Form.Label className="small mb-1">Số lượng</Form.Label>
              <Form.Control
                type="number"
                min={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </Col>
            <Col xs={7}>
              <Form.Label className="small mb-1">Đơn vị</Form.Label>
              <Form.Select value={unit} onChange={(e) => setUnit(e.target.value)}>
                <option value="minutes">Phút</option>
                <option value="hours">Giờ</option>
                <option value="days">Ngày</option>
              </Form.Select>
            </Col>
          </Row>
          <Form.Control
            className="mt-2"
            placeholder="Lý do ban (tuỳ chọn)..."
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="mt-2 d-flex justify-content-between">
            {isBanned ? (
              <Button variant="outline-success" onClick={doUnban} disabled={busy}>Gỡ ban ngay</Button>
            ) : <span />}
            <Button variant="danger" onClick={doBan} disabled={busy || !amount}>
              <FiSlash className="me-1" /> Ban tạm thời
            </Button>
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
};

// ============================================================
// DIRECT — bubbles (kế thừa cũ, gọn hơn)
// ============================================================
const detectVariant = (m) => {
  const kind = (m.kind || '').toLowerCase();
  const body = (m.body || '').toLowerCase();
  const fromRole = (m.fromRole || '').toLowerCase();
  if (kind === 'system' || fromRole === 'system') {
    if (/revoke|thu hồi/i.test(body)) return { variant: 'security', icon: <FiLock /> };
    if (/approv|reject|duyệt|từ chối|access/i.test(body)) return { variant: 'access', icon: <FiKey /> };
    return { variant: 'system', icon: <FiInfo /> };
  }
  return { variant: 'default', icon: null };
};

const MessageBubble = ({ m, meId, meAvatar, meName, onAvatarClick, isAdmin }) => {
  const mine = m.fromUserId && String(m.fromUserId) === String(meId);
  const isSystem = m.kind === 'system' || m.fromRole === 'system';
  const { variant, icon } = detectVariant(m);
  const clickable = isAdmin && !mine && !isSystem && m.fromRole !== 'admin';
  return (
    <div className={['msg-row', mine ? 'msg-row--mine' : '', isSystem ? 'msg-row--system' : '', `msg-row--${variant}`].join(' ')}>
      {!mine && !isSystem && (
        <div
          role={clickable ? 'button' : undefined}
          onClick={clickable ? () => onAvatarClick?.(m) : undefined}
          title={clickable ? 'Click để cảnh báo / ban tạm thời' : ''}
          className={clickable ? 'msg-avatar-click' : ''}
        >
          <UserAvatar src={m.fromAvatar} name={m.fromName} role={m.fromRole} size={34} />
        </div>
      )}
      <div className={`msg-bubble msg-bubble--${variant}`}>
        {icon && <div className="msg-kind">{icon}</div>}
        {!mine && !isSystem && (
          <div className={`msg-author${m.fromRole === 'admin' ? ' author-name--admin' : ''}`}>{m.fromName}</div>
        )}
        {m.iconEmoji && <span className="msg-inline-icon">{m.iconEmoji} </span>}
        {m.body && <div className="msg-body">{m.body}</div>}
        {m.imageUrl && <div className="msg-image"><img src={m.imageUrl} alt="attachment" /></div>}
        {Array.isArray(m.attachments) && m.attachments.map((a, i) => (
          <div key={i} className="msg-image">
            {a.type === 'video'
              ? <video src={a.url} controls playsInline style={{ maxWidth: '100%', borderRadius: 12 }} />
              : <img src={a.url} alt={`att-${i}`} loading="lazy" />}
          </div>
        ))}
        {m.giftId && (
          <div className="msg-image" style={{ display: 'flex', justifyContent: 'center' }}>
            <AnimatedGift giftId={m.giftId} size={80} />
          </div>
        )}
        <div className="msg-time">{mine ? `Bạn · ${fmtTime(m.createdAt)}` : fmtTime(m.createdAt)}</div>
      </div>
      {mine && <UserAvatar src={meAvatar} name={meName || 'Bạn'} role="user-mine" size={34} />}
    </div>
  );
};

const ChatPane = ({ items, meId, meAvatar, meName, onSend, disabled, placeholder, emptyText, onAvatarClick, isAdmin }) => {
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [iconEmoji, setIconEmoji] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [giftId, setGiftId] = useState('');
  const [showGift, setShowGift] = useState(false);
  const emojiRef = useRef(null);
  const giftRef = useRef(null);
  const fileRef = useRef(null);
  const scrollerRef = useRef(null);

  useEffect(() => {
    if (scrollerRef.current) scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
  }, [items]);

  const onPickImage = (e) =>
    uploadPickedFile(e, { folder: 'chat', setImageUrl });

  const submit = async (e) => {
    e.preventDefault();
    const v = text.trim();
    if (disabled) return;
    if (!v && !imageUrl && !iconEmoji && !attachments.length && !giftId) return;
    const payload = { body: v, imageUrl, iconEmoji, attachments, giftId };
    setText(''); setImageUrl(''); setIconEmoji(''); setAttachments([]); setGiftId('');
    await onSend(payload);
  };

  return (
    <div className="chat-pane">
      <div ref={scrollerRef} className="chat-scroll">
        {(!items || !items.length) ? (
          <div className="chat-empty">
            <div className="chat-empty__icon"><FiMessageCircle /></div>
            <div>{emptyText || 'Chưa có tin nhắn'}</div>
          </div>
        ) : items.map((m) => (
          <MessageBubble key={m._id} m={m} meId={meId} meAvatar={meAvatar} meName={meName} onAvatarClick={onAvatarClick} isAdmin={isAdmin} />
        ))}
      </div>

      {(imageUrl || iconEmoji) && (
        <div className="chat-attach-preview">
          {iconEmoji && <span className="chat-attach-preview__icon">{iconEmoji}<button type="button" onClick={() => setIconEmoji('')}><FiX/></button></span>}
          {imageUrl && <span className="chat-attach-preview__img"><img src={imageUrl} alt="preview"/><button type="button" onClick={() => setImageUrl('')}><FiX/></button></span>}
        </div>
      )}

      <Form onSubmit={submit} className="chat-input">
        <div className="chat-input__tools">
          <button type="button" className="chat-input__tool" onClick={() => fileRef.current?.click()} disabled={disabled}><FiImage/></button>
          <button type="button" className="chat-input__tool" ref={emojiRef} onClick={() => setShowEmoji((v) => !v)} disabled={disabled}><FiSmile/></button>
          <button type="button" className="chat-input__tool" ref={giftRef} onClick={() => setShowGift((v) => !v)} disabled={disabled} title="Gift động">🎁</button>
          <CloudinaryUploader onUploaded={(a) => setAttachments((arr) => [...arr, a].slice(0, 6))} folder="chat" />
          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onPickImage} />
          <Overlay target={giftRef.current} show={showGift} placement="top" rootClose onHide={() => setShowGift(false)}>
            <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
              <Popover.Body className="p-0">
                <GiftPicker onPick={(gid) => { setGiftId(gid); setShowGift(false); }} onClose={() => setShowGift(false)} />
              </Popover.Body>
            </Popover>
          </Overlay>
          <Overlay target={emojiRef.current} show={showEmoji} placement="top" rootClose onHide={() => setShowEmoji(false)}>
            <Popover className="emoji-pop" style={{ maxWidth: 'none' }}>
              <Popover.Body className="p-0">
                <IconPicker onPick={(e) => { setText((v) => (v || '') + e); setShowEmoji(false); }} />
              </Popover.Body>
            </Popover>
          </Overlay>
        </div>
        {(imageUrl || attachments.length > 0 || giftId) && (
          <div className="chat-input__preview d-flex gap-2 flex-wrap px-2 py-1">
            {imageUrl && (
              <span className="position-relative">
                <img src={imageUrl} alt="pv" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                <button type="button" className="btn btn-sm btn-dark position-absolute top-0 end-0 p-0" style={{ width: 18, height: 18, lineHeight: '14px' }} onClick={() => setImageUrl('')}>×</button>
              </span>
            )}
            {attachments.map((a, i) => (
              <span key={i} className="position-relative">
                {a.type === 'video'
                  ? <video src={a.url} muted style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />
                  : <img src={a.url} alt={`att-${i}`} style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8 }} />}
                <button type="button" className="btn btn-sm btn-dark position-absolute top-0 end-0 p-0" style={{ width: 18, height: 18, lineHeight: '14px' }} onClick={() => setAttachments(attachments.filter((_, k) => k !== i))}>×</button>
              </span>
            ))}
            {giftId && (
              <span className="position-relative">
                <AnimatedGift giftId={giftId} size={48} />
                <button type="button" className="btn btn-sm btn-dark position-absolute top-0 end-0 p-0" style={{ width: 18, height: 18, lineHeight: '14px' }} onClick={() => setGiftId('')}>×</button>
              </span>
            )}
          </div>
        )}
        <InputGroup>
          <Form.Control value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder || 'Nhập tin nhắn...'} disabled={disabled} autoComplete="off" />
          <Button type="submit" variant="primary" disabled={disabled || (!text.trim() && !imageUrl && !iconEmoji && !attachments.length && !giftId)}><FiSend /></Button>
        </InputGroup>
      </Form>
    </div>
  );
};

// ============================================================
// PAGE
// ============================================================
const NotificationsPage = () => {
  const { user, isAdmin } = useAuth();
  const { t } = useLanguage();
  const meId = user?._id || user?.id;
  const meAvatar = user?.avatar || '';
  const meName = user?.displayName || user?.email || '';
  const [tab, setTab] = useState('broadcast');

  // Broadcast (feed)
  const [posts, setPosts] = useState([]);
  const [bcLoading, setBcLoading] = useState(true);

  // Group
  const [groupItems, setGroupItems] = useState([]);
  const [groupLoading, setGroupLoading] = useState(false);
  const [groupNotice, setGroupNotice] = useState('');

  // Direct
  const [threads, setThreads] = useState([]);
  const [activeThread, setActiveThread] = useState('');
  const [dmItems, setDmItems] = useState([]);
  const [dmLoading, setDmLoading] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');

  // Moderation modal
  const [modShow, setModShow] = useState(false);
  const [modTarget, setModTarget] = useState(null);

  // Profile lookup modal (click @mention hoặc tên người dùng)
  const [profileShow, setProfileShow] = useState(false);
  const [profileQuery, setProfileQuery] = useState({ name: '', publicId: '' });
  const openProfileLookup = React.useCallback(({ name, publicId } = {}) => {
    setProfileQuery({ name: name || '', publicId: publicId || '' });
    setProfileShow(true);
  }, []);
  const mentionCtxValue = React.useMemo(() => ({ open: openProfileLookup }), [openProfileLookup]);


  // Edit post modal (admin)
  const [editShow, setEditShow] = useState(false);
  const [editTarget, setEditTarget] = useState(null);

  const openMod = (payload) => {
    // payload: from comment or from message bubble
    setModTarget({
      userId: payload.fromUserId,
      name: payload.fromName,
      avatar: payload.fromAvatar,
    });
    setModShow(true);
  };
  const openModForThread = () => {
    const th = threads.find((x) => x.userId === activeThread);
    if (!th) return;
    setModTarget({
      userId: th.userId,
      name: th.user?.displayName || th.user?.email || 'User',
      avatar: th.user?.avatar || '',
    });
    setModShow(true);
  };

  const loadBroadcast = async () => {
    setBcLoading(true);
    try {
      const r = await messagesApi.listBroadcast({ limit: 100 });
      // Defensive: chỉ hiển thị bài đăng gốc (parentId=null). Bình luận (parentId != null)
      // luôn được lấy riêng qua listComments, không bao giờ được coi là post.
      const onlyPosts = (r.items || []).filter((x) => !x.parentId);
      setPosts(onlyPosts);
    }
    finally { setBcLoading(false); }
  };
  const loadThreads = async () => {
    if (!isAdmin) return;
    try { const r = await messagesApi.listDirectThreads(); setThreads(r.items || []); } catch (_) {}
  };
  const loadDirect = async (uid) => {
    setDmLoading(true);
    try {
      const r = await messagesApi.listDirect(uid || undefined);
      setDmItems(r.items || []);
      messagesApi.markRead('direct', r.threadUserId).catch(() => {});
    } finally { setDmLoading(false); }
  };

  const loadGroup = async () => {
    setGroupLoading(true);
    try {
      const r = await messagesApi.listGroup({ limit: 200 });
      setGroupItems(r.items || []);
    } finally { setGroupLoading(false); }
  };

  useEffect(() => { loadBroadcast(); }, []);
  useEffect(() => {
    if (tab === 'broadcast') messagesApi.markRead('broadcast').catch(() => {});
    if (tab === 'group') { loadGroup(); setGroupNotice(''); }
    if (tab === 'direct') {
      if (isAdmin) {
        loadThreads();
        if (activeThread) loadDirect(activeThread); else setDmItems([]);
      } else {
        loadDirect();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === 'direct' && isAdmin && activeThread) loadDirect(activeThread);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThread]);

  useRealtime({
    'message:new': (p) => {
      const m = p?.message;
      if (!m) return;
      if (m.channel === 'broadcast') {
        if (!m.parentId) {
          setPosts((prev) => (prev.some((x) => String(x._id) === String(m._id)) ? prev : [{ ...m, commentCount: 0 }, ...prev]));
          if (tab === 'broadcast') messagesApi.markRead('broadcast').catch(() => {});
        }
      } else if (m.channel === 'direct') {
        if (isAdmin) {
          loadThreads();
          if (activeThread && String(m.threadUserId) === String(activeThread)) {
            setDmItems((prev) => (prev.some((x) => String(x._id) === String(m._id)) ? prev : [...prev, m]));
            messagesApi.markRead('direct', activeThread).catch(() => {});
          }
        } else {
          if (String(m.threadUserId) === String(meId)) {
            setDmItems((prev) => (prev.some((x) => String(x._id) === String(m._id)) ? prev : [...prev, m]));
            if (tab === 'direct') messagesApi.markRead('direct').catch(() => {});
          }
        }
      } else if (m.channel === 'group') {
        setGroupItems((prev) => (prev.some((x) => String(x._id) === String(m._id)) ? prev : [...prev, m]));
      }
    },
    'group:delete': (p) => {
      if (!p?.id) return;
      setGroupItems((prev) => prev.filter((x) => x._id !== p.id));
    },
    'comment:new': (p) => {
      if (!p?.postId) return;
      setPosts((prev) => prev.map((post) => post._id === p.postId
        ? { ...post, commentCount: (post.commentCount || 0) + 1 }
        : post));
    },
    'reaction:update': (p) => {
      if (!p) return;
      setPosts((prev) => prev.map((post) => post._id === p.id ? { ...post, reactions: p.reactions } : post));
    },
    'post:update': (p) => {
      if (!p?.postId) return;
      setPosts((prev) => prev.map((post) => {
        if (post._id !== p.postId) return post;
        // Giữ commentCount cục bộ, merge patch (body/pinned/tag/editedAt/seenCount/...)
        const cc = post.commentCount;
        const merged = { ...post, ...(p.patch || {}) };
        merged.commentCount = cc;
        return merged;
      }));
    },
    'post:delete': (p) => {
      if (!p?.postId) return;
      setPosts((prev) => prev.filter((post) => post._id !== p.postId));
    },
  }, [tab, activeThread, isAdmin, meId]);

  const postToFeed = async (payload) => {
    const r = await messagesApi.postBroadcast(payload);
    setPosts((prev) => (prev.some((x) => String(x._id) === String(r.message._id)) ? prev : [r.message, ...prev]));
  };

  const openEditPost = (post) => { setEditTarget(post); setEditShow(true); };
  const onPostSaved = (updated) => {
    if (!updated) return;
    setPosts((prev) => prev.map((p) => p._id === updated._id
      ? { ...p, ...updated, commentCount: p.commentCount }
      : p));
  };
  const deletePost = async (post) => {
    if (!window.confirm(`Xoá bài đăng này? Hành động không thể hoàn tác.\n\n"${(post.body || '').slice(0, 120)}"`)) return;
    try {
      await messagesApi.deleteBroadcast(post._id);
      setPosts((prev) => prev.filter((p) => p._id !== post._id));
    } catch (e) { alert(e.response?.data?.message || e.message); }
  };
  const togglePin = async (post) => {
    try {
      const r = await messagesApi.pinBroadcast(post._id);
      setPosts((prev) => {
        const next = prev.map((p) => p._id === post._id ? { ...p, pinned: r.pinned } : p);
        // Re-sort: pinned trước, sau đó theo createdAt desc
        return [...next].sort((a, b) => {
          if (!!b.pinned - !!a.pinned) return (!!b.pinned) - (!!a.pinned);
          return new Date(b.createdAt) - new Date(a.createdAt);
        });
      });
    } catch (e) { alert(e.response?.data?.message || e.message); }
  };

  const react = async (id, emoji) => {
    try {
      const r = await messagesApi.toggleReaction(id, emoji);
      // update post if it's a post
      setPosts((prev) => prev.map((p) => p._id === id ? { ...p, reactions: r.reactions } : p));
    } catch (e) { alert(e.response?.data?.message || e.message); }
  };

  const sendDirect = async (payload) => {
    try {
      let r;
      if (isAdmin) {
        if (!activeThread) return;
        r = await messagesApi.postDirect(payload, activeThread);
      } else {
        r = await messagesApi.postDirect(payload);
      }
      // Optimistic append – tránh phụ thuộc hoàn toàn vào socket realtime.
      const msg = r?.message || r;
      if (msg && msg._id) {
        setDmItems((prev) => (prev.some((x) => String(x._id) === String(msg._id)) ? prev : [...prev, msg]));
      }
    } catch (e) { alert(e.response?.data?.message || e.message); }
  };

  const sendGroup = async (payload) => {
    setGroupNotice('');
    try {
      const r = await messagesApi.postGroup(payload);
      if (r?.message) {
        setGroupItems((prev) => (prev.some((x) => String(x._id) === String(r.message._id)) ? prev : [...prev, r.message]));
      }
    } catch (e) {
      const msg = e.response?.data?.message || e.message || 'Không gửi được tin';
      setGroupNotice(msg);
    }
  };

  const deleteGroupMsg = async (m) => {
    if (!window.confirm('Xoá tin nhắn này?')) return;
    try {
      await messagesApi.deleteGroup(m._id);
      setGroupItems((prev) => prev.filter((x) => x._id !== m._id));
    } catch (e) { alert(e.response?.data?.message || e.message); }
  };

  const filteredThreads = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((th) => {
      const name = (th.user?.displayName || '').toLowerCase();
      const email = (th.user?.email || '').toLowerCase();
      const id = String(th.user?._id || th.user?.id || '').toLowerCase();
      return name.includes(q) || email.includes(q) || id.includes(q);
    });
  }, [threads, threadSearch]);

  return (
    <MentionContext.Provider value={mentionCtxValue}>
    <AppLayout>
      <Container fluid className="py-4 notifications-page">
        <div className="notif-page-header">
          <div className="notif-page-header__icon"><FiBell size={22} /></div>
          <div>
            <h4 className="mb-0 fw-bold">{t('notifChat.pageTitle')}</h4>
          </div>
        </div>

        <Tab.Container activeKey={tab} onSelect={(k) => setTab(k)}>
          <Nav variant="pills" className="gap-2 mb-3 notif-tabs">
            <Nav.Item>
              <Nav.Link eventKey="broadcast" className="d-flex align-items-center gap-2">
                <FiUsers /> {t('notifChat.tabBroadcast')}
              </Nav.Link>
            </Nav.Item>
            <Nav.Item>
              <Nav.Link eventKey="group" className="d-flex align-items-center gap-2">
                <FiMessageCircle /> Nhóm chung
              </Nav.Link>
            </Nav.Item>
            <Nav.Item>
              <Nav.Link eventKey="direct" className="d-flex align-items-center gap-2">
                <FiMessageCircle /> {isAdmin ? t('notifChat.tabDirectAdmin') : t('notifChat.tabDirectUser')}
              </Nav.Link>
            </Nav.Item>
          </Nav>

          <Tab.Content>
            <Tab.Pane eventKey="broadcast">
              <div className="feed-wrap">
                {isAdmin && <FeedComposer meAvatar={meAvatar} meName={meName} onPost={postToFeed} />}
                {bcLoading ? (
                  <div className="text-center py-5"><Spinner animation="border" size="sm" /></div>
                ) : posts.length === 0 ? (
                  <div className="feed-empty">
                    <FiBell size={32} />
                    <div className="mt-2">Chưa có thông báo nào từ quản trị viên.</div>
                  </div>
                ) : posts.filter((p) => !p.parentId).map((p) => (
                  <PostCard
                    key={p._id}
                    post={p}
                    meId={meId}
                    isAdmin={isAdmin}
                    onReact={react}
                    onOpenMod={openMod}
                    onEditPost={openEditPost}
                    onDeletePost={deletePost}
                    onPinPost={togglePin}
                  />
                ))}
              </div>
            </Tab.Pane>

            <Tab.Pane eventKey="group">
              <div className="notif-card">
                <div className="notif-card__header d-flex align-items-center justify-content-between">
                  <div>
                    <div className="fw-semibold d-flex align-items-center gap-2">
                      <FiUsers /> Nhóm chung — trò chuyện với tất cả thành viên
                    </div>
                    <div className="small text-muted">
                      <FiShield className="me-1" />
                      Kiểm duyệt tự động: cấm chia sẻ tài khoản, mật khẩu, email, SĐT, STK và ngôn từ không phù hợp.
                      Mọi mánh dùng dấu chấm / khoảng trắng / ký tự lạ để lách bộ lọc sẽ bị chặn và tính cảnh báo.
                    </div>
                  </div>
                </div>
                {groupNotice && (
                  <div className="alert alert-warning m-3 mb-0 py-2 small d-flex align-items-start gap-2">
                    <FiAlertTriangle className="mt-1" />
                    <div style={{ whiteSpace: 'pre-wrap' }}>{groupNotice}</div>
                  </div>
                )}
                {groupLoading ? (
                  <div className="text-center py-5"><Spinner animation="border" size="sm" /></div>
                ) : (
                  <ChatPane
                    items={groupItems.map((m) => ({
                      ...m,
                      // đánh dấu để MessageBubble hiển thị tên người gửi ngay cả với admin
                    }))}
                    meId={meId}
                    meAvatar={meAvatar}
                    meName={meName}
                    onSend={sendGroup}
                    placeholder="Nhắn tin cho cả nhóm... (không chia sẻ tài khoản/mật khẩu, không chửi bậy)"
                    emptyText="Chưa có tin nhắn nào trong nhóm. Hãy là người đầu tiên chào mọi người!"
                    isAdmin={isAdmin}
                    onAvatarClick={isAdmin ? openMod : undefined}
                  />
                )}
                {isAdmin && groupItems.length > 0 && (
                  <div className="px-3 py-2 border-top small text-muted d-flex align-items-center gap-2">
                    <FiShield /> Admin có thể click avatar người dùng để cảnh báo / ban, hoặc dùng nút bên dưới để xoá tin vi phạm.
                  </div>
                )}
                {isAdmin && groupItems.length > 0 && (
                  <div className="px-3 pb-3">
                    <details>
                      <summary className="small text-muted" style={{ cursor: 'pointer' }}>
                        Danh sách tin nhóm (để xoá nhanh)
                      </summary>
                      <div className="mt-2 d-flex flex-column gap-1">
                        {groupItems.slice(-30).reverse().map((m) => (
                          <div key={m._id} className="d-flex align-items-center gap-2 small border rounded p-2">
                            <b>{m.fromName}:</b>
                            <span className="text-truncate flex-grow-1">{m.body || (m.imageUrl ? '[Ảnh]' : '')}</span>
                            <Button size="sm" variant="outline-danger" onClick={() => deleteGroupMsg(m)}>
                              <FiTrash2 />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </details>
                  </div>
                )}
              </div>
            </Tab.Pane>


            <Tab.Pane eventKey="direct">
              {isAdmin ? (
                <Row className="g-3">
                  <Col md={4} lg={3}>
                    <div className="notif-card notif-threadlist">
                      <div className="notif-card__header">
                        <div className="fw-semibold">{t('notifChat.threadsTitle')}</div>
                        <div className="small text-muted">{t('notifChat.threadsSub')}</div>
                      </div>
                      <div className="px-3 pt-2">
                        <InputGroup size="sm">
                          <InputGroup.Text><FiSearch /></InputGroup.Text>
                          <Form.Control
                            placeholder={t('notifChat.threadsSearch')}
                            value={threadSearch}
                            onChange={(e) => setThreadSearch(e.target.value)}
                          />
                        </InputGroup>
                      </div>
                      <div className="thread-list">
                        {filteredThreads.length === 0 && (
                          <div className="chat-empty small">{t('notifChat.threadsEmpty')}</div>
                        )}
                        {filteredThreads.map((th) => (
                          <button
                            key={th.userId}
                            className={`thread-item ${activeThread === th.userId ? 'is-active' : ''}`}
                            onClick={() => setActiveThread(th.userId)}
                            type="button"
                          >
                            <div className="thread-item__row">
                              <UserAvatar
                                src={th.user?.avatar}
                                name={th.user?.displayName || th.user?.email}
                                role={th.user?.role || 'user'}
                                size={38}
                              />
                              <div className="thread-item__main">
                                <div className="thread-item__name">
                                  {th.user?.displayName || th.user?.email || 'User'}
                                  {th.unread > 0 && <Badge bg="danger" pill className="ms-2">{th.unread}</Badge>}
                                  {th.user?.bannedUntil && new Date(th.user.bannedUntil) > new Date() && (
                                    <Badge bg="dark" pill className="ms-2"><FiSlash /> ban</Badge>
                                  )}
                                </div>
                                <div className="thread-item__preview text-muted small text-truncate">
                                  {th.lastMessage?.kind === 'system' ? '⚙ ' : ''}
                                  {th.lastMessage?.iconEmoji ? `${th.lastMessage.iconEmoji} ` : ''}
                                  {th.lastMessage?.body || (th.lastMessage?.imageUrl ? '[Ảnh]' : '')}
                                </div>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </Col>
                  <Col md={8} lg={9}>
                    <div className="notif-card">
                      <div className="notif-card__header d-flex align-items-center justify-content-between">
                        <div>
                          <div className="fw-semibold">
                            {activeThread
                              ? (threads.find((x) => x.userId === activeThread)?.user?.displayName
                                || threads.find((x) => x.userId === activeThread)?.user?.email
                                || 'User')
                              : t('notifChat.dmTitleAdmin')}
                          </div>
                          <div className="small text-muted">{t('notifChat.dmSubAdmin')}</div>
                        </div>
                        {activeThread && (
                          <Button size="sm" variant="outline-warning" onClick={openModForThread}>
                            <FiAlertTriangle className="me-1" /> Cảnh báo / Ban
                          </Button>
                        )}
                      </div>
                      {dmLoading ? (
                        <div className="text-center py-5"><Spinner animation="border" size="sm" /></div>
                      ) : (
                        <ChatPane
                          items={dmItems}
                          meId={meId}
                          meAvatar={meAvatar}
                          meName={meName}
                          onSend={sendDirect}
                          disabled={!activeThread}
                          placeholder={activeThread ? t('notifChat.dmReplyPlaceholder') : t('notifChat.dmSelectFirstPlaceholder')}
                          emptyText={activeThread ? t('notifChat.dmEmpty') : t('notifChat.dmNoConv')}
                          onAvatarClick={openMod}
                          isAdmin={isAdmin}
                        />
                      )}
                    </div>
                  </Col>
                </Row>
              ) : (
                <div className="notif-card">
                  <div className="notif-card__header">
                    <div className="fw-semibold">{t('notifChat.dmUserTitle')}</div>
                    <div className="small text-muted">{t('notifChat.dmUserSub')}</div>
                  </div>
                  {dmLoading ? (
                    <div className="text-center py-5"><Spinner animation="border" size="sm" /></div>
                  ) : (
                    <ChatPane
                      items={dmItems}
                      meId={meId}
                      meAvatar={meAvatar}
                      meName={meName}
                      onSend={sendDirect}
                      placeholder={t('notifChat.dmUserPlaceholder')}
                      emptyText={t('notifChat.dmEmpty')}
                      isAdmin={false}
                    />
                  )}
                </div>
              )}
            </Tab.Pane>
          </Tab.Content>
        </Tab.Container>

        <ModerationModal
          show={modShow}
          onHide={() => setModShow(false)}
          target={modTarget}
          onDone={() => { if (isAdmin) loadThreads(); }}
        />

        <EditPostModal
          show={editShow}
          post={editTarget}
          onHide={() => setEditShow(false)}
          onSaved={onPostSaved}
        />

        <UserProfileModal
          show={profileShow}
          onHide={() => setProfileShow(false)}
          name={profileQuery.name}
          publicId={profileQuery.publicId}
        />
      </Container>
    </AppLayout>
    </MentionContext.Provider>
  );
};

export default NotificationsPage;
