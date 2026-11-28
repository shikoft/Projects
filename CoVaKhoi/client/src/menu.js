export function normalizeSearch(s) {
  return String(s || '').toLocaleLowerCase('vi').normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').trim();
}
export function matchesMenu(p,q) {
  const text=normalizeSearch([p.id,p.name,p.category].join(' '));
  return normalizeSearch(q).split(/\s+/).every(term=>text.includes(term));
}
export function describeLine(l) {
  if (l.category==='Bánh ngọt' || (!l.category && /^M4[5-8]$/.test(l.id))) return 'Theo phần';
  return [
    l.size && 'Size '+l.size,
    l.sugar && l.sugar!=='Không áp dụng' && l.sugar+' đường',
    l.ice && l.ice!=='Không áp dụng' && 'Đá '+l.ice.toLocaleLowerCase('vi'),
    l.topping && l.topping!=='Không' && l.topping,
  ].filter(Boolean).join(' · ');
}
