import React, { useState, useEffect, useRef, useContext, createContext } from 'react';
import { api, label, fmt } from '../api.js';
import { PageBar, usePage, useRemotePage } from './Pagination.jsx';
export const Store = createContext(null);
export const useStore = () => useContext(Store);
export function Icon({ name, size = 20 }) {
  const paths = {
    bag: 'M4 8h16l-1 13H5L4 8Zm4 1V7a4 4 0 0 1 8 0v2',
    user: 'M20 21v-2a6 6 0 0 0-6-6h-4a6 6 0 0 0-6 6v2 M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    arrow: 'M4 12h15m-6-6 6 6-6 6',
    plus: 'M12 5v14M5 12h14',
    x: 'm6 6 12 12M18 6 6 18',
    minus: 'M5 12h14',
    search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l3 2',
    menu: 'M3 6h18M3 12h18M3 18h18',
    cup: 'M3 8h13v5a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6z M16 9h2a3 3 0 0 1 0 6h-2M4 22h12M7 5V2m4 3V2',
    calendar: 'M3 6h18v15H3z M7 3v6m10-6v6M3 11h18',
    check: 'm4 12 5 5L20 6',
    leaf: 'M3 18C2 9 7 4 21 3c-1 14-7 18-15 16m-3 3L16 9',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Modal({ title, onClose, children, variant = '' }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = old;
      el.close();
    };
  }, []);
  return (
    <dialog
      className={'modal ' + variant}
      ref={ref}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onClick={e => {
        if (e.target === ref.current) {
          const rect = ref.current.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <div className="sectionline">
        <h2>{title}</h2>
        <button className="icon" aria-label="Đóng" onClick={onClose}>
          <Icon name="x" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Field({ title, ...p }) {
  return (
    <label className="field">
      <span>{title}</span>
      <input {...p} />
    </label>
  );
}
export function Select({ title, options, ...p }) {
  return (
    <label className="field">
      <span>{title}</span>
      <select {...p}>
        {options.map(x => {
          const [v, t] = Array.isArray(x) ? x : [x, label(x)];
          return (
            <option key={v} value={v}>
              {t}
            </option>
          );
        })}
      </select>
    </label>
  );
}
export function Pill({ value }) {
  return <span className={'pill ' + String(value).toLowerCase()}>{label(value)}</span>;
}
export function useRemote(path) {
  const [data, setData] = useState(null),
    [error, setError] = useState('');
  useEffect(() => {
    if (!path) { setData(null); setError(''); return; }
    let live = true,
      ticket = 0;
    const load = () => {
      const i = ++ticket;
      api(path)
        .then(v => {
          if (live && i === ticket) {
            setData(v);
            setError('');
          }
        })
        .catch(e => {
          if (live && i === ticket) setError(e.message);
        });
    };
    setData(null);
    load();
    window.addEventListener('ck-refresh', load);
    const t = setInterval(load, 30000);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener('ck-refresh', load);
    };
  }, [path]);
  return { data: path ? data : null, error: path ? error : '' };
}
export function useTask() {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    lock = useRef(false);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (e) {
      setError(e.message || 'Thử lại sau.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { run, busy, error };
}
export function Notice({ text }) {
  return text ? (
    <p role="alert" className="notice">
      {text}
    </p>
  ) : null;
}
export function Payment({ p }) {
  if (!p) return null;
  return (
    <div className="paybox">
      <div className="sectionline">
        <strong>{label(p.method)}</strong>
        <Pill value={p.state} />
      </div>
      <p>
        Số tiền <b>{fmt(p.amount)}</b>
      </p>
      {p.qrUrl && (
        <>
          <img className="qr" alt="Mã VietQR" src={p.qrUrl} />
          <small>
            BIN {p.bank} · {p.account} · {p.holder}
          </small>
          <p>
            Nội dung chuyển khoản <code>{p.id}</code>
          </p>
        </>
      )}
      {p.method === 'COUNTER' && p.state === 'PENDING' && (
        <p>Vui lòng nộp cọc tại quầy trước khi hết thời gian giữ bàn.</p>
      )}
    </div>
  );
}
export function Stat({ title, children }) {
  return (
    <div className="stat">
      <small>{title}</small>
      <strong>{children}</strong>
    </div>
  );
}
export function DataTable({ columns, rows, empty = 'Chưa có dữ liệu.', scrollLabel, paginate = true, resetKey = '', label = 'dòng' }) {
  const model = usePage(rows.length, 10, resetKey);
  const visible = paginate ? rows.slice(model.start, model.end) : rows;
  return rows.length ? (
    <>
    <div
      className={scrollLabel ? 'tablewrap bookingHistoryScroll' : 'tablewrap'}
      tabIndex={scrollLabel ? 0 : undefined}
      role={scrollLabel ? 'region' : undefined}
      aria-label={scrollLabel}
    >
      <table>
        <thead>
          <tr>
            {columns.map(c => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => (
            <tr key={(paginate ? model.start : 0) + i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    {paginate && <PageBar model={model} label={label} />}
    </>
  ) : (
    <p className="muted">{empty}</p>
  );
}
export function RemoteDataTable({ resource, options, columns, row, empty, label = 'dòng' }) {
  const model = useRemotePage(resource, options, 10);
  return <>
    <Notice text={model.error} />
    {model.loading ? <p role="status" className="muted">Đang tải danh sách…</p> : !model.error && <DataTable columns={columns} rows={model.rows.map(row)} empty={empty} paginate={false} />}
    <PageBar model={model} label={label} />
  </>;
}
