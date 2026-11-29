import { id, now, line, requireThat, passwordHash, passwordMatches, hash, permit } from './common.js';
import { balance } from './payments.js';
import { requestDeletionCode, recordOtpFailure, prepareDeletionNotice } from './account-security.js';

export const deletionColumns = 'd.state AS deletion_state,d.deadline AS deletion_due,d.previous_active AS deletion_previous';
export const deletionJoin = ' LEFT JOIN account_deletions d ON d.uid=u.id ';
export const loginAllowed = u => !!u && (u.active===1 || (u.role==='CUSTOMER' && u.deletion_state==='PENDING' && u.deletion_previous===1));
const waiting = 'Tài khoản đang chờ xóa. Vào Tài khoản để hủy yêu cầu trước hạn.';
const tenDays=10*86400000;

async function blocker(tx,u) {
  if(u.role==='STAFF') {
    if(await tx.one("SELECT id FROM shifts WHERE uid=? AND endat='' LIMIT 1",u.id)) return 'Nhân viên còn ca làm chưa kết thúc.';
    return '';
  }
  if(await balance(tx,u.id,'WALLET')!==0) return 'Ví còn số dư hoặc cần đối soát. Hãy liên hệ quán để xử lý trước khi xóa.';
  if(await tx.one("SELECT id FROM orders WHERE uid=? AND state NOT IN ('COMPLETED','CANCELLED') LIMIT 1",u.id)) return 'Còn đơn hàng chưa kết thúc.';
  if(await tx.one("SELECT b.id FROM bookings b JOIN member_bookings m ON m.bookingid=b.id WHERE m.uid=? AND b.state IN ('HOLD','CONFIRMED','CHECKED_IN') LIMIT 1",u.id)) return 'Còn lịch đặt bàn chưa kết thúc.';
  if(await tx.one("SELECT id FROM payments WHERE state IN ('PENDING','REFUND_DUE') AND ((purpose='TOPUP' AND target=?) OR (purpose='ORDER' AND target IN (SELECT id FROM orders WHERE uid=?)) OR (purpose='BOOKING' AND target IN (SELECT bookingid FROM member_bookings WHERE uid=?))) LIMIT 1",u.id,u.id,u.id)) return 'Còn phiếu thanh toán hoặc khoản hoàn tiền chưa đối soát.';
  return '';
}
async function assertReady(tx,u) {
  const reason=await blocker(tx,u);
  requireThat(!reason,reason,409);
}
function reauth(user,b) {
  requireThat(user,'Vui lòng đăng nhập.',401);
  requireThat(typeof b.current==='string' && b.current.length<=128 && passwordMatches(b.current.trim(),user.passhash),'Mật khẩu hiện tại chưa đúng.',403);
}
async function audit(tx,actor,action,target) {
  await tx.add('audit',{id:id(),actor,action,target,created:now()});
}
async function revoke(tx,u) {
  for(const table of ['sessions','password_resets','member_contact_changes','account_delete_codes','email_otp_attempts'])
    await tx.run('DELETE FROM '+table+' WHERE uid=?',u.id);
  await tx.run('DELETE FROM login_failures WHERE email=?',u.email);
}
async function startDeletion(tx,u,actor) {
  requireThat(u.role==='CUSTOMER' && !u.deletion_state,'Tài khoản không thể gửi yêu cầu xóa.',409);
  await assertReady(tx,u);
  const requested=now(), deadline=new Date(Date.parse(requested)+tenDays).toISOString();
  await tx.add('account_deletions',{uid:u.id,state:'PENDING',requested,deadline,previous_active:u.active,requested_by:actor,retry_at:deadline,deleted_at:''});
  // Inactive keeps old builds/POS from spending or creating new orders for the account.
  await tx.run('UPDATE users SET active=0 WHERE id=?',u.id);
  await revoke(tx,u);
  await audit(tx,actor,'account-delete-request',u.id);
  return deadline;
}
async function archive(tx,u,actor) {
  await assertReady(tx,u);
  await revoke(tx,u);
  for(const table of ['profiles','member_original_phone','feedback'])
    await tx.run('DELETE FROM '+table+' WHERE uid=?',u.id);
  // Keep historical used vouchers and accounting records; unused benefits expire.
  await tx.run("UPDATE vouchers SET state='EXPIRED' WHERE uid=? AND state='AVAILABLE'",u.id);
  for(const route of ['orders','pos','book','topup','redeem'])
    await tx.run('DELETE FROM requests WHERE id LIKE ?',route+'-'+u.id+'-%');
  if(u.role==='STAFF') await tx.run('DELETE FROM roster WHERE uid=? AND startat>?',u.id,now());
  const stamp=now();
  await tx.run('UPDATE users SET active=0,email=?,name=?,phone=?,passhash=? WHERE id=?',
    'deleted-'+id().toLowerCase()+'@account.invalid',u.role==='STAFF'?'Nhân viên đã xóa':'Khách đã xóa','',passwordHash(id()+id()),u.id);
  if(u.deletion_state==='PENDING') await tx.run("UPDATE account_deletions SET state='DELETED',deleted_at=? WHERE uid=?",stamp,u.id);
  else await tx.add('account_deletions',{uid:u.id,state:'DELETED',requested:stamp,deadline:stamp,previous_active:u.active,requested_by:actor,retry_at:stamp,deleted_at:stamp});
  await audit(tx,actor,'account-deleted',u.id);
}
export async function sweepAccountDeletions(db) {
  const stamp=now();
  const due=await db.transact(tx=>tx.one("SELECT uid FROM account_deletions WHERE state='PENDING' AND deadline<=? AND retry_at<=? LIMIT 1",stamp,stamp),false);
  if(!due) return;
  await db.transact(async tx=>{
    const rows=await tx.all("SELECT u.*, "+deletionColumns+" FROM users u"+deletionJoin+"WHERE d.state='PENDING' AND d.deadline<=? AND d.retry_at<=? ORDER BY d.deadline LIMIT 20",stamp,stamp);
    for(const u of rows) {
      if(await blocker(tx,u)) {
        // Financial safety takes priority over purging; admin can resolve/cancel.
        await tx.run('UPDATE account_deletions SET retry_at=? WHERE uid=?',new Date(Date.now()+3600000).toISOString(),u.id);
        continue;
      }
      await archive(tx,u,'SYSTEM');
    }
  });
}
export function assertNotDeleting(u) {
  requireThat(u?.deletion_state!=='PENDING',waiting,409);
}
export async function accountDeletion(tx,user,b,afterCommit) {
  const action=b.action;
  if(action==='admin-request'||action==='admin-cancel') {
    permit(user,'admin');reauth(user,b);
    const target=await tx.one('SELECT u.*, '+deletionColumns+' FROM users u'+deletionJoin+'WHERE u.id=?',line(b.id,40));
    requireThat(target && ['CUSTOMER','STAFF'].includes(target.role) && target.id!==user.id && target.deletion_state!=='DELETED','Không thể xóa tài khoản này.',403);
    if(action==='admin-cancel') return cancel(tx,target,user.id,true);
    requireThat(b.confirm==='XOA','Nhập XOA để xác nhận.');
    requireThat(!target.deletion_state,'Tài khoản đã có yêu cầu xóa.',409);
    if(target.role==='STAFF') {
      await archive(tx,target,user.id);
      return {ok:true,state:'DELETED'};
    }
    const deadline=await startDeletion(tx,target,user.id);
    afterCommit.push(await prepareDeletionNotice(tx,target.email,deadline));
    return {ok:true,state:'PENDING',deadline};
  }
  requireThat(user?.role==='CUSTOMER','Cần tài khoản thành viên.',user?403:401);
  reauth(user,b);
  if(action==='cancel') return cancel(tx,user,user.id,false);
  assertNotDeleting(user);
  requireThat(user.active===1,'Tài khoản chưa hoạt động.',403);
  await assertReady(tx,user);
  if(action==='request-code') return {ok:true,retryAfter:await requestDeletionCode(tx,user)};
  requireThat(action==='confirm' && b.confirm==='XOA','Nhập XOA để xác nhận.');
  const row=await tx.one('SELECT * FROM account_delete_codes WHERE uid=? AND email=? AND expires>?',user.id,user.email,now());
  const code=String(b.code||'').trim();
  if(!row || !/^\d{6}$/.test(code) || row.digest!==hash(user.id+':delete:'+code))
    return recordOtpFailure(tx,'delete',user.id);
  const deadline=await startDeletion(tx,user,user.id);
  afterCommit.push(await prepareDeletionNotice(tx,user.email,deadline));
  return {ok:true,state:'PENDING',deadline,logout:true};
}
async function cancel(tx,u,actor,admin) {
  const request=await tx.one("SELECT * FROM account_deletions WHERE uid=? AND state='PENDING'",u.id);
  requireThat(request,'Không có yêu cầu chờ xóa.',409);
  requireThat(admin||request.deadline>now(),'Đã hết 10 ngày. Liên hệ quản trị để đối soát nếu còn giao dịch.',409);
  await tx.run('UPDATE users SET active=? WHERE id=?',request.previous_active,u.id);
  await tx.run('DELETE FROM account_deletions WHERE uid=?',u.id);
  await tx.run('DELETE FROM account_delete_codes WHERE uid=?',u.id);
  await audit(tx,actor,'account-delete-cancel',u.id);
  return {ok:true,state:'ACTIVE'};
}
