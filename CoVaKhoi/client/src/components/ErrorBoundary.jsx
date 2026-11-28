import React from 'react';

// Class Component is used for a React error boundary.
export default class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (this.state.failed) return <main className="wrap section standalone" role="alert">
      <h1>Không thể hiển thị trang</h1>
      <p>Vui lòng tải lại trang để tiếp tục.</p>
      <button className="primary" onClick={() => window.location.reload()}>Tải lại trang</button>
    </main>;
    return this.props.children;
  }
}
