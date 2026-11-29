import React, { useEffect, useState } from 'react';
import { api, createOnce, fmt, dt, localTime, iso, formData, label } from '../api.js';
import {
  Icon,
  Modal,
  Select,
  Field,
  Payment,
  Notice,
  Pill,
  useStore,
  useTask,
  useRemote,
  Stat,
  DataTable,
  RemoteDataTable,
} from '../components/Common.jsx';
import { PagedList, useRemotePage, PageBar } from '../components/Pagination.jsx';
import FeedbackForm from '../components/FeedbackForm.jsx';
import { AccountDeletion } from '../components/AccountDeletion.jsx';
import { Customize } from '../components/Shop.jsx';
import { describeLine } from '../menu.js';
const storeReceipt = (id, phone) => {
  try {
    sessionStorage.setItem('ck-track-' + id, phone);
  } catch {}
};
function DepositCountdown({ expiry }) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil((Date.parse(expiry) - Date.now()) / 1000)));
  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.ceil((Date.parse(expiry) - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiry]);
  return <p role="timer">{remaining
    ? 'Thời gian thanh toán cọc còn ' + Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0')
    : 'Đã hết hạn thanh toán. Lịch giữ bàn tự hủy.'}</p>;
}
function Receipt({ result, close }) {
  const id = result.id || result.booking.id,
    phone = result.phone || result.booking.phone;
  useEffect(() => {
    storeReceipt(id, phone);
  }, [id, phone]);
  return (
    <Modal title={result.booking ? 'Đã tạo lịch giữ bàn' : 'Đã nhận đơn hàng'} onClose={close}>
      <p>Mã tra cứu của bạn</p>
      <div className="code">{id}</div>
      {result.tableid && <p>Bàn phục vụ · {result.tableid}</p>}
      {result.booking && (
        <p>
          Giữ {result.booking.tableid} đến <b>{dt(result.booking.expiry)}</b> để thanh toán cọc.
        </p>
      )}
      {result.booking && <DepositCountdown expiry={result.booking.expiry} />}
      <Payment p={result.payment} />
      <a className="primary wide" href={'/track-order/' + id}>
        Theo dõi {result.booking ? 'lịch đặt' : 'đơn hàng'} <Icon name="arrow" />
      </a>
    </Modal>
  );
}
export function Checkout() {
  const { boot, cart, setCart } = useStore(),
    [kind, K] = useState('DELIVERY'),
    [paymentChoice, M] = useState(null),
    [result, R] = useState(null),
    { run, error, busy } = useTask();
  const member = boot.user?.role === 'CUSTOMER',
    account = useRemote(member ? 'account?compact=1' : null);
  const zones = Object.keys(boot.config.zones || {}),
    [zone, Z] = useState(''),
    [voucher, V] = useState(''),
    [quoteResponse, H] = useState(null),
    [quoteError, J] = useState('');
  const dining = useRemote(kind === 'DINE_IN' ? 'tables' : 'bootstrap');
  const activeTables = Array.isArray(dining.data) ? dining.data.filter(t => t.state === 'OCCUPIED') : [];
  const [tableid, setTableid] = useState('');
  const [editing, setEditing] = useState(null);
  const editProduct=editing===null?null:boot.products.find(p=>p.id===cart[editing]?.id);
  const quoteKey=JSON.stringify([cart,kind,zone,voucher,boot.config.fee,boot.config.zones]);
  const quoted=quoteResponse?.key===quoteKey?quoteResponse.data:null;
  useEffect(() => {
    let live = true;
    H(null);
    J('');
    if (cart.length && (kind === 'DINE_IN' || !zones.length || zone))
      api('quote', { items: cart, zone, voucher, kind })
        .then(r => {
          if (live) H({key:quoteKey,data:r});
        })
        .catch(e => {
          if (live) J(e.message);
        });
    return () => {
      live = false;
    };
  }, [quoteKey]);
  const total = cart.reduce((s, l) => s + l.price * l.qty, 0);
  const wallet = member ? account.data?.wallet : undefined;
  const walletEnough = Boolean(quoted && wallet !== undefined && wallet >= quoted.total);
  const cashMethod = kind === 'DINE_IN' ? 'CASH' : 'COD';
  const method = paymentChoice === 'WALLET' && member ? 'WALLET'
    : paymentChoice === 'QR' && boot.config.qr ? 'QR'
    : paymentChoice === 'CASH' || paymentChoice === 'COD' ? cashMethod
    : walletEnough ? 'WALLET' : cashMethod;
  function qty(i, n) {
    setCart(cart.map((l, j) => (i === j ? { ...l, qty: n } : l)).filter(l => l.qty > 0));
  }
  async function submit(e) {
    e.preventDefault();
    if (!quoted || (method === 'WALLET' && !walletEnough) || (kind === 'DINE_IN' && !activeTables.some(t => t.id === tableid))) return;
    const fields = formData(e);
    await run(async () => {
      const r = await createOnce('orders', {
        ...fields,
        ...(kind === 'DINE_IN' ? { tableid } : {}),
        zone,
        voucher,
        method,
        kind,
        items: cart,
        expectedTotal: quoted.total,
      });
      R(r);
      setCart([]);
    });
  }
  return (
    <main className="wrap section standalone">
      <span className="eyebrow">ĐẶT MÓN</span>
      <h1>Giỏ hàng</h1>
      {cart.length ? (
        <div className="split">
          <div className="panel">
            <h2>Món đã chọn</h2>
            {cart.map((l, i) => (
              <div className="cartline" key={i}>
                <img src={l.image} alt="" />
                <div>
                  <b>{l.name}</b>
                  <small>
                    {describeLine(l)}
                  </small>
                  {l.note && <small>{l.note}</small>}
                  <strong>{fmt((quoted?.lines?.[i]?.price ?? l.price) * l.qty)}</strong>
                  <button type="button" className="textlink" disabled={!boot.products.some(p=>p.id===l.id)} onClick={()=>setEditing(i)}>Sửa tùy chọn</button>
                  {!boot.products.some(p=>p.id===l.id) && <small className="alerttext">Món đã ngừng bán. Vui lòng bỏ khỏi giỏ.</small>}
                </div>
                <div className="step">
                  <button aria-label="Giảm số lượng" onClick={() => qty(i, l.qty - 1)}>
                    −
                  </button>
                  {l.qty}
                  <button
                    aria-label="Tăng số lượng"
                    disabled={l.qty >= 30}
                    onClick={() => qty(i, l.qty + 1)}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
            <a href="/menu" className="linkbtn">
              Chọn thêm món
            </a>
          </div>
          <form className="form panel" onSubmit={submit}>
            <h2>Hình thức đặt món</h2>
            <div className="tabs" aria-label="Hình thức đặt món">
              {[['DELIVERY', 'Giao tận nơi'], ['DINE_IN', 'Tại quán']].map(([value, title]) =>
                <button type="button" key={value} aria-pressed={kind === value}
                  className={kind === value ? 'active' : ''} onClick={() => {
                    K(value);
                   }}>{title}</button>)}
            </div>
            <Field title="Họ tên" name="name" required defaultValue={boot.user?.name || ''} />
            <Field
              title="Điện thoại"
              name="phone"
              type="tel"
              required
              defaultValue={boot.user?.phone || ''}
            />
            {kind === 'DINE_IN' && <>
              <Select title="Bàn phục vụ" required value={tableid} onChange={e => setTableid(e.target.value)}
                options={[["", "Chọn bàn đã được nhân viên mở"], ...activeTables.map(t => [t.id, t.name + ' · ' + t.area])]} />
              <Field title="Mã phục vụ tại bàn" name="visitCode" required={!member} autoComplete="off" maxLength={40} />
              <small className="muted">Xin mã phục vụ từ nhân viên. Thành viên đã check-in lịch đặt của mình có thể để trống mã. Gọi thêm món dùng cùng bàn và mã đến khi trả bàn.</small>
              <Notice text={dining.error || (!activeTables.length ? 'Chưa có bàn đang phục vụ. Nhờ nhân viên mở bàn hoặc check-in.' : '')} />
            </>}
            {kind === 'DELIVERY' && <Field title="Địa chỉ giao hàng" name="address" minLength={5} required />}
            {kind === 'DELIVERY' && zones.length > 0 && (
              <Select
                title="Khu vực giao hàng"
                required
                value={zone}
                onChange={e => Z(e.target.value)}
                options={[
                  ['', 'Chọn khu vực'],
                  ...zones.map(z => [z, z + ' · ' + fmt(boot.config.zones[z])]),
                ]}
              />
            )}
            <Select
              title="Thanh toán"
              value={method}
              onChange={e => M(e.target.value)}
              options={[kind === 'DINE_IN' ? ['CASH', 'Thanh toán tại quầy'] : ['COD', 'Thanh toán khi nhận hàng'], ...(boot.config.qr ? [['QR', 'Thanh toán online · VietQR']] : []), ...(member ? [['WALLET', 'Thanh toán online · Ví thành viên']] : [])]}
            />
            {member && (
              <small role="status">
                {wallet === undefined
                  ? account.error || 'Đang kiểm tra số dư ví…'
                  : 'Số dư ví: ' + fmt(wallet) + (quoted && !walletEnough
                    ? ' · Còn thiếu ' + fmt(quoted.total - wallet)
                    : '')}
              </small>
            )}
            {member && (
              <Select
                title="Voucher"
                name="voucher"
                value={voucher}
                onChange={e => V(e.target.value)}
                options={[
                  ['', 'Không sử dụng'],
                  ...(account.data?.vouchers || [])
                    .filter(v => v.state === 'AVAILABLE')
                    .map(v => [v.id, v.title]),
                ]}
              />
            )}
            <div className="invoice">
              <span>
                Tạm tính <b>{fmt(quoted?.subtotal ?? total)}</b>
              </span>
              {kind === 'DELIVERY' && (
                <span>
                  Phí giao <b>{quoted ? fmt(quoted.fee) : '—'}</b>
                </span>
              )}
              <span>
                Ưu đãi <b>{quoted ? fmt(quoted.discount) : '—'}</b>
              </span>
              <span>
                Tổng thanh toán <strong>{quoted ? fmt(quoted.total) : '—'}</strong>
              </span>
            </div>
            <Notice text={error || quoteError} />
            <button className="primary" disabled={busy || !quoted || (method === 'WALLET' && !walletEnough) || (kind === 'DINE_IN' && !activeTables.some(t => t.id === tableid))}>
              {kind === 'DELIVERY' ? 'Đặt giao hàng' : 'Đặt món tại quán'}
            </button>
          </form>
        </div>
      ) : (
        <div className="panel empty">
          <Icon name="bag" size={32} />
          <p>Giỏ hàng đang trống.</p>
          <a className="primary" href="/menu">
            Chọn món
          </a>
        </div>
      )}
      {editProduct && <Customize key={editing+'-'+editProduct.id} p={editProduct} initial={cart[editing]}
        close={()=>setEditing(null)} add={item=>setCart(cart.map((l,i)=>i===editing?item:l))}/>}
      {result && (
        <Receipt result={result} close={() => location.assign('/track-order/' + result.id)} />
      )}
    </main>
  );
}
export function Booking() {
  const { boot, login } = useStore(),
    [initial] = useState(() => {
      const d = new Date(Date.now() + 3600000);
      d.setUTCMinutes(0, 0, 0);
      return d;
    }),
    [start, S] = useState(localTime(initial)),
    [end, E] = useState(localTime(new Date(+initial + boot.config.duration * 60000))),
    [guests, G] = useState(2),
    [chosenTable, chooseTable] = useState(''),
    [method, M] = useState(boot.config.qr ? 'QR' : 'COUNTER'),
    [result, R] = useState(null);
  const valid = start && end && end > start;
  const path = valid
    ? 'tables?' + new URLSearchParams({ start: iso(start), end: iso(end) })
    : 'tables';
  const { data, error: loadError } = useRemote(path),
    { run, error, busy } = useTask();
  const tables = valid && Array.isArray(data) ? data : [];
  const validGuests = Number.isSafeInteger(guests) && guests >= 1;
  const canChoose = t => valid && validGuests && !loadError && !t.busy && t.capacity >= guests;
  const selected = tables.find(t => t.id === chosenTable);
  const selectedAvailable = !!selected && canChoose(selected);
  const available = tables.some(canChoose);
  const areas = [...new Set(tables.map(t => t.area))];
  async function submit(e) {
    e.preventDefault();
    if (!selectedAvailable || busy) return;
    if (!boot.user) { login(); return; }
    const fields = formData(e);
    await run(async () => {
      try {
        const r = await createOnce('book', {
          ...fields,
          tableid: selected.id,
          guests,
          method,
          start: iso(start),
          end: iso(end),
        });
        R(r);
      } finally {
        window.dispatchEvent(new Event('ck-refresh'));
      }
    });
  }
  return (
    <main className="wrap section standalone">
      <span className="eyebrow">TRONG NHÀ & SÂN VƯỜN</span>
      <h1>Đặt bàn</h1>
      <p className="muted">
        Cọc {fmt(boot.config.deposit)} mỗi lượt. Thời gian trên lịch tính theo giờ Việt Nam.
      </p>
      <div className="split">
        <div className="panel">
          <h2>Chọn khung giờ</h2>
          <div className="grid2">
            <Field
              title="Từ"
              type="datetime-local"
              value={start}
              onChange={e => {
                const v = e.target.value;
                chooseTable('');
                S(v);
                if (v) E(localTime(new Date(+new Date(iso(v)) + boot.config.duration * 60000)));
              }}
            />
            <Field
              title="Đến"
              type="datetime-local"
              value={end}
              onChange={e => {
                chooseTable('');
                E(e.target.value);
              }}
            />
          </div>
          <Field
            title="Số khách"
            type="number"
            min={1}
            max={6}
            value={guests}
            onChange={e => {
              chooseTable('');
              G(+e.target.value);
            }}
          />
          <h2>Chọn bàn</h2>
          <p className="muted">Chọn vị trí trong nhà hoặc sân vườn theo khung giờ. Bàn không đủ chỗ hoặc đã có lịch sẽ không chọn được.</p>
          {valid && !data && !loadError && <p role="status" className="muted">Đang kiểm tra lịch trống...</p>}
          {valid && !!tables.length && areas.map(area => (
            <section key={area} aria-label={area}>
              <h3>{area}</h3>
              <div className="tiles">
                {tables.filter(t => t.area === area).map(t => {
                  const allowed = canChoose(t);
                  const status = t.state === 'MAINTENANCE' ? 'Bảo trì' : t.busy ? 'Không trống trong khung giờ' : t.capacity < guests ? 'Không đủ chỗ' : 'Trống trong khung giờ';
                  return (
                    <button type="button" key={t.id}
                      className={'tile' + (selectedAvailable && chosenTable === t.id ? ' selected' : '')}
                      disabled={!allowed || busy} aria-pressed={selectedAvailable && chosenTable === t.id}
                      aria-label={'Chọn bàn ' + t.id + ' — ' + t.name + ' — ' + t.area}
                      onClick={() => chooseTable(t.id)}>
                      <strong>{t.name} · {t.id}</strong>
                      <span>{t.capacity} chỗ ngồi</span>
                      <span className={'pill ' + (allowed ? 'available' : 'hold')}>{status}</span>
                      {t.stateNow !== 'AVAILABLE' && <span>Hiện tại: {label(t.stateNow)}</span>}
                      {selectedAvailable && chosenTable === t.id && <span>Đang chọn</span>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
          <Notice text={loadError || (!valid ? 'Giờ kết thúc phải sau giờ bắt đầu.' : !validGuests ? 'Số khách phải là số nguyên dương.' : data && !available ? 'Không còn bàn phù hợp. Bạn có thể chọn giờ khác.' : chosenTable && !selectedAvailable ? 'Bàn đã chọn không còn phù hợp. Vui lòng chọn lại.' : '')} />
        </div>
        <form className="form panel" onSubmit={submit}>
          <h2>Thông tin giữ bàn</h2>
          <div className="invoice">
            <span>Bàn đã chọn <strong>{selectedAvailable ? selected.name + ' · ' + selected.id : 'Chưa chọn bàn'}</strong></span>
            {selectedAvailable && <span>Khu vực <strong>{selected.area} · {selected.capacity} chỗ</strong></span>}
          </div>
          <p className="muted">Quán giữ đúng bàn bạn chọn, không tự đổi sang bàn khác.</p>
          <Field title="Tên người đặt" name="name" required defaultValue={boot.user?.name || ''} />
          <Field
            title="Điện thoại"
            name="phone"
            type="tel"
            required
            defaultValue={boot.user?.phone || ''}
          />
          <Select title="Phương thức thanh toán cọc" value={method}
            onChange={e => M(e.target.value)}
            options={[['COUNTER', 'Thanh toán tại quầy'], ...(boot.config.qr ? [['QR', 'Thanh toán online · VietQR']] : [])]} />
          <div className="invoice">
            <span>
              Tiền cọc <strong>{fmt(boot.config.deposit)}</strong>
            </span>
          </div>
          <p className="muted">Hoàn tất cọc trong {boot.config.hold} phút (không quá giờ kết thúc lịch) để xác nhận lịch.</p>
          <Notice text={error} />
          <button className="primary" disabled={!selectedAvailable || busy}>
            {boot.user ? 'Giữ bàn · thanh toán trong ' + boot.config.hold + ' phút' : 'Đăng nhập để đặt cọc'}
          </button>
        </form>
      </div>
      {result && (
        <Receipt
          result={result}
          close={() => location.assign('/track-order/' + result.booking.id)}
        />
      )}
    </main>
  );
}
export function Track() {
  const codeFrom = location.pathname.split('/')[2] || '';
  const [code, C] = useState(codeFrom),
    [phone, P] = useState(() => sessionStorage.getItem('ck-track-' + codeFrom) || ''),
    [result, R] = useState(null),
    [query, Q] = useState(null),
    { run, busy, error } = useTask();
  const tableList = useRemote(result?.type === 'order' && result.kind === 'DINE_IN' && !result.tableid ? 'tables' : 'bootstrap');
  const tables = Array.isArray(tableList.data) ? tableList.data.filter(t => t.state === 'OCCUPIED') : [];
  async function attach(e) {
    e.preventDefault();
    const values = formData(e);
    await run(async () => {
      await api('seat', { ...query, ...values });
      R(await api('track', query));
      window.dispatchEvent(new Event('ck-refresh'));
    });
  }
  async function search(c, p) {
    await run(async () => {
      const v = await api('track', { code: c, phone: p });
      R(v);
      Q({ code: c, phone: p });
      storeReceipt(c, p);
    });
  }
  useEffect(() => {
    if (codeFrom && phone) search(codeFrom, phone);
  }, []);
  useEffect(() => {
    if (!query) return;
    let live = true;
    const load = () =>
      api('track', query)
        .then(r => {
          if (live) R(r);
        })
        .catch(() => {});
    const t = setInterval(load, 20000);
    window.addEventListener('ck-refresh', load);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener('ck-refresh', load);
    };
  }, [query]);
  return (
    <main className="wrap section standalone trackPage">
      <div className="trackHead">
        <span className="eyebrow">ĐƠN HÀNG & LỊCH ĐẶT BÀN</span>
        <h1>Tra cứu</h1>
      </div>
      <div className="split trackSplit">
        <form
          className="form panel"
          onSubmit={e => {
            e.preventDefault();
            R(null);
            Q(null);
            search(code, phone);
          }}
        >
          <Field
            title="Mã đơn hoặc mã đặt bàn"
            required
            value={code}
            onChange={e => C(e.target.value.trim())}
          />
          <Field
            title="Số điện thoại đã đặt"
            required
            type="tel"
            value={phone}
            onChange={e => P(e.target.value)}
          />
          <Notice text={error} />
          <button className="primary" disabled={busy}>
            Tra cứu
          </button>
        </form>
        {result && (
          <div className="panel">
            <div className="sectionline">
              <h2>{result.type === 'order' ? 'Đơn hàng' : 'Lịch đặt bàn'}</h2>
              <Pill value={result.state} />
            </div>
            <p className="code">{result.id}</p>
            {result.tableid && <p>Bàn · {result.tableid}</p>}
            {result.type === 'order' && result.kind === 'DINE_IN' && !result.tableid && !['COMPLETED','CANCELLED'].includes(result.state) && query && (
              <form className="form" onSubmit={attach}>
                <p className="muted">Đơn cũ chưa có bàn. Nhờ nhân viên mở bàn và cung cấp mã phục vụ.</p>
                <Select title="Bàn phục vụ" name="tableid" required options={[["", "Chọn bàn"], ...tables.map(t => [t.id,t.name])]} />
                <Field title="Mã phục vụ tại bàn" name="visitCode" autoComplete="off" maxLength={40} />
                <button className="primary" disabled={busy || !tables.length}>Gắn bàn vào đơn</button>
              </form>
            )}
            {result.lines?.map((l, i) => (
              <p key={i}>
                {l.qty} × {l.name} · {describeLine(l)}{l.note?' · '+l.note:''}
              </p>
            ))}
            {result.table && (
              <p>
                {result.table} · {dt(result.start)} – {dt(result.end)}
              </p>
            )}
            {result.type === 'booking' && result.state === 'HOLD' && <DepositCountdown expiry={result.expiry} />}
            <Payment p={result.payment} />
          </div>
        )}
      </div>
    </main>
  );
}
export function Account() {
  const { boot, login, toast } = useStore();
  if (!boot.user)
    return (
      <main className="wrap section">
        <h1>Tài khoản</h1>
        {new URLSearchParams(location.search).get('deletion')==='scheduled'&&<p className="panel">Đã ghi nhận yêu cầu xóa sau 10 ngày. Đăng nhập lại nếu muốn hủy. {new URLSearchParams(location.search).get('notice')==='failed'?'Email thông báo chưa gửi được.':''}</p>}
        <button className="primary" onClick={login}>
          Đăng nhập thành viên
        </button>
      </main>
    );
  if (boot.user.role !== 'CUSTOMER')
    return (
      <main className="wrap section">
        <h1>{boot.user.name}</h1>
        <a className="primary" href={boot.user.role === 'ADMIN' ? '/admin' : '/staff'}>
          Mở khu vực làm việc
        </a>
      </main>
    );
  if(boot.user.deletionState==='PENDING') return <main className="wrap section standalone"><h1>{boot.user.name}</h1><AccountDeletion user={boot.user}/></main>;
  return <Member />;
}
function Member() {
  const { data, error } = useRemote('account?compact=1'),
    { toast } = useStore(),
    task = useTask(),
    [pay, P] = useState(null);
  const contactTask = useTask();
  const [contact, setContact] = useState(null);
  const topups = useRemotePage('member-topups', {}, 10);
  const selectedPay = useRemote(pay ? 'member-payment?' + new URLSearchParams({id:pay.id}) : null);
  async function act(path, b) {
    await task.run(async () => {
      const r = await (['topup', 'redeem'].includes(path) ? createOnce : api)(path, b);
      if (r.payment) P(r.payment);
      else toast('Đã lưu.');
      window.dispatchEvent(new Event('ck-refresh'));
    });
  }
  if (!data) return <p className="wrap section">{error || 'Đang tải…'}</p>;
  return (
    <main className="wrap section standalone">
      <span className="eyebrow">THÀNH VIÊN</span>
      <h1>{data.user.name}</h1>
      <div className="stats">
        <Stat title="Số dư ví">{fmt(data.wallet)}</Stat>
        <Stat title="Điểm hiện có">{data.points}</Stat>
        <Stat title="Hạng thành viên">{data.tier}</Stat>
        <Stat title="Đơn đã đặt">{data.orderCount}</Stat>
      </div>
      <Notice text={task.error} />
      <details className="panel">
        <summary>Đổi số điện thoại hoặc email</summary>
        <form className="form" key={contact ? 'confirm' : 'request'} onSubmit={e => {
          e.preventDefault();
          const fields = formData(e);
          contactTask.run(async () => {
            await api('profile', { ...fields, action: contact ? 'contact-confirm' : 'contact-request' });
            if (contact) {
              setContact(null);
              toast('Đã cập nhật thông tin liên hệ.');
              window.dispatchEvent(new Event('ck-refresh'));
            } else {
              setContact({ email: fields.email.trim().toLowerCase(), phone: fields.phone });
            }
          });
        }}>
          {contact ? <>
            <p>Mã có hiệu lực trong 15 phút. Kiểm tra thư gửi đến {data.user.email}.</p>
            <Field title="Mã từ email hiện tại" name="oldCode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
            {contact.email !== data.user.email && <Field title={'Mã từ email mới · ' + contact.email} name="newCode" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required />}
            <button type="button" disabled={contactTask.busy} onClick={() => setContact(null)}>Quay lại</button>
          </> : <>
            <Field title="Số điện thoại" type="tel" name="phone" autoComplete="tel" required defaultValue={data.user.phone} />
            <Field title="Email đăng nhập" type="email" name="email" autoComplete="email" required defaultValue={data.user.email} />
            <Field title="Mật khẩu hiện tại" type="password" name="current" autoComplete="current-password" required />
          </>}
          <Notice text={contactTask.error} />
          <button disabled={contactTask.busy}>{contact ? 'Xác nhận thay đổi' : 'Gửi mã xác nhận qua email'}</button>
        </form>
      </details>
      <div className="split">
        <div className="panel">
          <h2>Ví & điểm</h2>
          <form
            onSubmit={e => {
              e.preventDefault();
              act('topup', { amount: +formData(e).amount });
            }}
            className="form"
          >
            <Field
              name="amount"
              title="Số tiền nạp (đ)"
              type="number"
              defaultValue="50000"
              min="10000"
              max="10000000"
              required
            />
            <button disabled={task.busy} className="primary">
              Nạp bằng VietQR
            </button>
          </form>
          <h3>Đổi điểm</h3>
          <PagedList items={data.rewards} label="phần thưởng" render={r => (
            <div className="rowitem" key={r.id}>
              <div>
                {r.title}
                <small>{r.points} điểm</small>
              </div>
              <button
                disabled={task.busy || data.points < r.points}
                onClick={() => act('redeem', { id: r.id })}
              >
                Đổi
              </button>
            </div>
          )} />
          <h3>Quà sinh nhật</h3>
          {data.birthday ? (
            <button
              disabled={task.busy}
              onClick={() => act('profile', { action: 'birthday-gift' })}
            >
              Nhận quà trong tháng sinh
            </button>
          ) : (
            <form
              className="form"
              onSubmit={e => {
                e.preventDefault();
                act('profile', { ...formData(e), action: 'birthday' });
              }}
            >
              <Field title="Ngày sinh (khai báo một lần)" name="birthday" type="date" required />
              <button>Lưu ngày sinh</button>
            </form>
          )}
          <h3>Voucher của tôi</h3>
          <PagedList items={data.vouchers.filter(v => v.state === 'AVAILABLE')} label="voucher" empty="Chưa có voucher." render={v => <p key={v.id}>{v.title} · <code>{v.id}</code></p>} />
        </div>
        <div className="panel">
          <h2>Lịch sử mua hàng</h2>
          <RemoteDataTable resource="member-orders" label="đơn hàng" empty="Chưa có đơn hàng nào."
            columns={['Mã đơn', 'Ngày', 'Trạng thái', 'Tổng']}
            row={o => [<a href={'/track-order/' + o.id} onClick={() => storeReceipt(o.id, o.phone)}>{o.id}</a>, dt(o.created), label(o.state), fmt(o.total)]} />
          <h3>Lịch sử đặt bàn & cọc bàn</h3>
          <RemoteDataTable resource="member-bookings" label="lịch đặt" empty="Chưa có lịch đặt bàn nào."
            columns={['Mã bàn', 'Giờ hẹn', 'Khách', 'Tiền cọc', 'Trạng thái']}
            row={b => [<a href={'/track-order/' + b.id} onClick={() => storeReceipt(b.id,b.phone)}>{b.tableid} · {b.id}</a>,dt(b.startat),b.guests + ' khách',fmt(b.deposit),label(b.state)]} />
          <h3>Giao dịch thành viên</h3>
          <RemoteDataTable resource="member-ledger" label="giao dịch" columns={['Ngày','Loại','Thay đổi']}
            row={l => [dt(l.created),label(l.kind),l.kind === 'WALLET' ? fmt(l.delta) : l.delta]} />
          <h3>Phiếu nạp ví</h3>
          <Notice text={topups.error} />
          {topups.loading && <p role="status" className="muted">Đang tải phiếu…</p>}
          {topups.rows.map(p => <button className="linkbtn block" key={p.id} onClick={() => P(p)}>{dt(p.created)} · {fmt(p.amount)} · {label(p.state)}</button>)}
          {!topups.rows.length && !topups.loading && !topups.error && <p className="muted">Chưa có phiếu nạp ví.</p>}
          <PageBar model={topups} label="phiếu" />
          <h3>Góp ý với quán</h3>
          <FeedbackForm onSuccess={() => { toast('Đã gửi góp ý.'); window.dispatchEvent(new Event('ck-refresh')); }} />
        </div>
      </div>
      <AccountDeletion user={data.user}/>
      {pay && (
        <Modal title="Nạp ví thành viên" onClose={() => P(null)}>
          <Payment p={selectedPay.data?.id === pay.id ? selectedPay.data : pay} />
        </Modal>
      )}
    </main>
  );
}
