import React,{useEffect,useState} from 'react';
import {api,formData} from '../api.js';
import {Field,Notice,Modal,useTask} from './Common.jsx';

const deadlineText=d=>new Date(d).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'long',timeStyle:'short'});
export function AccountDeletion({user}) {
  const task=useTask(), [open,setOpen]=useState(false),[stage,setStage]=useState(false),[wait,setWait]=useState(0);
  useEffect(()=>{
    if(!wait)return;
    const t=setTimeout(()=>setWait(w=>Math.max(0,w-1)),1000);
    return ()=>clearTimeout(t);
  },[wait]);
  const pending=user.deletionState==='PENDING', expired=pending&&Date.parse(user.deletionDue)<=Date.now();
  async function submit(e) {
    e.preventDefault();
    const b=formData(e);
    await task.run(async()=>{
      const r=await api('account-deletion',{...b,action:pending?'cancel':stage?'confirm':'request-code'});
      if(pending) { location.assign('/account?deletion=cancelled'); return; }
      if(stage) { location.assign('/account?deletion=scheduled'+(r.noticeSent===false?'&notice=failed':''));return; }
      setWait(r.retryAfter);setStage(true);
    });
  }
  if(pending) return <section className="panel account-danger">
    <h2>Tài khoản đang chờ xóa</h2>
    <p>Hạn hủy yêu cầu: <strong>{deadlineText(user.deletionDue)}</strong> (giờ Việt Nam).</p>
    <p>{expired?'Đã hết thời hạn 10 ngày. Nếu tài khoản còn giao dịch cần xử lý, vui lòng liên hệ quản trị.':'Bạn vẫn có thể đăng nhập để hủy yêu cầu. Các chức năng mua hàng, đặt bàn và ví tạm ngừng cho đến khi bạn hủy.'}</p>
    {!expired&&<form className="form" onSubmit={submit}>
      <Field title="Mật khẩu hiện tại" name="current" type="password" autoComplete="current-password" required/>
      <Notice text={task.error}/><button className="primary" disabled={task.busy}>Hủy yêu cầu xóa tài khoản</button>
    </form>}
  </section>;
  return <section id="delete-account" className="panel account-danger">
    <h2>Xóa tài khoản</h2>
    <p>Bạn có 10 ngày để đổi ý. Sau đó thông tin đăng nhập và hồ sơ sẽ bị xóa hoặc ẩn danh; hóa đơn và chứng từ giao dịch được lưu để đối soát. Hãy xử lý số dư ví, đơn hàng và lịch đặt còn mở trước.</p>
    <button className="danger-action" onClick={()=>{setOpen(true);setStage(false);}}>Yêu cầu xóa tài khoản</button>
    {open&&<Modal title="Xác nhận xóa tài khoản" onClose={()=>{if(!task.busy)setOpen(false);}}>
      <p>{stage?'Nhập mã OTP gửi đến email hiện tại. Sau khi xác nhận, hệ thống đăng xuất toàn bộ thiết bị và bắt đầu thời hạn 10 ngày.':'Xác nhận bằng mật khẩu và mã OTP Gmail. Nếu không nhận được mã, không có yêu cầu xóa nào được tạo.'}</p>
      <form key={String(stage)} className="form" onSubmit={submit}>
        <Field title="Mật khẩu hiện tại" name="current" type="password" autoComplete="current-password" required/>
        {stage&&<>
          <Field title="Mã OTP Gmail" name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required/>
          <Field title="Nhập XOA để xác nhận" name="confirm" pattern="XOA" required autoComplete="off"/>
          <button type="button" disabled={task.busy||wait>0} onClick={()=>setStage(false)}>{wait?'Gửi lại sau '+wait+' giây':'Gửi lại mã'}</button>
        </>}
        <Notice text={task.error}/>
        <button className={stage?'danger-action':'primary'} disabled={task.busy}>{stage?'Xác nhận chờ xóa 10 ngày':'Gửi mã OTP'}</button>
      </form>
    </Modal>}
  </section>;
}
export function AdminAccountDeletion({target,close,done}) {
  const task=useTask(), pending=target.deletionState==='PENDING';
  async function submit(e){
    e.preventDefault();const b=formData(e);
    await task.run(async()=>{
      const result=await api('account-deletion',{...b,id:target.id,action:pending?'admin-cancel':'admin-request'});
      done(result);close();
    });
  }
  return <Modal title={pending?'Hủy yêu cầu xóa':'Xóa tài khoản'} onClose={()=>{if(!task.busy)close();}}>
    <p><strong>{target.name}</strong> · {target.email}</p>
    <p>{pending?'Hủy yêu cầu sẽ khôi phục trạng thái trước khi yêu cầu xóa.':target.role==='STAFF'?'Nhân viên sẽ bị thu hồi quyền và phiên ngay; lịch phân ca tương lai được gỡ. Ca đang mở phải kết thúc trước. Lịch sử ca và giao dịch được bảo toàn.':'Khách sẽ chờ 10 ngày và có thể đăng nhập để hủy. Không xóa khi còn số dư ví, đơn, lịch đặt hoặc thanh toán cần đối soát.'}</p>
    <form className="form" onSubmit={submit}>
      <Field title="Mật khẩu quản trị hiện tại" name="current" type="password" autoComplete="current-password" required/>
      {!pending&&<Field title="Nhập XOA để xác nhận" name="confirm" pattern="XOA" autoComplete="off" required/>}
      <Notice text={task.error}/>
      <button className={pending?'primary':'danger-action'} disabled={task.busy}>{pending?'Hủy yêu cầu':target.role==='STAFF'?'Xóa tài khoản nhân viên':'Đặt lịch xóa sau 10 ngày'}</button>
    </form>
  </Modal>;
}
