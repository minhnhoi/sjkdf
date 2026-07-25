import React from 'react';

/**
 * Boundary bọc từng Route: nếu 1 page crash sẽ hiện fallback nhỏ
 * mà KHÔNG làm sập cả app (sidebar/topbar vẫn dùng được).
 * Tự động reset khi URL đổi để lần điều hướng sau không dính lỗi cũ.
 */
export default class RouteErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      // eslint-disable-next-line no-console
      console.error('[RouteErrorBoundary]', error, info?.componentStack);
      window.__lastRouteError = { error, info, at: new Date().toISOString() };
    } catch (_) {}
  }

  componentDidMount() {
    this._onHash = () => {
      if (this.state.error) this.setState({ error: null });
    };
    window.addEventListener('hashchange', this._onHash);
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this._onHash);
  }

  handleReset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div style={{ padding: 24, minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ maxWidth: 640, width: '100%', textAlign: 'center' }}>
          <h4>Trang này gặp sự cố</h4>
          <p className="text-muted small">Bạn có thể thử lại hoặc chọn menu khác.</p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 12 }}>
            <button className="btn btn-primary btn-sm" onClick={this.handleReset}>Thử lại</button>
            <button className="btn btn-outline-secondary btn-sm" onClick={() => { window.location.hash = '#/dashboard'; }}>Về Dashboard</button>
          </div>
          <details style={{ textAlign: 'left', fontSize: 12, opacity: 0.75 }}>
            <summary style={{ cursor: 'pointer' }}>Chi tiết</summary>
            <pre style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{error.stack || error.message || String(error)}</pre>
          </details>
        </div>
      </div>
    );
  }
}
