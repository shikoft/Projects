import React, { useState } from 'react';
import { fmt } from '../api.js';
import { Icon, Modal, Select, Field, useStore } from './Common.jsx';
import { usePage, PageBar } from './Pagination.jsx';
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
export function Customize({ p, close, add }) {
  const [size, S] = useState('S'),
    [sugar, G] = useState('100%'),
    [ice, I] = useState('Vừa'),
    [topping, T] = useState('Không'),
    [qty, Q] = useState(1),
    [note, N] = useState('');
  const price = p.price + { S: 0, M: 6000, L: 12000 }[size] + (topping === 'Không' ? 0 : 5000);
  return (
    <Modal title={p.name} onClose={close}>
      <img className="detailphoto" src={p.image} alt={p.name} />
      <p>{p.description}</p>
      <form
        className="form"
        onSubmit={e => {
          e.preventDefault();
          add({
            id: p.id,
            name: p.name,
            image: p.image,
            size,
            sugar,
            ice,
            topping,
            qty,
            price,
            note,
          });
          close();
        }}
      >
        {p.category !== 'Bánh ngọt' && (
          <div className="grid2">
            <Select
              title="Kích cỡ"
              value={size}
              onChange={e => S(e.target.value)}
              options={['S', 'M', 'L']}
            />
            <Select
              title="Topping"
              value={topping}
              onChange={e => T(e.target.value)}
              options={['Không', 'Trân châu', 'Kem sữa']}
            />
            <Select
              title="Đường"
              value={sugar}
              onChange={e => G(e.target.value)}
              options={['0%', '50%', '100%']}
            />
            <Select
              title="Đá"
              value={ice}
              onChange={e => I(e.target.value)}
              options={['Không', 'Ít', 'Vừa']}
            />
          </div>
        )}
        <div className="grid2">
          <Field
            title="Số lượng"
            type="number"
            min="1"
            max="30"
            required
            value={qty}
            onChange={e => Q(Number(e.target.value))}
          />
          <Field title="Ghi chú" maxLength={150} value={note} onChange={e => N(e.target.value)} />
        </div>
        <button className="primary">Thêm món · {fmt(qty * price)}</button>
      </form>
    </Modal>
  );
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
          p.name.toLocaleLowerCase('vi').includes(search.toLocaleLowerCase('vi').trim())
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
              placeholder="Tìm thức uống"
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
