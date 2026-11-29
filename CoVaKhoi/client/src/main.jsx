import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Switch, Link, useLocation } from 'react-router-dom';
import { api, label } from './api.js';
import { Store, Icon, Modal, Field, Notice, useTask } from './components/Common.jsx';
import Auth from './components/Auth.jsx';
import BotanicalBackdrop from './components/BotanicalBackdrop.jsx';
import { Menu } from './components/Shop.jsx';
import Home from './pages/Home.jsx';
import { Booking, Checkout, Track, Account } from './pages/Public.jsx';
import { Gate, Staff } from './pages/Staff.jsx';
import Admin from './pages/Admin.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './styles/global.css';
function Brand({ name }) {
  return (
    <a href="/" className="brand">
      <img src="/brand.svg" alt="" />
      <span>{name || 'Cỏ & Khói'}</span>
    </a>
  );
}
function App() {
  const path = useLocation().pathname.replace(/\/$/, '') || '/';
  const [boot, B] = useState(null),
    [error, E] = useState(''),
    [auth, A] = useState(false),
    [settings, U] = useState(false),
    [mobile, M] = useState(false),
    [message, N] = useState(''),
    timer = useRef(null),
    task = useTask();
  const [cart, C] = useState(() => {
    try {
      const c = JSON.parse(localStorage.getItem('ck-cart-v1'));
      return Array.isArray(c) ? c : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    let live = true,
      events,
      socket,
      script,
      polling,
      pending;
    const refresh = () => {
      clearTimeout(pending);
      pending = setTimeout(() => window.dispatchEvent(new Event('ck-refresh')), 120);
    };
    const load = () =>
      api('bootstrap')
        .then(data => {
          if (live) {
            B(data);
            E('');
          }
          return data;
        })
        .catch(e => {
          if (live) E(e.message);
        });
    const useEvents = () => {
      if (!live || events) return;
      socket?.disconnect();
      events = new EventSource('/api/events');
      events.onmessage = refresh;
      events.onopen = refresh;
    };
    load().then(data => {
      if (!live) return;
      if (data?.realtime === 'poll' || !data) {
        polling = setInterval(() => { if (!document.hidden) refresh(); }, 30000);
        return;
      }
      if (data?.realtime !== 'socket') {
        useEvents();
        return;
      }
      script = document.createElement('script');
      script.src = '/socket.io/socket.io.js';
      script.onerror = useEvents;
      script.onload = () => {
        if (live) {
          socket = window.io();
          socket.on('store-change', refresh);
          socket.on('connect', refresh);
          socket.on('connect_error', useEvents);
        }
      };
      document.head.append(script);
    });
    window.addEventListener('ck-refresh', load);
    return () => {
      live = false;
      socket?.disconnect();
      clearInterval(polling);
      events?.close();
      script?.remove();
      clearTimeout(pending);
      clearTimeout(timer.current);
      window.removeEventListener('ck-refresh', load);
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem('ck-cart-v1', JSON.stringify(cart));
    } catch {}
  }, [cart]);
  useEffect(() => {
    M(false);
    window.scrollTo(0, 0);
  }, [path]);
  function toast(text) {
    N(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => N(''), 3300);
  }
  function add(l) {
    C(rows => [...rows, l]);
    toast('Đã thêm ' + l.name + ' vào giỏ.');
  }
  if (!boot)
    return (
      <main className="wrap section">
        <Brand />
        <p>{error || 'Đang mở cửa quán…'}</p>
        {error && <button onClick={() => location.reload()}>Thử lại</button>}
      </main>
    );
  const links = [
    ['/', 'Trang chủ'],
    ['/menu', 'Thực đơn'],
    ['/booking', 'Đặt bàn'],
    ['/track-order', 'Tra cứu'],
  ];
  const p = (
    <Switch>
      <Route exact path="/">
        <Home />
      </Route>
      <Route exact path="/menu">
        <Menu />
      </Route>
      <Route exact path="/checkout">
        <Checkout />
      </Route>
      <Route exact path="/booking">
        <Booking />
      </Route>
      <Route exact path="/track-order/:code?">
        <Track />
      </Route>
      <Route exact path="/account">
        <Account />
      </Route>
      <Route exact path="/staff">
        <Gate>
          <Staff />
        </Gate>
      </Route>
      <Route exact path="/admin">
        <Gate admin>
          <Admin />
        </Gate>
      </Route>
      <Route>
        <main className="wrap section">
          <h1>Không tìm thấy trang</h1>
          <a href="/">Về trang chủ</a>
        </main>
      </Route>
    </Switch>
  );
  const showLeaves = !path.startsWith('/admin') && !path.startsWith('/staff');
  const compactFooter =
    path.startsWith('/admin') || path.startsWith('/staff') || path.startsWith('/account');
  return (
    <Store.Provider value={{ boot, cart, setCart: C, add, toast, login: () => A(true) }}>
      {showLeaves && <BotanicalBackdrop />}
      <header className="mast">
        <div className="wrap head">
          <Brand name={boot.config.brand} />
          <nav className={'mainnav ' + (mobile ? 'expanded' : '')}>
            {links.map(([url, s]) => (
              <Link
                to={url}
                key={url}
                aria-current={
                  path === url || (url === '/track-order' && path.startsWith(url))
                    ? 'page'
                    : undefined
                }
              >
                {s}
              </Link>
            ))}
          </nav>
          <div className="headAction">
            <button
              className="accountBtn"
              aria-label={boot.user ? 'Mở tài khoản' : 'Đăng nhập'}
              onClick={() => (boot.user ? U(true) : A(true))}
            >
              <Icon name="user" size={18} />
              <span>{boot.user?.name || 'Đăng nhập'}</span>
            </button>
            <a
              className="bagbtn"
              href="/checkout"
              aria-label={'Giỏ hàng, ' + cart.length + ' loại món'}
            >
              <Icon name="bag" size={17} />
              <span>{cart.reduce((s, l) => s + l.qty, 0)}</span>
            </a>
            <button
              className="mobileToggle icon"
              aria-label="Điều hướng"
              aria-expanded={mobile}
              onClick={() => M(!mobile)}
            >
              <Icon name="menu" />
            </button>
          </div>
        </div>
      </header>
      {boot.promos.length > 0 && (
        <div className="promobar">{boot.promos.map(p => p.title).join(' · ')}</div>
      )}
      {p}
      <footer>
        {compactFooter ? (
          <div className="wrap foot footCompact">
            <span>© {new Date().getFullYear()} {boot.config.brand}. Bảo lưu mọi quyền.</span>
          </div>
        ) : (
          <div className="wrap foot">
          <div className="footGrid">
            <div className="footCol">
              <Brand name={boot.config.brand} />
              <p>
                Cà phê đậm vị, trà ủ thơm và một khoảng lặng bình yên giữa ngày bận rộn. Phục vụ
                tại quán, mang đi và giao hàng tận nơi.
              </p>
              {boot.config.address && <p>Địa chỉ: {boot.config.address}</p>}
              <p>Giờ mở cửa: {boot.config.hours || '07:00 – 22:00 (Hằng ngày)'}</p>
            </div>
            <div className="footCol">
              <h4>Khám phá</h4>
              <ul>
                <li>
                  <Link to="/">Trang chủ</Link>
                </li>
                <li>
                  <Link to="/menu">Thực đơn đồ uống & bánh</Link>
                </li>
                <li>
                  <Link to="/booking">Đặt bàn trước</Link>
                </li>
                <li>
                  <Link to="/track-order">Tra cứu đơn & lịch bàn</Link>
                </li>
                <li>
                  <Link to="/checkout">Giỏ hàng & thanh toán</Link>
                </li>
              </ul>
            </div>
            <div className="footCol">
              <h4>Dịch vụ & Hỗ trợ</h4>
              <ul>
                <li>Giao hàng nội thành trong 30 – 45 phút</li>
                <li>Giữ bàn tối đa 15 phút so với giờ hẹn</li>
                <li>Thanh toán tiền mặt, VietQR & chuyển khoản</li>
                <li>Hỗ trợ xuất hóa đơn điện tử theo yêu cầu</li>
                <li>Không gian làm việc, học tập & họp nhóm</li>
              </ul>
            </div>
            <div className="footCol">
              <h4>Liên hệ</h4>
              <p>Hotline đặt bàn & CSKH: 1900 6868</p>
              <p>Email: xinchaocovakhoi@gmail.com</p>
              <p>Phản hồi chất lượng: 0909 123 456</p>
              <p>Theo dõi ưu đãi mới mỗi tuần tại thanh thông báo đầu trang.</p>
            </div>
          </div>
          <div className="footBottom">
            <span>© {new Date().getFullYear()} {boot.config.brand}. Bảo lưu mọi quyền.</span>
            <div className="footBottomLinks">
              <Link to="/menu">Chính sách đặt món</Link>
              <Link to="/booking">Quy định đặt bàn</Link>
              <Link to="/track-order">Hỗ trợ đơn hàng</Link>
            </div>
          </div>
          </div>
        )}
      </footer>
      {message && (
        <div className="toast" role="status">
          <Icon name="check" size={17} />
          {message}
        </div>
      )}
      {auth && <Auth close={() => A(false)} />}
      {settings && boot.user && (
        <Modal title={boot.user.name} onClose={() => U(false)}>
          <p>
            {boot.user.email} · {label(boot.user.role)}
          </p>
          <div className="actionrow">
            <a
              className="primary"
              href={
                boot.user.role === 'ADMIN'
                  ? '/admin'
                  : boot.user.role === 'CUSTOMER'
                  ? '/account'
                  : '/staff'
              }
            >
              {boot.user.role === 'CUSTOMER' ? 'Ví & điểm' : 'Khu vực làm việc'}
            </a>
            <button
              onClick={() =>
                task.run(async () => {
                  await api('logout', {});
                  location.href = '/';
                })
              }
            >
              Đăng xuất
            </button>
          </div>
          {boot.user.role==='CUSTOMER'&&<a className="danger-link" href="/account#delete-account">{boot.user.deletionState==='PENDING'?'Hủy yêu cầu xóa tài khoản':'Xóa tài khoản'}</a>}
          <details>
            <summary>Đổi mật khẩu</summary>
            <form
              className="form"
              onSubmit={e => {
                e.preventDefault();
                const b = Object.fromEntries(new FormData(e.currentTarget));
                task.run(async () => {
                  await api('password', b);
                  toast('Đã đổi mật khẩu.');
                  U(false);
                });
              }}
            >
              <Field title="Mật khẩu hiện tại" type="password" name="current" required />
              <Field title="Mật khẩu mới" type="password" minLength={boot.user.role === 'CUSTOMER' ? 8 : 10} maxLength={boot.user.role === 'CUSTOMER' ? 25 : 128} name="password" required />
              <button>Lưu mật khẩu</button>
            </form>
          </details>
          <Notice text={task.error} />
        </Modal>
      )}
    </Store.Provider>
  );
}
createRoot(document.getElementById('root')).render(
  <ErrorBoundary><BrowserRouter>
    <App />
  </BrowserRouter></ErrorBoundary>
);
