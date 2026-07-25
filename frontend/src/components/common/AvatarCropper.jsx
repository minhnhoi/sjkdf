import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Form } from 'react-bootstrap';
import { FiUpload, FiRotateCcw, FiCheck, FiAlertTriangle, FiEye } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';

/**
 * Trình crop avatar không cần dependency.
 * - Kéo ảnh để căn vị trí.
 * - Slider / cuộn chuột để zoom.
 * - Validate định dạng + dung lượng trước khi đọc file.
 * - Xem trước ảnh sẽ lưu (72px + 40px preview) trước khi bấm Áp dụng.
 * - Báo lỗi chi tiết bằng <Alert /> ngay trong khối.
 *
 * Props:
 *   initialSrc: string
 *   onApply(dataUrl): async, có thể throw. Nếu throw, cropper hiển thị lỗi.
 */
const STAGE = 260;
const OUT_SIZE = 256;
const MAX_BYTES = 5 * 1024 * 1024;        // 5 MB input
const MAX_OUTPUT_BYTES = 500 * 1024;      // 500KB dataURL output (giữ nhẹ cho DB)
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const humanBytes = (n) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
};

const AvatarCropper = ({ initialSrc = '', onApply }) => {
  const { t } = useLanguage();
  const [src, setSrc] = useState(initialSrc || '');
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [natural, setNatural] = useState({ w: 0, h: 0 });
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [applying, setApplying] = useState(false);
  const stageRef = useRef(null);
  const dragRef = useRef(null);
  const imgObjectUrlRef = useRef('');

  useEffect(() => () => {
    if (imgObjectUrlRef.current) URL.revokeObjectURL(imgObjectUrlRef.current);
  }, []);

  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      setNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1); setPos({ x: 0, y: 0 });
      if (img.naturalWidth < 128 || img.naturalHeight < 128) {
        setInfo(t('avatarUi.smallInfo', { w: img.naturalWidth, h: img.naturalHeight }));
      } else {
        setInfo('');
      }
    };
    img.onerror = () => setError(t('avatarUi.readFailed'));
    img.src = src;
  }, [src]);

  const handleFile = (e) => {
    setError(''); setInfo(''); setPreview('');
    const file = e.target.files?.[0];
    e.target.value = ''; // cho phép chọn lại cùng 1 file
    if (!file) return;

    if (!ACCEPTED.includes(file.type)) {
      setError(t('avatarUi.unsupportedFormat', { fmt: file.type || '?' }));
      return;
    }
    if (file.size > MAX_BYTES) {
      setError(t('avatarUi.tooLarge', { size: humanBytes(file.size), max: humanBytes(MAX_BYTES) }));
      return;
    }
    if (file.size === 0) {
      setError(t('avatarUi.emptyFile'));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => setSrc(reader.result);
    reader.onerror = () => setError(t('avatarUi.cannotRead'));
    reader.readAsDataURL(file);
  };

  const onPointerDown = (e) => {
    if (!src) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { x: e.clientX, y: e.clientY, sx: pos.x, sy: pos.y };
  };
  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    setPos({ x: dragRef.current.sx + dx, y: dragRef.current.sy + dy });
  };
  const onPointerUp = (e) => {
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    dragRef.current = null;
  };
  const onWheel = (e) => {
    if (!src) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    setZoom((z) => Math.max(0.5, Math.min(4, +(z + delta).toFixed(2))));
  };

  const base = natural.w && natural.h ? STAGE / Math.min(natural.w, natural.h) : 1;
  const scale = base * zoom;
  const displayW = natural.w * scale;
  const displayH = natural.h * scale;

  const reset = () => { setZoom(1); setPos({ x: 0, y: 0 }); setPreview(''); };

  // Render canvas -> dataURL. Trả về Promise.
  const renderCanvas = () => new Promise((resolve, reject) => {
    if (!src || !natural.w) return reject(new Error(t('avatarUi.noImage')));
    const canvas = document.createElement('canvas');
    canvas.width = OUT_SIZE; canvas.height = OUT_SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
    ctx.beginPath();
    ctx.arc(OUT_SIZE / 2, OUT_SIZE / 2, OUT_SIZE / 2, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    const k = OUT_SIZE / STAGE;
    const img = new Image();
    img.onload = () => {
      try {
        const w = displayW * k;
        const h = displayH * k;
        const cx = OUT_SIZE / 2 + pos.x * k;
        const cy = OUT_SIZE / 2 + pos.y * k;
        ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
        // Chọn định dạng: nếu ảnh gốc là PNG có nền trong suốt cũng OK vì đã fill trắng
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch (err) { reject(err); }
    };
    img.onerror = () => reject(new Error(t('avatarUi.previewFailed')));
    img.src = src;
  });

  const generatePreview = useCallback(async () => {
    setError('');
    try {
      const dataUrl = await renderCanvas();
      setPreview(dataUrl);
      const approx = Math.round((dataUrl.length * 3) / 4);
      if (approx > MAX_OUTPUT_BYTES) {
        setInfo(t('avatarUi.outputHeavy', { size: humanBytes(approx) }));
      } else {
        setInfo(t('avatarUi.readyToSave', { size: humanBytes(approx) }));
      }
    } catch (err) {
      setError(err.message || t('avatarUi.previewFailed'));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, natural, displayW, displayH, pos]);

  const apply = async () => {
    setError('');
    try {
      const dataUrl = preview || await renderCanvas();
      const approx = Math.round((dataUrl.length * 3) / 4);
      if (approx > MAX_OUTPUT_BYTES * 4) { // ~2MB hard cap
        setError(t('avatarUi.outputTooLarge', { size: humanBytes(approx) }));
        return;
      }
      setApplying(true);
      await onApply?.(dataUrl);
      setInfo(t('avatarUi.updateSuccess'));
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || t('avatarUi.updateFailed');
      setError(msg);
    } finally {
      setApplying(false);
    }
  };

  return (
    <div>
      <div
        className="avatar-cropper__stage"
        ref={stageRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {src ? (
          <img
            src={src}
            alt="preview"
            style={{
              width: `${displayW}px`,
              height: `${displayH}px`,
              transform: `translate3d(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px), 0)`,
            }}
            draggable={false}
          />
        ) : (
          <div className="d-flex align-items-center justify-content-center h-100 text-secondary small">
            {t('avatarUi.noImage')}
          </div>
        )}
      </div>

      <div className="avatar-cropper__controls">
        <span className="small text-secondary">{t('avatarUi.zoom')}</span>
        <input
          type="range" min="0.5" max="4" step="0.01"
          value={zoom}
          onChange={(e) => setZoom(parseFloat(e.target.value))}
          disabled={!src}
        />
        <span className="small text-secondary" style={{ minWidth: 36 }}>{zoom.toFixed(2)}x</span>
      </div>

      {error && (
        <Alert variant="danger" className="mt-3 mb-0 py-2 small d-flex align-items-start gap-2" onClose={() => setError('')} dismissible>
          <FiAlertTriangle className="mt-1 flex-shrink-0" />
          <div>{error}</div>
        </Alert>
      )}
      {!error && info && (
        <Alert variant="info" className="mt-3 mb-0 py-2 small">{info}</Alert>
      )}

      {preview && (
        <div className="avatar-cropper__preview">
          <img src={preview} alt="ảnh sẽ lưu" />
          <img src={preview} alt="preview nhỏ" className="small-preview" />
          <div className="small text-secondary">
            {t('avatarUi.willSave')}
          </div>
        </div>
      )}

      <div className="d-flex flex-wrap gap-2 mt-3">
        <label className="btn btn-outline-secondary btn-sm mb-0 d-inline-flex align-items-center gap-1">
          <FiUpload /> {t('avatarUi.chooseImage')}
          <Form.Control type="file" accept={ACCEPTED.join(',')} onChange={handleFile} className="d-none" />
        </label>
        <Button variant="outline-secondary" size="sm" onClick={reset} disabled={!src}>
          <FiRotateCcw /> {t('avatarUi.reset')}
        </Button>
        <Button variant="outline-primary" size="sm" onClick={generatePreview} disabled={!src || applying} className="ms-auto">
          <FiEye /> {t('avatarUi.preview')}
        </Button>
        <Button variant="primary" size="sm" onClick={apply} disabled={!src || applying}>
          <FiCheck /> {applying ? t('avatarUi.saving') : t('avatarUi.save')}
        </Button>
      </div>

      <div className="small text-secondary mt-2">
        {t('avatarUi.formatHint', { size: humanBytes(MAX_BYTES) })}
      </div>
    </div>
  );
};

export default AvatarCropper;
