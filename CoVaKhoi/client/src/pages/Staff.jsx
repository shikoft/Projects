import React, { useEffect, useState } from 'react';
import { api, createOnce, fmt, dt, label, formData, next } from '../api.js';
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
  DataTable,
  RemoteDataTable,
} from '../components/Common.jsx';
import { Customize } from '../components/Shop.jsx';
import { describeLine, matchesMenu } from '../menu.js';
import { useRemotePage, usePage, PageBar } from '../components/Pagination.jsx';
export function Gate({ admin = false, children }) {
  const { boot, login } = useStore();
  const ok = boot.user && (admin ? boot.user.role === 'ADMIN' : boot.user.role !== 'CUSTOMER');
  if (ok) return children;
  return (
    <main className="wrap section">
      <div className="panel gate">
        <Icon name="user" size={34} />
        <h1>{admin ? 'Quản trị' : 'Nhân viên'}</h1>
        <p>
          {boot.user
            ? 'Tài khoản hiện tại chưa được cấp quyền.'
            : 'Đăng nhập để mở khu vực làm việc.'}
        </p>
        <button className="primary" onClick={login}>
          Đăng nhập
        </button>
      </div>
    </main>
  );
}
export function Staff({ embedded = false }) {
  const { data, error } = useRemote('work?compact=1'),
    { boot, toast } = useStore(),
    task = useTask();
  const can = k => boot.permissions.includes(k);
  const tabs = [
    ['orders', 'Đơn hàng'],
    ...(can('pos') ? [['pos', 'Bán tại quầy']] : []),
    ...(can('tables') ? [['tables', 'Bàn & lịch đặt']] : []),
    ...(can('pay') ? [['payments', 'Thu / hoàn tiền']] : []),
    ...(boot.user?.role === 'ADMIN' ? [['topups', 'Duyệt nạp ví']] : []),
    ['shift', 'Ca làm việc'],
  ];
  const [tab, T] = useState('orders'),
    [filter, F] = useState('OPEN'),
    [confirm, C] = useState(null),
    [detailId, D] = useState(null);
  async function action(path, b) {
    await task.run(async () => {
      await api(path, b);
      C(null);
      toast('Đã cập nhật.');
      window.dispatchEvent(new Event('ck-refresh'));
    });
  }
  const orderPage = useRemotePage('staff-orders', { filter }, 10, tab === 'orders');
  if (!data) return <p className="wrap">{error || 'Đang tải nghiệp vụ…'}</p>;
  const detail = orderPage.rows.find(order => order.id === detailId);
  const rows = orderPage.rows;
  return (
    <section className={embedded ? '' : 'wrap section standalone'}>
      {!embedded && (
        <>
          <span className="eyebrow">{label(boot.user.role)}</span>
          <h1>Quầy vận hành</h1>
        </>
      )}
      <div className="tabs">
        {tabs.map(([k, v]) => (
          <button key={k} className={k === tab ? 'active' : ''} onClick={() => T(k)}>
            {v}
          </button>
        ))}
      </div>
      <Notice text={task.error || error} />
      {tab === 'orders' && (
        <div className="panel">
          <div className="sectionline">
            <h2>{can('kitchen') && !can('orders') ? 'Hàng chờ pha chế' : 'Đơn hàng'}</h2>
            <Select
              aria-label="Lọc đơn"
              value={filter}
              onChange={e => F(e.target.value)}
              options={[
                ['OPEN', 'Đang phục vụ'],
                ['ALL', 'Tất cả'],
                'PENDING',
                'PREPARING',
                'SHIPPING',
                'COMPLETED',
                'CANCELLED',
              ]}
            />
          </div>
          <div className="orderList">
          {rows.map(o => (
            <article className="order" key={o.id}>
              <div className="sectionline">
                <div>
                  <b>
                    {o.name || label(o.kind)} {o.tableid && ' · ' + o.tableid}
                  </b>
                  <small>
                    {dt(o.created)} · {o.id}
                  </small>
                </div>
                <Pill value={o.state} />
              </div>
              <p>{o.lines.map(l => l.qty + ' × ' + l.name + ' (' + describeLine(l) + (l.note?' · '+l.note:'') + ')').join(', ')}</p>
              {o.kind === 'DINE_IN' && !data.tables.some(t => t.id === o.tableid && t.state === 'OCCUPIED' && t.visit && t.visit === o.visit) && !['COMPLETED','CANCELLED'].includes(o.state) && can('orders') && (
                <form className="form" onSubmit={e => { e.preventDefault(); action('seat', { code:o.id, tableid:formData(e).tableid }); }}>
                  <Select title="Gắn bàn cho đơn cũ" name="tableid" required options={[["", "Chọn bàn đang phục vụ"], ...data.tables.filter(t => t.state === 'OCCUPIED' && t.visit).map(t => [t.id,t.name])]} />
                  <button type="submit" disabled={task.busy}>Gắn bàn</button>
                </form>
              )}
              <div className="actionrow">
                <button onClick={() => D(o.id)}>Chi tiết / xuất hóa đơn</button>
                {next(o) && (o.kind !== 'DINE_IN' || data.tables.some(t => t.id === o.tableid && t.state === 'OCCUPIED' && t.visit && t.visit === o.visit)) &&
                  (['PREPARING', 'READY'].includes(next(o)) ? can('kitchen') : can('orders')) && (
                    <button
                      className="primary"
                      disabled={task.busy}
                      onClick={() => action('order-action', { id: o.id, state: next(o) })}
                    >
                      {label(next(o))} <Icon name="arrow" size={15} />
                    </button>
                  )}
                {can('pay') && o.payment?.state === 'PENDING' && (
                  <button
                    onClick={() =>
                      C({
                        path: 'pay',
                        id: o.payment.id,
                        title: 'Xác nhận đã thu ' + fmt(o.total) + '?',
                      })
                    }
                  >
                    Thu tiền
                  </button>
                )}
                {can('orders') &&
                  o.state !== 'CANCELLED' &&
                  (o.state !== 'COMPLETED' || can('admin')) && (
                    <button
                      onClick={() =>
                        C({
                          path: 'order-action',
                          id: o.id,
                          state: 'CANCELLED',
                          title: 'Hủy đơn ' + o.id + '?',
                        })
                      }
                    >
                      Hủy đơn
                    </button>
                  )}
              </div>
            </article>
          ))}
          </div>
          <Notice text={orderPage.error} />
          {orderPage.loading && <p role="status" className="muted">Đang tải đơn hàng…</p>}
          {!rows.length && !orderPage.loading && !orderPage.error && <p className="muted">Chưa có đơn trong danh sách này.</p>}
          <PageBar model={orderPage} label="đơn hàng" />
        </div>
      )}
      {tab === 'pos' && <POS tables={data.tables} />}
      {tab === 'tables' && (
        <>
                  <section className="panel"><h2>Quản lý trạng thái bàn</h2>
          <div className="tiles">
            {data.tables.map(t => (
              <div className="tile" key={t.id}>
                <b>{t.name}</b>
                <Pill value={t.stateNow} />
                {t.state === 'OCCUPIED' && t.visit && <details><summary>Mã phục vụ (cung cấp cho khách tại bàn)</summary><small className="code" style={{overflowWrap:'anywhere'}}>{t.visit}</small></details>}
                <small>
                  {t.area} · {t.capacity} ghế
                </small>
                {t.next && (
                  <small className={t.state === 'OCCUPIED' ? 'alerttext' : ''}>
                    Lịch giữ bàn {dt(t.next)}
                  </small>
                )}
                <div className="actionrow">
                  {(t.stateNow === 'RESERVED'
                    ? []
                    : {
                        AVAILABLE: ['OCCUPIED', 'MAINTENANCE'],
                        OCCUPIED: ['CLEANING'],
                        CLEANING: ['AVAILABLE'],
                        MAINTENANCE: ['AVAILABLE'],
                      }[t.state] || []
                  ).map(s => (
                    <button
                      key={s}
                      disabled={task.busy}
                      onClick={() => s === 'CLEANING'
                        ? C({ path: 'table', id: t.id, version: t.version, state: s,
                            title: 'Xác nhận khách đã rời ' + t.name + ' để chuyển bàn sang dọn dẹp?' })
                        : action('table', { id: t.id, version: t.version, state: s })}
                    >
                      {s === 'CLEANING' ? 'Xác nhận khách đã về' : s === 'AVAILABLE' ? 'Xác nhận bàn trống' : label(s)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          </section>
          <div className="panel">
            <div className="sectionline">
              <h2>Lịch đặt bàn</h2>
              <a className="textlink" href="/booking">
                Tạo lịch đặt
              </a>
            </div>
            <RemoteDataTable resource="staff-bookings" label="lịch đặt"
              columns={['Bàn / khách', 'Khung giờ', 'Cọc', 'Trạng thái', 'Xử lý']}
              row={b => [
                <>
                  {b.tableid} · {b.name}
                  <small>
                    {b.phone} · {b.guests} khách
                  </small>

        </>,
                dt(b.startat) + ' – ' + dt(b.endat),
                fmt(b.deposit),
                <Pill value={b.state} />,
                <div className="actionrow">
                  {b.state === 'HOLD' && can('pay') && (
                    <button
                      onClick={() =>
                        C({
                          path: 'pay',
                          id: b.payment.id,
                          title: 'Đã nhận cọc ' + fmt(b.deposit) + '?',
                        })
                      }
                    >
                      Nhận cọc
                    </button>
                  )}
                  {b.state === 'CONFIRMED' && (
                    <>
                      <button
                        onClick={() => action('booking-action', { id: b.id, action: 'CHECK_IN' })}
                      >
                        Check-in
                      </button>
                      <button
                        onClick={() =>
                          C({
                            path: 'booking-action',
                            id: b.id,
                            action: 'NO_SHOW',
                            title: 'Ghi nhận khách vắng?',
                          })
                        }
                      >
                        Vắng
                      </button>
                    </>
                  )}
                  {['HOLD', 'CONFIRMED'].includes(b.state) && (
                    <button
                      onClick={() =>
                        C({
                          path: 'booking-action',
                          id: b.id,
                          action: 'CANCEL',
                          title: 'Hủy lịch đặt bàn?',
                        })
                      }
                    >
                      Hủy
                    </button>
                  )}
                </div>,
              ]}
            />
          </div>
        </>
      )}
      {['payments', 'topups'].includes(tab) && (
        <div className="panel">
          <h2>{tab === 'topups' ? 'Duyệt nạp ví' : 'Đối soát thanh toán'}</h2>
          <p className="muted">Đối chiếu mã, số tiền và tài khoản nhận trước khi xác nhận.</p>
          <RemoteDataTable key={tab} resource={tab === 'topups' ? 'staff-topups' : 'staff-payments'} label="phiếu"
            columns={['Mã thanh toán', 'Nguồn', 'Số tiền', 'Trạng thái', 'Thao tác']}
            row={p => [
              <>
                {p.id}
                <small>{p.target}</small>
              </>,
              label(p.purpose) + ' · ' + label(p.method),
              fmt(p.amount),
              <Pill value={p.state} />,
              p.state === 'PENDING' ? (
                <button
                  onClick={() =>
                    C({
                      path: 'pay',
                      id: p.id,
                      title: 'Đã nhận đúng ' + fmt(p.amount) + ' cho ' + p.id + '?',
                    })
                  }
                >
                  {p.purpose === 'TOPUP' ? 'Duyệt nạp ví' : 'Xác nhận thu'}
                </button>
              ) : p.state === 'REFUND_DUE' ? (
                <button
                  onClick={() =>
                    C({
                      path: 'refund-finish',
                      id: p.id,
                      title: 'Đã hoàn ' + fmt(p.amount) + ' cho khách?',
                    })
                  }
                >
                  Ghi đã hoàn
                </button>
              ) : (
                '—'
              ),
            ]}
          />
        </div>
      )}
      {tab === 'shift' && (
        <div className="split">
          <form
            key={data.shift?.id || 'new'}
            className="form panel"
            onSubmit={e => {
              e.preventDefault();
              action('shift', {
                action: data.shift ? 'close' : 'open',
                amount: +formData(e).amount,
              });
            }}
          >
            <h2>{data.shift ? 'Kết ca' : 'Mở ca'}</h2>
            {data.shift && (
              <p>
                Mở lúc {dt(data.shift.startat)} · Quỹ đầu {fmt(data.shift.opening)}
              </p>
            )}
            <Field
              type="number"
              min="0"
              required
              title={data.shift ? 'Tiền mặt đếm được (đ)' : 'Quỹ tiền mặt đầu ca (đ)'}
              name="amount"
            />
            <button className="primary" disabled={task.busy}>
              {data.shift ? 'Đóng ca' : 'Mở ca'}
            </button>
          </form>
          <div className="panel">
            <h2>Lịch làm việc</h2>
            <RemoteDataTable resource="staff-roster" label="lịch làm"
              columns={['Từ', 'Đến', 'Ghi chú']}
              row={r => [dt(r.startat), dt(r.endat), r.note]}
            />
          </div>
        </div>
      )}
      {confirm && (
        <Modal title="Xác nhận thao tác" onClose={() => C(null)}>
          <p>{confirm.title}</p>
          <Notice text={task.error} />
          <button
            className="primary"
            disabled={task.busy}
            onClick={() => {
              const { path, title, ...b } = confirm;
              action(path, { ...b, verified: true });
            }}
          >
            Xác nhận
          </button>
        </Modal>
      )}
      {detail && (
        <Modal title={detail.payment?.state === 'PAID' ? 'Hóa đơn bán hàng' : 'Phiếu đơn hàng'}
          variant="orderInvoice" onClose={() => D(null)}>
          <div className="receipt">
            <h3>{boot.config.brand || 'Cỏ & Khói'}</h3>
            {boot.config.address && <p>{boot.config.address}</p>}
            <p>
              {detail.id} · {dt(detail.created)}
            </p>
            <p>
              {label(detail.kind)} {detail.tableid} · {detail.name} {detail.phone}
            </p>
            {detail.address && <p>{detail.address}</p>}
            {detail.lines.map((l, i) => (
              <div className="rowitem" key={i}>
                <div>
                  {l.qty} × {l.name}
                  <small>
                    {describeLine(l)} {l.note}
                  </small>
                </div>
                {fmt(l.price * l.qty)}
              </div>
            ))}
            <p>
              Giảm {fmt(detail.discount)}{detail.kind === 'DELIVERY' && ' · Phí giao ' + fmt(detail.fee)}
            </p>
            <strong>Tổng {fmt(detail.total)}</strong>
            {detail.payment && (
              <>
                <p>{label(detail.payment.method)} · {label(detail.payment.state)}</p>
                <div className="noprint"><Payment p={detail.payment} /></div>
              </>
            )}
          </div>
          <button className="primary noprint" onClick={() => window.print()}>
            {detail.payment?.state === 'PAID' ? 'In hóa đơn / lưu PDF' : 'In phiếu đơn hàng / lưu PDF'}
          </button>
        </Modal>
      )}
    </section>
  );
}
function POS({ tables }) {
  const { boot, toast } = useStore(),
    [items, L] = useState([]),
    [product, P] = useState(null),
    [search, S] = useState(''),
    [category, setCategory] = useState('Tất cả'),
    [editing, setEditing] = useState(null),
    [quoteResponse,setQuoteResponse] = useState(null),
    [quoteError,setQuoteError] = useState(''),
    [kind, K] = useState('TAKEAWAY'),
    [method, M] = useState('CASH'),
    [tableid, setTableid] = useState(''),
    [receipt, R] = useState(null),
    task = useTask();
  const products = boot.products.filter(p => (category==='Tất cả'||p.category===category)&&matchesMenu(p,search));
  const page = usePage(products.length, 6, category+'\n'+search);
  const quoteKey=JSON.stringify([kind,items]);
  const quote=quoteResponse?.key===quoteKey?quoteResponse.data:null;
  useEffect(()=>{
    let live=true;
    setQuoteResponse(null);setQuoteError('');
    if(items.length) api('quote',{kind,items}).then(data=>{if(live)setQuoteResponse({key:quoteKey,data});}).catch(e=>{if(live)setQuoteError(e.message);});
    return ()=>{live=false;};
  },[quoteKey]);
  const seatOptions = tables.filter(t => (t.state === 'AVAILABLE' && !t.busy && t.stateNow !== 'RESERVED') || (t.state === 'OCCUPIED' && t.visit));
  async function submit(e) {
    e.preventDefault();
    if(!quote) return;
    const b = formData(e);
    await task.run(async () => {
      const r = await createOnce('pos', {
        ...b,
        kind,
        ...(kind === 'DINE_IN' ? {tableid} : {}),
        method,
        items,
        memberAuthorized: !!b.memberPassword,
        expectedTotal: quote.total,
      });
      R(r);
      L([]);
      window.dispatchEvent(new Event('ck-refresh'));
    });
  }
  return (
    <div className="split">
      <div className="panel">
        <h2>Chọn món</h2>
        <Field title="Tìm trong thực đơn" value={search} onChange={e => S(e.target.value)} />
        <Select title="Danh mục món" value={category} onChange={e=>setCategory(e.target.value)} options={['Tất cả',...new Set(boot.products.map(p=>p.category))]}/>
        <div className="poslist">
          {products.slice(page.start, page.end).map(p => (
              <button key={p.id} onClick={() => {setEditing(null);P(p);}}>
                <img src={p.image} alt="" />
                <span>
                  {p.name}
                  <small>{fmt(p.price)}</small>
                </span>
                <Icon name="plus" size={15} />
              </button>
            ))}
        </div>
        {!products.length && <p className="muted">Không tìm thấy món.</p>}
        <PageBar model={page} variant="cards" label="món" />
      </div>
      <form className="form panel" onSubmit={submit}>
        <h2>Phiếu tại quầy</h2>
        <Select
          title="Hình thức"
          value={kind}
          onChange={e => K(e.target.value)}
          options={['TAKEAWAY', 'DINE_IN']}
        />
        {kind === 'DINE_IN' && <Select title="Bàn phục vụ" required value={tableid} onChange={e => setTableid(e.target.value)}
          options={[["", "Chọn bàn"], ...seatOptions.map(t => [t.id, t.name + ' · ' + label(t.state)])]} />}
        <Select
          title="Thanh toán"
          value={method}
          onChange={e => M(e.target.value)}
          options={['CASH', ...(boot.config.qr ? ['QR'] : []), 'WALLET']}
        />
        <Field
          name="memberEmail"
          type="email"
          required={method === 'WALLET'}
          title="Email thành viên (nếu có)"
        />
        {method === 'WALLET' && (
          <Field
            type="password"
            autoComplete="off"
            required
            title="Thành viên nhập mật khẩu xác nhận"
            name="memberPassword"
          />
        )}
        {items.map((l, i) => (
          <div className="rowitem" key={i}>
            <span>
              {l.qty} × {l.name}<small>{describeLine(l)}{l.note?' · '+l.note:''}</small>
              <small>{fmt((quote?.lines?.[i]?.price ?? l.price)*l.qty)}</small>
            </span>
            <div className="actionrow">
              <button type="button" disabled={!boot.products.some(p=>p.id===l.id)} onClick={()=>{setEditing(i);P(boot.products.find(p=>p.id===l.id));}}>Sửa</button>
              <button type="button" onClick={() => L(items.filter((_, j) => j !== i))}>Bỏ</button>
            </div>
          </div>
        ))}
        <p>
          Tạm tính <b>{fmt(quote?.subtotal ?? items.reduce((s,l)=>s+l.qty*l.price,0))}</b>
        </p>
        {quote && <div className="invoice"><span>Ưu đãi <b>{fmt(quote.discount)}</b></span><span>Tổng thanh toán <strong>{fmt(quote.total)}</strong></span></div>}
        <Notice text={task.error || quoteError} />
        <button disabled={!items.length || !quote || task.busy || (kind === 'DINE_IN' && !seatOptions.some(t => t.id === tableid))} className="primary">
          Lập đơn tại quầy
        </button>
      </form>
      {product && <Customize key={product.id+'-'+editing} p={product} initial={editing===null?undefined:items[editing]}
        close={()=>{P(null);setEditing(null);}} add={v=>L(current=>editing===null?[...current,v]:current.map((l,i)=>i===editing?v:l))}/>}
      {receipt && (
        <Modal title="Đã lập phiếu" onClose={() => R(null)}>
          <p className="code">{receipt.id}</p>
          {receipt.tableid && <p>Bàn · {receipt.tableid}</p>}
          <Payment p={receipt.payment} />
          <p>Tiếp tục xử lý tại mục Đơn hàng.</p>
        </Modal>
      )}
    </div>
  );
}
