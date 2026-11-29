import { mailTemplateDefaults } from '../../../server/src/mail-template-defaults.js';
import React, { useState } from 'react';
import { api, fmt, dt, label, localTime, iso, formData } from '../api.js';
import { exportReport } from '../export.js';
import {
  Icon,
  Modal,
  Field,
  Select,
  DataTable,
  RemoteDataTable,
  Notice,
  Stat,
  useRemote,
  useStore,
  useTask,
} from '../components/Common.jsx';
import { Staff } from './Staff.jsx';
import ProductOptionsEditor from '../components/ProductOptionsEditor.jsx';
import { AdminAccountDeletion } from '../components/AccountDeletion.jsx';
const sections = [
  'Tổng quan',
  'Vận hành',
  'Thực đơn',
  'Kho',
  'Sổ chi',
  'Nhân sự',
  'Thành viên',
  'Ưu đãi',
  'Cấu hình',
  'Nhật ký',
];
const channels = [
  ['Mặt bằng', 'Mặt bằng'],
  ['Điện nước', 'Điện nước'],
  ['Nhân sự', 'Nhân sự'],
  ['Khác', 'Khác'],
];
const num = (name, title, value = 0, min = 0) => ({ name, title, type: 'number', value, min });
const inp = (name, title, value = '', required = true) => ({ name, title, value, required });
const sel = (name, title, options, value) => ({
  name,
  title,
  options,
  value: value ?? (Array.isArray(options[0]) ? options[0][0] : options[0]),
});
const check = (name, title, value = true) => ({ name, title, type: 'checkbox', value });
const time = (name, title, date = new Date()) => ({
  name,
  title,
  type: 'datetime-local',
  value: localTime(date),
});
function Editor({ spec, close, done }) {
  const task = useTask();
  async function submit(e) {
    e.preventDefault();
    const fields = formData(e);
    await task.run(async () => {
      const b = { action: spec.action, ...spec.extra };
      for (const f of spec.fields) {
        b[f.name] =
          f.type === 'number'
            ? Number(fields[f.name])
            : f.type === 'checkbox'
            ? fields[f.name] === 'on'
            : f.type === 'datetime-local'
            ? iso(fields[f.name])
            : fields[f.name];
      }
      await api('manage', b);
      done();
      close();
    });
  }
  return (
    <Modal title={spec.title} onClose={close}>
      <form className="form" onSubmit={submit}>
        {spec.fields.map(f =>
          f.options ? (
            <Select
              key={f.name}
              name={f.name}
              title={f.title}
              options={f.options}
              defaultValue={f.value}
            />
          ) : f.type === 'textarea' ? (
            <label className="field mail-template-field" key={f.name}>
              <span>{f.title}</span>
              <textarea name={f.name} rows={10} defaultValue={f.value} required maxLength={6000} />
              {f.hint && <small>{f.hint}</small>}
            </label>
          ) : f.type === 'checkbox' ? (
            <label className="check" key={f.name}>
              <input name={f.name} type="checkbox" defaultChecked={!!f.value} />
              {f.title}
            </label>
          ) : (
            <Field
              key={f.name}
              name={f.name}
              title={f.title}
              type={f.type || 'text'}
              defaultValue={f.value}
              required={f.required !== false}
              max={f.max}
              min={f.min}
            />
          )
        )}
        <Notice text={task.error} />
        <button className="primary" disabled={task.busy}>
          Lưu thay đổi
        </button>
      </form>
    </Modal>
  );
}
function Dashboard({ admin }) {
  const [span, S] = useState('day'),
    [offset, O] = useState(0);
  const date = new Date(Date.now() + 7 * 3600000),
    base = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - 7 * 3600000;
  const day = 86400000,
    days = span === 'day' ? 1 : 7;
  let a = base + (offset * days - (days - 1)) * day,
    b = base + (offset * days + 1) * day;
  if (span === 'month') {
    a = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1) - 7 * 3600000;
    b = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset + 1, 1) - 7 * 3600000;
  }
  const query = new URLSearchParams({
    start: new Date(a).toISOString(),
    end: new Date(b).toISOString(),
  });
  const { data, error } = useRemote('report?' + query),
    work = useRemote('work?compact=1');
  const titles = {
    gross: 'Tiền món trước giảm',
    discount: 'Chiết khấu',
    fees: 'Phí giao',
    net: 'Doanh thu thuần gồm phí giao',
    cost: 'Giá vốn và hao hụt',
    expenses: 'Chi phí vận hành',
    profit: 'Lợi nhuận ước tính',
    receipts: 'Tiền thực thu (gồm nạp ví, cọc)',
    refunded: 'Tiền hoàn',
    volume: 'Đơn hoàn thành',
    average: 'Giá trị đơn trung bình',
  };
  const rows = data ? Object.entries(titles).map(([k, v]) => [v, data[k]]) : [];
  return (
    <>
      <div className="sectionline">
        <div className="tabs">
          {[
            ['day', 'Ngày'],
            ['week', '7 ngày'],
            ['month', 'Tháng'],
          ].map(([k, v]) => (
            <button
              className={k === span ? 'active' : ''}
              key={k}
              onClick={() => {
                S(k);
                O(0);
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <div className="actionrow">
          <button onClick={() => O(offset - 1)}>Kỳ trước</button>
          <button disabled={!offset} onClick={() => O(offset + 1)}>
            Kỳ sau
          </button>
          {data && (
            <button
              onClick={() =>
                exportReport([
                  ['Cỏ & Khói', dt(new Date(a).toISOString())],
                  ...rows,
                  ['Món bán chạy', 'Số lượng'],
                  ...data.top,
                ])
              }
            >
              Xuất Excel
            </button>
          )}
        </div>
      </div>
      <small>
        {dt(new Date(a).toISOString())} – {dt(new Date(b - 1).toISOString())} · Giờ Việt Nam
      </small>
      <Notice text={error} />
      {data && (
        <>
          <div className="stats">
            <Stat title="Doanh thu thuần">{fmt(data.net)}</Stat>
            <Stat title="Lợi nhuận ước tính">{fmt(data.profit)}</Stat>
            <Stat title="Đơn hoàn thành">{data.volume}</Stat>
            <Stat title="Bàn đang sử dụng">
              {work.data?.tables.filter(t => t.state === 'OCCUPIED').length || 0} /{' '}
              {work.data?.tables.length || 0}
            </Stat>
          </div>
          <div className="split">
            <div className="panel">
              <h2>Doanh thu theo giờ</h2>
              <div className="chart">
                {data.byHour.map((v, h) => (
                  <div
                    key={h}
                    title={h + 'h · ' + fmt(v)}
                    style={{
                      height:
                        Math.max(2, (Math.max(0, v) / Math.max(1, ...data.byHour)) * 100) + '%',
                    }}
                  />
                ))}
              </div>
              <div className="sectionline">
                <small>00h</small>
                <small>12h</small>
                <small>23h</small>
              </div>
              <h3>Món bán chạy</h3>
              <DataTable columns={['Món', 'Số lượng']} rows={data.top} paginate={false} />
            </div>
            <div className="panel">
              <h2>Thu chi trong kỳ</h2>
              <DataTable
                columns={['Chỉ số', 'Giá trị']} paginate={false}
                rows={rows.map(([t, v]) => [t, t === 'Đơn hoàn thành' ? v : fmt(v)])}
              />
            </div>
          </div>
          <div className="panel">
            <h2>Nguyên liệu sắp hết</h2>
            <DataTable
              columns={['Nguyên liệu', 'Tồn', 'Tối thiểu']}
              empty="Tất cả nguyên liệu đang trên mức cảnh báo."
              rows={admin.ingredients
                .filter(i => i.quantity <= i.minqty)
                .map(i => [i.name, i.quantity + ' ' + i.unit, i.minqty])}
            />
          </div>
        </>
      )}
    </>
  );
}
function searchText(value) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').trim();
}

function matchesPerson(user, query) {
  const text = searchText([user.id, user.name, user.email, user.phone].join(' '));
  return searchText(query).split(/\s+/).every(term => text.includes(term));
}

export default function Admin() {
  const { data, error } = useRemote('manage?compact=1'),
    { toast } = useStore(),
    [tab, T] = useState('Tổng quan'),
    [workerQuery, setWorkerQuery] = useState(''),
    [memberQuery, setMemberQuery] = useState(''),
    [productQuery, setProductQuery] = useState(''),
    [optionsFor,setOptionsFor]=useState(null),
    [deletionTarget,setDeletionTarget]=useState(null),
    [spec, E] = useState(null),
    task = useTask();
  if (!data) return <p className="wrap section">{error || 'Đang tải quản trị…'}</p>;
  const edit = (title, action, fields, extra = {}) => E({ title, action, fields, extra });
  const done = () => {
    toast('Đã lưu thay đổi.');
    window.dispatchEvent(new Event('ck-refresh'));
  };
  const cfg = data.config,
    workers = data.users.filter(u => u.role !== 'CUSTOMER');
  const terms = searchText(productQuery).split(/\s+/);
  const matchingProducts = data.products.filter(p => {
    const text = searchText([p.id, p.name, p.category].join(' '));
    return terms.every(term => text.includes(term));
  });
  const who = id => data.users.find(u => u.id === id)?.name || id;
  const ing = id => data.ingredients.find(i => i.id === id)?.name || id;
  const product = p =>
    edit(
      p ? 'Sửa món' : 'Thêm món',
      'product',
      [
        inp('name', 'Tên món', p?.name),
        inp('category', 'Danh mục', p?.category || 'Cà phê'),
        num('price', 'Giá size S (đ)', p?.price || 30000, 1000),
        inp('description', 'Mô tả', p?.description, false),
        sel(
          'image',
          'Ảnh minh họa',
          [
            'latte',
            'espresso',
            'tea',
            'berry',
            'matcha',
            'milk',
            'cacao',
            'juice',
            'smoothie',
            'cake',
          ].map(k => ['/images/' + k + '.webp', k]),
          p?.image
        ),
        inp('recipe', 'Công thức JSON theo mã nguyên liệu', p?.recipe || '{"bean":18}'),
        check('active', 'Đang bán', p ? p.active : true),
      ],
      { id: p?.id }
    );
  const reward = r =>
    edit(
      r ? 'Sửa mốc điểm' : 'Tạo mốc điểm',
      'reward',
      [
        inp('title', 'Phần thưởng', r?.title),
        num('points', 'Điểm đổi', r?.points || 100, 1),
        sel('kind', 'Hình thức', ['FIXED', 'PERCENT', 'TOPPING', 'LATTE'], r?.kind),
        num('value', 'Giá trị (đ hoặc %)', r?.value || 5000, 1),
        check('active', 'Đang áp dụng', r ? r.active : true),
      ],
      { id: r?.id }
    );
  function action(b) {
    task.run(async () => {
      await api('manage', b);
      done();
    });
  }
  return (
    <main className="wrap section standalone">
      <span className="eyebrow">QUẢN TRỊ CỬA HÀNG</span>
      <h1>{cfg.brand}</h1>
      <div className="adminlayout">
        <nav aria-label="Quản trị" className="sidenav">
          {sections.map(s => (
            <button key={s} className={s === tab ? 'active' : ''} onClick={() => T(s)}>
              {s}
            </button>
          ))}
        </nav>
        <div className="adminbody">
          <Notice text={task.error || error} />
          {tab === 'Tổng quan' && <Dashboard admin={data} />}
          {tab === 'Vận hành' && <Staff embedded />}
          {tab === 'Thực đơn' && (
            <div className="panel">
              <div className="sectionline">
                <h2>Thực đơn</h2>
                <button className="primary" onClick={() => product()}>
                  Thêm món
                </button>
              </div>
              <div className="catalogTools">
                <label className="search">
                  <Icon name="search" size={18} />
                  <input type="search" aria-label="Tìm món" placeholder="Tìm tên, mã món hoặc danh mục"
                    value={productQuery} onChange={e => setProductQuery(e.target.value)} />
                </label>
                <small role="status">{matchingProducts.length} / {data.products.length} món</small>
              </div>
              <div className="catalogList">
              <DataTable
                empty="Không tìm thấy món phù hợp." resetKey={productQuery} label="món"
                columns={['Món', 'Danh mục', 'Giá', 'Topping', 'Trạng thái', '']}
                rows={matchingProducts.map(p => [
                  <>{p.name}<small>{p.id}</small></>,
                  p.category,
                  fmt(p.price),
                  p.category==='Bánh ngọt'?'Theo phần':(p.customization.toppings.length-1)+' lựa chọn',
                  p.active ? 'Đang bán' : 'Tạm ngừng',
                  <div className="actionrow"><button onClick={() => product(p)}>Sửa</button>
                    {p.category!=='Bánh ngọt'&&<button onClick={()=>setOptionsFor(p)}>Topping</button>}</div>,
                ])}
              />
              </div>
            </div>
          )}
          {tab === 'Kho' && (
            <div className="panel">
              <div className="sectionline">
                <h2>Kho nguyên liệu</h2>
                <button
                  onClick={() =>
                    edit('Thêm nguyên liệu', 'ingredient', [
                      inp('name', 'Tên'),
                      inp('unit', 'Đơn vị', 'g'),
                      num('minqty', 'Ngưỡng cảnh báo', 100),
                    ])
                  }
                >
                  Thêm nguyên liệu
                </button>
              </div>
              <DataTable
                columns={['Mã / nguyên liệu', 'Tồn', 'Giá vốn/đv', 'Phiếu kho']}
                rows={data.ingredients.map(i => [
                  <>
                    {i.name}
                    <small>{i.id}</small>
                  </>,
                  i.quantity + ' ' + i.unit,
                  fmt(i.unitcost),
                  <button
                    onClick={() =>
                      edit(
                        'Nhập / xuất ' + i.name,
                        'stock',
                        [
                          num('delta', 'Thay đổi số lượng (âm khi xuất)', 1, -1000000),
                          num('cost', 'Đơn giá nhập (đ)', i.unitcost),
                          inp('reason', 'Lý do', 'Nhập hàng'),
                          inp('supplier', 'Nhà cung cấp', '', false),
                        ],
                        { ingredient: i.id }
                      )
                    }
                  >
                    Nhập / xuất
                  </button>,
                ])}
              />
              <h3>Lịch sử kho</h3>
              <RemoteDataTable resource="admin-stocklog"
                columns={['Ngày', 'Nguyên liệu', 'Số lượng', 'Đơn giá', 'Lý do / nhà cung cấp']}
                row={s => [
                  dt(s.created),
                  ing(s.ingredient),
                  s.delta,
                  fmt(s.cost),
                  s.reason + ' ' + s.supplier,
                ]}
              />
            </div>
          )}
          {tab === 'Sổ chi' && (
            <div className="panel">
              <div className="sectionline">
                <h2>Chi phí vận hành</h2>
                <button
                  className="primary"
                  onClick={() =>
                    edit('Ghi khoản chi', 'expense', [
                      inp('title', 'Nội dung'),
                      sel('category', 'Nhóm chi', channels),
                      num('amount', 'Số tiền (đ)', 10000, 1),
                    ])
                  }
                >
                  Ghi chi
                </button>
              </div>
              <RemoteDataTable resource="admin-expenses"
                columns={['Ngày', 'Khoản chi', 'Nhóm', 'Số tiền']}
                row={x => [dt(x.created), x.title, x.category, fmt(x.amount)]}
              />
            </div>
          )}
          {tab === 'Nhân sự' && (
            <div className="panel">
              <div className="sectionline">
                <h2>Nhân viên</h2>
                <button
                  onClick={() =>
                    edit('Tạo nhân viên', 'staff', [
                      inp('name', 'Họ tên'),
                      { ...inp('email', 'Email'), type: 'email' },
                      { ...inp('password', 'Mật khẩu (10 ký tự trở lên)'), type: 'password' },
                    ])
                  }
                >
                  Thêm nhân viên
                </button>
              </div>
              <label className="search peopleSearch">
                <Icon name="search" size={18} />
                <input type="search" aria-label="Tìm nhân viên" placeholder="Tìm nhân viên theo tên, email, SĐT hoặc mã"
                  value={workerQuery} onChange={e => setWorkerQuery(e.target.value)} />
              </label>
              <DataTable
                columns={['Tên', 'Email', 'Vai trò', 'Trạng thái']} resetKey={workerQuery} label="nhân viên"
                rows={workers.filter(u => matchesPerson(u, workerQuery)).map(u => [
                  u.name,
                  u.deletionState==='DELETED'?'—':u.email,
                  label(u.role),
                  u.role==='ADMIN'?'Đang hoạt động':u.deletionState==='DELETED'?'Đã xóa':(
                    <div className="actionrow">
                      <button onClick={()=>action({action:'user-active',id:u.id,active:!u.active})}>{u.active?'Khóa tài khoản':'Kích hoạt'}</button>
                      <button className="danger-action" onClick={()=>setDeletionTarget(u)}>Xóa tài khoản</button>
                    </div>
                  ),
                ])}
              />
              <div className="sectionline">
                <h3>Lịch phân ca</h3>
                <button
                  onClick={() =>
                    edit('Lên lịch', 'schedule', [
                      sel(
                        'uid',
                        'Nhân viên',
                        workers.filter(u => u.active).map(u => [u.id, u.name])
                      ),
                      time('start', 'Bắt đầu'),
                      time('end', 'Kết thúc', new Date(Date.now() + 8 * 3600000)),
                      inp('note', 'Ghi chú', '', false),
                    ])
                  }
                >
                  Phân ca
                </button>
              </div>
              <RemoteDataTable resource="admin-roster"
                columns={['Nhân viên', 'Bắt đầu', 'Kết thúc', 'Ghi chú']}
                row={r => [who(r.uid), dt(r.startat), dt(r.endat), r.note]}
              />
              <h3>Đối soát ca</h3>
              <RemoteDataTable resource="admin-shifts"
                columns={['Nhân viên', 'Vào ca', 'Ra ca', 'Quỹ đầu', 'Dự kiến', 'Đếm thực tế']}
                row={s => [
                  who(s.uid),
                  dt(s.startat),
                  dt(s.endat),
                  fmt(s.opening),
                  fmt(s.expected),
                  fmt(s.counted),
                ]}
              />
            </div>
          )}
          {tab === 'Thành viên' && (
            <div className="panel">
              <h2>Khách hàng</h2>
              <label className="search peopleSearch">
                <Icon name="search" size={18} />
                <input type="search" aria-label="Tìm thành viên" placeholder="Tìm thành viên theo tên, email, SĐT hoặc mã"
                  value={memberQuery} onChange={e => setMemberQuery(e.target.value)} />
              </label>
              <DataTable
                columns={['Họ tên', 'Email', 'Điện thoại','Trạng thái / xử lý']} resetKey={memberQuery} label="thành viên"
                rows={data.users
                  .filter(u => u.role === 'CUSTOMER' && matchesPerson(u, memberQuery))
                  .map(u => [u.name,u.deletionState==='DELETED'?'—':u.email,u.phone||'—',
                    u.deletionState==='DELETED'?'Đã xóa':<div className="actionrow">
                      {u.deletionState==='PENDING'?<span>Chờ xóa · {dt(u.deletionDue)}</span>:<span>{u.active?'Hoạt động':'Đã khóa'}</span>}
                      <button className={u.deletionState==='PENDING'?'':'danger-action'} onClick={()=>setDeletionTarget(u)}>{u.deletionState==='PENDING'?'Hủy yêu cầu':'Xóa tài khoản'}</button>
                    </div>])}
              />
              <h3>Phản hồi khách hàng</h3>
              <RemoteDataTable resource="admin-feedback"
                columns={['Khách', 'Ngày', 'Nội dung']}
                row={f => [who(f.uid), dt(f.created), f.message]}
              />
            </div>
          )}
          {tab === 'Ưu đãi' && (
            <div className="panel">
              <div className="sectionline">
                <h2>Đổi điểm</h2>
                <button onClick={() => reward()}>Thêm phần thưởng</button>
              </div>
              <DataTable
                columns={['Phần thưởng', 'Điểm', 'Áp dụng', '']}
                rows={data.rewards.map(r => [
                  r.title,
                  r.points,
                  r.active ? 'Có' : 'Tắt',
                  <button onClick={() => reward(r)}>Sửa</button>,
                ])}
              />
              <div className="sectionline">
                <h3>Khuyến mại theo giờ</h3>
                <button
                  onClick={() =>
                    edit('Tạo khuyến mại', 'promo', [
                      inp('title', 'Tên chương trình'),
                      sel('kind', 'Hình thức', ['PERCENT', 'BUY2GET1']),
                      num('value', 'Mức giảm % (với giảm theo %)', 10, 1),
                      time('start', 'Bắt đầu'),
                      time('end', 'Kết thúc', new Date(Date.now() + 86400000)),
                    ])
                  }
                >
                  Tạo chương trình
                </button>
              </div>
              <DataTable
                columns={['Chương trình', 'Từ', 'Đến', '']}
                rows={data.promos.map(p => [
                  p.title,
                  dt(p.startat),
                  dt(p.endat),
                  p.active ? (
                    <button onClick={() => action({ action: 'promo-stop', id: p.id })}>Dừng</button>
                  ) : (
                    'Đã dừng'
                  ),
                ])}
              />
            </div>
          )}
          {tab === 'Cấu hình' && (
            <div className="panel">
              <h2>Cấu hình cửa hàng</h2>
              <div className="rowitem">
                <div><b>Gmail gửi mã xác nhận</b><small>{data.gmail?.sender || 'Chưa cấu hình'}</small></div>
                <button onClick={() => edit('Gmail gửi mã xác nhận', 'gmail', [
                  { ...inp('sender', 'Email gửi', data.gmail?.sender), type: 'email' },
                  inp('displayname', 'Tên người gửi', data.gmail?.displayname || cfg.brand),
                  { ...inp('appPassword', 'Mật khẩu ứng dụng Gmail (16 ký tự)', '', false), type: 'password' },
                ])}>Cấu hình Gmail</button>
              </div>
              <div className="rowitem">
                <div><b>Thời gian chờ gửi lại OTP</b><small>{cfg.otpResendSeconds ?? 10} giây</small></div>
                <button onClick={() => edit('Thời gian chờ gửi lại OTP', 'config', [
                  { ...num('otpResendSeconds', 'Thời gian chờ (1–3600 giây)', cfg.otpResendSeconds ?? 10, 1), max: 3600 },
                ])}>Điều chỉnh</button>
              </div>
              {Object.entries({reset: 'Quên mật khẩu', contact: 'Xác nhận đổi email hoặc số điện thoại', notice: 'Thông báo đổi mật khẩu'}).map(([kind,title]) => (
                <div className="rowitem" key={kind}><b>{title}</b>
                  <button onClick={() => edit(title, 'mail-' + kind, [
                    inp('subject', 'Tiêu đề thư', data.gmail?.templates?.[kind]?.subject || mailTemplateDefaults[kind].subject),
                    {
                      ...inp('body', 'Nội dung thư', data.gmail?.templates?.[kind]?.body || mailTemplateDefaults[kind].body),
                      type: 'textarea',
                      hint: kind === 'notice' ? 'Nội dung được gửi dưới dạng văn bản.' : 'Giữ {{otp}} để chèn mã xác nhận.' + (kind === 'contact' ? ' {{label}} hiển thị email hiện tại hoặc email mới.' : ''),
                    }
                  ])}>Sửa mẫu thư</button>
                </div>
              ))}
              <div className="rowitem">
                <div>
                  <b>{cfg.brand}</b>
                  <small>
                    {cfg.hours} · {cfg.address || 'Chưa nhập địa chỉ'}
                  </small>
                </div>
                <button
                  onClick={() =>
                    edit('Thông tin quán', 'config', [
                      inp('brand', 'Thương hiệu', cfg.brand),
                      inp('address', 'Địa chỉ', cfg.address, false),
                      inp('hours', 'Giờ mở cửa', cfg.hours),
                    ])
                  }
                >
                  Sửa
                </button>
              </div>
              <div className="rowitem">
                <div>
                  <b>VietQR</b>
                  <small>{cfg.qr ? 'Đang bật · ' + cfg.account : 'Đang tắt'}</small>
                </div>
                <button
                  onClick={() =>
                    edit('Tài khoản nhận VietQR', 'config', [
                      inp('bank', 'Mã ngân hàng (VD: VCB) hoặc BIN 6 số', cfg.bank, false),
                      inp('account', 'Số tài khoản', cfg.account, false),
                      inp('holder', 'Chủ tài khoản (không bắt buộc)', cfg.holder, false),
                    ])
                  }
                >
                  Cấu hình ngân hàng
                </button>
              </div>
              <div className="rowitem">
                <div>
                  <b>Đặt bàn & bán hàng</b>
                  <small>
                    Cọc {fmt(cfg.deposit)} · Phí giao {fmt(cfg.fee)}
                  </small>
                </div>
                <button
                  onClick={() =>
                    edit('Quy tắc vận hành', 'config', [
                      num('deposit', 'Tiền cọc (đ)', cfg.deposit, 1000),
                      num('duration', 'Thời lượng đặt (phút)', cfg.duration, 15),
                      num('hold', 'Giữ chỗ chờ cọc (phút)', cfg.hold, 1),
                      num('grace', 'Ân hạn đến muộn (phút)', cfg.grace),
                      num('fee', 'Phí giao (đ)', cfg.fee),
                      num('earn', 'Chi tiêu cho 1 điểm (đ)', cfg.earn, 100),
                      inp(
                        'zones',
                        'Phí theo khu vực (JSON, ví dụ {"Nội thành":15000})',
                        JSON.stringify(cfg.zones)
                      ),
                      num('silver', 'Chi tiêu lên hạng Bạc', cfg.silver),
                      num('gold', 'Chi tiêu lên hạng Vàng', cfg.gold),
                      num('birthdayGift', 'Voucher sinh nhật (đ)', cfg.birthdayGift),
                    ])
                  }
                >
                  Chỉnh sửa
                </button>
              </div>
            </div>
          )}
          {tab === 'Nhật ký' && (
            <div className="panel">
              <h2>Nhật ký thao tác</h2>
              <RemoteDataTable resource="admin-audit"
                columns={['Thời gian', 'Người dùng', 'Thao tác', 'Đối tượng']}
                row={a => [dt(a.created), who(a.actor), a.action, a.target]}
              />
            </div>
          )}
        </div>
      </div>
      {deletionTarget&&<AdminAccountDeletion target={deletionTarget} close={()=>setDeletionTarget(null)} done={r=>{toast(r.noticeSent===false?'Đã lưu yêu cầu, nhưng email thông báo chưa gửi được.':'Đã lưu thay đổi tài khoản.');window.dispatchEvent(new Event('ck-refresh'));}}/>}
      {spec && <Editor spec={spec} close={() => E(null)} done={done} />}
      {optionsFor && <ProductOptionsEditor p={optionsFor} ingredients={data.ingredients} close={()=>setOptionsFor(null)} done={done}/>}
    </main>
  );
}
