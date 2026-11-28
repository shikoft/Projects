import React, { useState } from 'react';
import { fmt } from '../api.js';
import { Icon, Modal, Select, Field, useStore } from './Common.jsx';
import { usePage, PageBar } from './Pagination.jsx';
import { matchesMenu } from '../menu.js';
import { Notice } from './Common.jsx';
export function Card({ p, choose }) {
  return (
    <article className="product">
      <button className="photo" onClick={() => choose(p)} aria-label={'Chọn ' + p.name}>
        <img src={p.image} loading="lazy" alt={p.name} />
      </button>
      <div className="productText">
        <small>{p.category}</small>
        <h3>{p.name}</h3>
        <div className="sectionline">
          <b>{fmt(p.price)}</b>
          <button className="add" aria-label={'Thêm ' + p.name} onClick={() => choose(p)}>
            <Icon name="plus" size={17} />
          </button>
        </div>
      </div>
    </article>
  );
}
export function Customize({ p, close, add, initial }) {
  const policy = p.customization;
  const [size,S]=useState(()=>policy?.sizes.some(x=>x.value===initial?.size)?initial.size:policy?.sizes[0]?.value||'S');
  const [sugar,G]=useState(()=>policy?.sugar.includes(initial?.sugar)?initial.sugar:policy?.defaultSugar||'100%');
  const [ice,I]=useState(()=>policy?.ice.includes(initial?.ice)?initial.ice:policy?.defaultIce||'Vừa');
  const [topping,T]=useState(()=>policy?.toppings.some(x=>x.name===initial?.topping)?initial.topping:'Không');
  const [qty,Q]=useState(initial?.qty||1), [note,N]=useState(initial?.note||'');
  if(!policy) return <Modal title={p.name} onClose={close}><Notice text="Chưa tải được tùy chọn món. Vui lòng tải lại trang." /></Modal>;
  const s=policy.sizes.find(x=>x.value===size), t=policy.toppings.find(x=>x.name===topping);
  const price=p.price+(s?.price||0)+(t?.price||0);
  const changed=initial && (size!==initial.size || sugar!==initial.sugar || ice!==initial.ice || topping!==initial.topping);
  return <Modal title={p.name} onClose={close}>
    <img className="detailphoto" src={p.image} alt={p.name}/>
    <p>{p.description}</p>
    <form className="form" onSubmit={e=>{
      e.preventDefault();
      if(!s||!t||!Number.isInteger(qty)||qty<1||qty>30) return;
      add({id:p.id,name:p.name,category:p.category,image:p.image,size,sugar,ice,topping,qty,price,note});close();
    }}>
      {changed && <p className="notice">Kiểm tra lại tùy chọn đã chọn trước khi lưu món.</p>}
      {policy.portion && <p className="muted">{policy.portion}</p>}
      <div className="grid2">
        {policy.sizes.length>1 && <Select title="Kích cỡ" value={size} onChange={e=>S(e.target.value)} options={policy.sizes.map(x=>[x.value,x.value+(x.price?' · +'+fmt(x.price):'')])}/>}
        {policy.toppings.length>1 && <Select title="Topping riêng của món" value={topping} onChange={e=>T(e.target.value)} options={policy.toppings.map(x=>[x.name,x.name+(x.price?' · +'+fmt(x.price):'')])}/>}
        {policy.sugar.length>1 && <Select title="Đường" value={sugar} onChange={e=>G(e.target.value)} options={policy.sugar}/>}
        {policy.ice.length>1 && <Select title="Đá" value={ice} onChange={e=>I(e.target.value)} options={policy.ice}/>}
      </div>
      {policy.toppings.length===1 && <small className="muted">Món này không có topping bổ sung.</small>}
      <div className="grid2">
        <Field title="Số lượng" type="number" min="1" max="30" step="1" required value={qty} onChange={e=>Q(Number(e.target.value))}/>
        <Field title="Ghi chú" maxLength={150} value={note} onChange={e=>N(e.target.value)}/>
      </div>
      <div className="invoice">
        <span>Giá gốc <b>{fmt(p.price)}</b></span>
        {s?.price>0 && <span>Phụ thu size <b>{fmt(s.price)}</b></span>}
        {t?.price>0 && <span>Phụ thu topping <b>{fmt(t.price)}</b></span>}
        <span>Đơn giá <strong>{fmt(price)}</strong></span>
      </div>
      <button className="primary" disabled={!s||!t||!Number.isInteger(qty)||qty<1||qty>30}>{initial?'Cập nhật món':'Thêm món'} · {fmt(qty*price)}</button>
    </form>
  </Modal>;
}
export function Menu({ featured = false }) {
  const { boot, add } = useStore(),
    [chosen, C] = useState(null),
    [category, K] = useState('Tất cả'),
    [search, S] = useState('');
  const list = featured
    ? ['M06', 'M13', 'M23', 'M35', 'M40', 'M46'].map(id => boot.products.find(p => p.id === id)).filter(Boolean)
    : boot.products.filter(
        p =>
          (category === 'Tất cả' || p.category === category) &&
          matchesMenu(p,search)
      );
  const page = usePage(list.length, 12, category + '\n' + search);
  return (
    <section className={'wrap section ' + (featured ? '' : 'standalone')}>
      <div className="sectionline">
        <div>
          <span className="eyebrow">{featured ? 'LỰA CHỌN CỦA QUÁN' : 'CỎ & KHÓI'}</span>
          <h2>{featured ? 'Món đặc trưng' : 'Thực đơn'}</h2>
        </div>
        {featured ? (
          <a className="textlink" href="/menu">
            Xem thực đơn <Icon name="arrow" size={17} />
          </a>
        ) : (
          <label className="search">
            <Icon name="search" />
            <input
              placeholder="Tìm món, mã hoặc danh mục"
              aria-label="Tìm thức uống"
              value={search}
              onChange={e => S(e.target.value)}
            />
          </label>
        )}
      </div>
      {!featured && (
        <div className="tabs">
          {['Tất cả', ...new Set(boot.products.map(p => p.category))].map(c => (
            <button className={c === category ? 'active' : ''} onClick={() => K(c)} key={c}>
              {c}
            </button>
          ))}
        </div>
      )}
      {featured ? <div className="showcase">
        {list.map(p => <button key={p.id} className="showcaseItem" onClick={() => C(p)}>
          <img src={p.image} loading="lazy" alt="" />
          <span className="showcaseInfo">
            <small>{p.category}</small>
            <strong>{p.name}</strong>
            <span>{fmt(p.price)} <Icon name="plus" size={17}/></span>
          </span>
        </button>)}
      </div> : <div className="cards">
        {list.slice(page.start, page.end).map(p => (
          <Card key={p.id} p={p} choose={C} />
        ))}
      </div>}
      {!featured && <PageBar model={page} variant="menu" label="món" />}
      {!list.length && <p>Chưa có món phù hợp.</p>}
      {chosen && <Customize p={chosen} close={() => C(null)} add={add} />}
    </section>
  );
}
