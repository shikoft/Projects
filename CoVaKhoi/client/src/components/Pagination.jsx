import React, { useEffect, useState } from 'react';
import Pagination from '@mui/material/Pagination';
import { api } from '../api.js';
import { pageBounds } from '../pagination.js';

export function usePage(total, initialSize = 10, resetKey = '') {
  const [state, setState] = useState({ key: resetKey, page: 1, size: initialSize });
  const bounds = pageBounds(total, state.key === resetKey ? state.page : 1, state.size);
  useEffect(() => {
    if (state.key !== resetKey || state.page !== bounds.page) {
      setState(s => ({ ...s, key: resetKey, page: bounds.page }));
    }
  }, [resetKey, state.key, state.page, bounds.page]);
  return { ...bounds, total, size: state.size,
    setPage: page => setState(s => ({ ...s, key: resetKey, page })),
    setSize: size => setState({ key: resetKey, page: 1, size }),
  };
}
const sizeOptions = { menu: [12, 24, 48], table: [10, 20, 50], cards: [6, 12, 24] };
export function PageBar({ model, variant = 'table', label = 'danh sách' }) {
  const { page, pages, total, size, setPage, setSize } = model;
  const options = sizeOptions[variant] || sizeOptions.table;
  if (!total || (pages === 1 && total <= options[0])) return null;
  const start = (page - 1) * size + 1;
  return <div className="ck-pager" aria-label={'Phân trang ' + label}>
    <span className="ck-page-count" role="status">{start}–{Math.min(page * size, total)} / {total} {label}</span>
    <Pagination count={pages} page={page} onChange={(_, p) => setPage(p)}
      size="small" siblingCount={0} boundaryCount={1}
      getItemAriaLabel={(type, p, selected) => type === 'page' ? 'Trang ' + p + (selected ? ' hiện tại' : '') : ({ first: 'Trang đầu', last: 'Trang cuối', previous: 'Trang trước', next: 'Trang sau', 'start-ellipsis': 'Các trang trước', 'end-ellipsis': 'Các trang sau' })[type]}
      sx={{ '& .MuiPaginationItem-root': { fontFamily: 'inherit', color: '#162938', borderRadius: '8px', minWidth: 30, height: 30, margin: '0 1px', padding: 0 }, '& .MuiPaginationItem-root.Mui-selected': { backgroundColor: '#162938', color: '#fff' } }} />
    <label className="ck-page-size">Mỗi trang
      <select aria-label={'Số mục mỗi trang – ' + label} value={size} onChange={e => setSize(Number(e.target.value))}>
        {options.map(n => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  </div>;
}
export function useRemotePage(resource, options = {}, initialSize = 10, enabled = true) {
  const key = resource + '?' + new URLSearchParams(options);
  const [state, setState] = useState({ key, page: 1, size: initialSize });
  const requestedPage = state.key === key ? state.page : 1;
  const path = 'list?' + new URLSearchParams({ resource, ...options, page: requestedPage, pageSize: state.size });
  const [result, setResult] = useState(null);
  const [failure, setFailure] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    let live = true, ticket = 0;
    const load = () => {
      const i = ++ticket;
      api(path).then(data => {
        if (live && i === ticket) { setResult({ path, data }); setFailure(null); }
      }).catch(error => { if (live && i === ticket) setFailure({ path, message: error.message }); });
    };
    load();
    window.addEventListener('ck-refresh', load);
    const timer = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { live = false; clearInterval(timer); window.removeEventListener('ck-refresh', load); };
  }, [path, enabled]);
  const data = enabled && result?.path === path ? result.data : null;
  const error = enabled && failure?.path === path ? failure.message : '';
  useEffect(() => {
    if (data && data.page !== requestedPage) setState(prev => ({ ...prev, key, page: data.page }));
  }, [data, requestedPage, key]);
  return { rows: data?.rows || [], loading: enabled && !data && !error, error,
    total: data?.total || 0, pages: data?.pages || 1, page: data?.page || requestedPage, size: state.size,
    setPage: page => setState(s => ({ ...s, key, page })),
    setSize: size => setState({ key, page: 1, size }),
  };
}
export function PagedList({ items, render, size = 6, resetKey = '', label = 'mục', className, empty }) {
  const model = usePage(items.length, size, resetKey);
  return <>
    <div className={className}>{items.slice(model.start, model.end).map(render)}</div>
    {!items.length && empty && <p className="muted">{empty}</p>}
    <PageBar model={model} variant={size === 12 ? 'menu' : 'cards'} label={label} />
  </>;
}
