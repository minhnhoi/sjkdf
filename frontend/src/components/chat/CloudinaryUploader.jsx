import React, { useRef, useState } from 'react';
import { Button, Spinner } from 'react-bootstrap';
import { FiUploadCloud, FiX } from 'react-icons/fi';
import { uploadToCloudinary } from '../../api/cloudinary';

/**
 * <CloudinaryUploader onUploaded={(attachment) => ...} folder="chat" />
 * Upload trực tiếp lên Cloudinary qua BE multi-bucket. Hỗ trợ ảnh + gif + video.
 */
export const CloudinaryUploader = ({ onUploaded, folder = 'chat', accept = 'image/*,video/mp4' }) => {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErr('');
    try {
      const att = await uploadToCloudinary(file, { folder });
      onUploaded && onUploaded(att);
    } catch (e2) {
      setErr(e2?.response?.data?.message || e2.message || 'Upload thất bại');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className="chat-input__tool"
        title="Tải ảnh/GIF lên kho Cloudinary"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
      >
        {busy ? <Spinner size="sm" animation="border" /> : <FiUploadCloud />}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        style={{ display: 'none' }}
        onChange={handleFile}
      />
      {err && (
        <div className="cloud-upload-error">
          <FiX /> {err}
        </div>
      )}
    </>
  );
};

export default CloudinaryUploader;
