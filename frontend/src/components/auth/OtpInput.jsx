import React, { useRef, useEffect } from 'react';

/**
 * 6-digit OTP input. Controlled via `value` (string, up to 6 digits) and onChange.
 * Handles paste, backspace-jump, arrow keys.
 */
const OtpInput = ({ value = '', onChange, autoFocus = true, length = 6 }) => {
  const refs = useRef([]);

  useEffect(() => {
    if (autoFocus && refs.current[0]) refs.current[0].focus();
  }, [autoFocus]);

  const setDigit = (i, digit) => {
    const arr = value.split('');
    while (arr.length < length) arr.push('');
    arr[i] = digit;
    onChange(arr.join('').slice(0, length));
  };

  const handleChange = (e, i) => {
    const v = e.target.value.replace(/\D/g, '');
    if (!v) { setDigit(i, ''); return; }
    if (v.length === 1) {
      setDigit(i, v);
      if (i < length - 1) refs.current[i + 1]?.focus();
    } else {
      // paste-like typed multi
      const chars = v.slice(0, length - i).split('');
      const arr = value.split('');
      while (arr.length < length) arr.push('');
      chars.forEach((c, k) => { arr[i + k] = c; });
      onChange(arr.join('').slice(0, length));
      const next = Math.min(i + chars.length, length - 1);
      refs.current[next]?.focus();
    }
  };

  const handleKeyDown = (e, i) => {
    if (e.key === 'Backspace') {
      if (value[i]) {
        setDigit(i, '');
      } else if (i > 0) {
        refs.current[i - 1]?.focus();
        setDigit(i - 1, '');
      }
    } else if (e.key === 'ArrowLeft' && i > 0) {
      refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowRight' && i < length - 1) {
      refs.current[i + 1]?.focus();
    }
  };

  const handlePaste = (e) => {
    const pasted = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted.padEnd(0));
    const idx = Math.min(pasted.length, length - 1);
    refs.current[idx]?.focus();
  };

  return (
    <div className="otp-boxes" onPaste={handlePaste}>
      {Array.from({ length }).map((_, i) => (
        <input
          key={i}
          ref={(el) => (refs.current[i] = el)}
          className={`otp-box ${value[i] ? 'filled' : ''}`}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={value[i] || ''}
          onChange={(e) => handleChange(e, i)}
          onKeyDown={(e) => handleKeyDown(e, i)}
          aria-label={`Digit ${i + 1}`}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
        />
      ))}
    </div>
  );
};

export default OtpInput;
