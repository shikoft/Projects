import React,{useState} from 'react';
import {api,fmt} from '../api.js';
import {Modal,Field,Select,Notice,useTask} from './Common.jsx';

export default function ProductOptionsEditor({p,ingredients,close,done}) {
  const task=useTask();
  const [rows,setRows]=useState(()=>p.customization.toppings.filter(t=>t.name!=='Không').map(t=>{
    const [ingredient,quantity]=Object.entries(t.recipe)[0] || ['',1];
    return {name:t.name,price:t.price,ingredient,quantity};
  }));
  const edit=(index,key,value)=>setRows(current=>current.map((row,i)=>i===index?{...row,[key]:value}:row));
  const remove=index=>setRows(current=>current.filter((_,i)=>i!==index));
  async function save(reset=false) {
    await task.run(async()=>{
      await api('manage',{action:'product-toppings',id:p.id,...(reset?{reset:true}:{toppings:rows})});
      done();close();
    });
  }
  return <Modal title={'Topping · '+p.name} onClose={close}>
    <p className="muted">Chỉ những topping bên dưới mới được bán kèm món này. Mỗi ly chọn tối đa một topping. Giá và định lượng lấy từ cấu hình này, không lấy từ giỏ hàng.</p>
    <form className="form" onSubmit={e=>{e.preventDefault();save();}}>
      {!rows.length && <p>Không có topping bổ sung cho món này.</p>}
      {rows.map((r,i)=><fieldset className="menu-extra-editor" key={i}>
        <legend>Topping {i+1}</legend>
        <Field title="Tên topping" required maxLength={60} value={r.name} onChange={e=>edit(i,'name',e.target.value)} />
        <Field title="Giá thêm (đ)" type="number" min="0" max="1000000" step="1" required value={r.price} onChange={e=>edit(i,'price',Number(e.target.value))} />
        <Select title="Nguyên liệu trừ kho" required value={r.ingredient} onChange={e=>edit(i,'ingredient',e.target.value)}
          options={[[ '', 'Chọn nguyên liệu' ],...ingredients.map(x=>[x.id,x.name+' · '+x.unit+' · '+x.id])]} />
        <Field title={'Định lượng mỗi topping ('+(ingredients.find(x=>x.id===r.ingredient)?.unit||'đv')+')'} type="number" min="1" max="10000" step="1" required value={r.quantity} onChange={e=>edit(i,'quantity',Number(e.target.value))} />
        <small>Phụ thu: {fmt(r.price)}</small>
        <button type="button" disabled={task.busy} onClick={()=>remove(i)}>Bỏ topping</button>
      </fieldset>)}
      <button type="button" disabled={task.busy || rows.length>=12 || !ingredients.length} onClick={()=>setRows(r=>[...r,{name:'',price:5000,ingredient:'',quantity:1}])}>Thêm topping</button>
      <Notice text={task.error} />
      <div className="actionrow">
        <button type="button" disabled={task.busy} onClick={()=>save(true)}>Khôi phục mặc định</button>
        <button type="submit" className="primary" disabled={task.busy}>Lưu topping cho món</button>
      </div>
    </form>
  </Modal>;
}
