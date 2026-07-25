import React from 'react';

/**
 * Boundary an toàn cho toàn app.
 * - Không nuốt stack: lưu vào window.__lastError để dev tools thấy ngay.
 * - Có nút "Thử lại" reset state (không cần reload → tránh vòng lặp mount lỗi).
 * - Hiện chi tiết trong <details> để dev/QA copy nhanh.
 */
export default class GlobalErrorBoundary extends React.Component {
  state = { error: null, info: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      // eslint-disable-next-line no-console
      console.error('[GlobalErrorBoundary]', error, info?.componentStack);
      window.__lastError = { error, info, at: new Date().toISOString() };
    } catch (_) {}
  }

  handleReset = () => {
    this.setState({ error: null, info: null });
  };

  handleReload = () => {
    try {
      if (!window.location.hash || window.location.hash === '#/') {
        window.location.hash = '#/dashboard';
      }
    } catch (_) {}
    window.location.reload();
  };

  render() {
    const { error, info } = this.state;
    if (!error) return this.props.children;

    const stack = (error && (error.stack || error.message)) || String(error);
    const compStack = info?.componentStack || '';

    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center',
        justifyContent: 'center',
        background: 'var(--bg-color, #0b0f19)',
        color: 'var(--text-color, #e5e7eb)',
        padding: 24,
      }}>
        <div style={{ maxWidth: 720, width: '100%', textAlign: 'center' }}>
          <h2 style={{ marginBottom: 12 }}>Đã có lỗi xảy ra</h2>
          <p style={{ opacity: 0.75, marginBottom: 20 }}>
            Ứng dụng gặp sự cố hiển thị. Bạn có thể thử lại hoặc tải lại trang.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16 }}>
            <button onClick={this.handleReset} className="btn btn-primary" style={{ padding: '8px 20px' }}>
              Thử lại
            </button>
            <button onClick={this.handleReload} className="btn btn-outline-secondary" style={{ padding: '8px 20px' }}>
              Tải lại trang
            </button>
          </div>
          <details style={{ textAlign: 'left', background: 'rgba(255,255,255,0.04)', padding: 12, borderRadius: 8, fontSize: 12 }}>
            <summary style={{ cursor: 'pointer', marginBottom: 8 }}>Chi tiết lỗi (bấm để mở)</summary>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0 }}>{stack}</pre>
            {compStack && (
              <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: '8px 0 0', opacity: 0.75 }}>
                {compStack}
              </pre>
            )}
          </details>
        </div>
      </div>
    );
  }
}
