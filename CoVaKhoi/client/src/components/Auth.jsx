import React, { useEffect, useState } from 'react';
import { Modal, useTask, Notice } from './Common.jsx';
import { api, formData } from '../api.js';

const titles = { login: 'Đăng nhập', register: 'Tạo tài khoản', forgot: 'Quên mật khẩu', reset: 'Đặt lại mật khẩu' };

function LoginField({ title, type, ...props }) {
  const [visible, setVisible] = useState(false);
  const password = type === 'password';
  return (
    <div className="float loginField">
      <label> 
      <input {...props} type={visible ? 'text' : type} placeholder=" " required />
      <span>{title}</span>
      </label>
      {!password && <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        {type === 'email' ? <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="m3 6 9 7 9-7" /></>
          : type === 'password' ? <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></> : <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-5 3-7 8-7s8 2 8 7" /></>}
      </svg>}
      {password && <button className="passwordVisibility" type="button" aria-label={(visible ? 'Ẩn ' : 'Hiện ') + title.toLowerCase()} onClick={() => setVisible(value => !value)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
          strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
          <circle cx="12" cy="12" r="2.5" />
          {visible && <path d="m3 3 18 18" />}
        </svg>
      </button>}
    </div>
  );
}

export default function Auth({ close }) {
  const [mode, setMode] = useState('login');
  const [remember, setRemember] = useState(false);
  const [email, setEmail] = useState('');
  const [required, setRequired] = useState(false);
  const [version, refresh] = useState(0);
  const [challenge, setChallenge] = useState(null);
  const [captchaError, setCaptchaError] = useState('');
  const [message, setMessage] = useState('');
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  async function sendResetCode() {
    const { retryAfter } = await api('forgot-password', { email });
    setWait(retryAfter);
    setMessage('Nếu email thuộc tài khoản khách đang hoạt động, hãy kiểm tra cả hộp thư đến và thư rác. Mã có hiệu lực 15 phút.');
  }
  const { run, busy, error } = useTask();
  const captcha = mode === 'register' || (mode === 'login' && required);
  const hint = value => 'ck-captcha-' + value.trim().toLowerCase();
  useEffect(() => {
    let live = true;
    setChallenge(null);
    setCaptchaError('');
    if (captcha) api('captcha', {}).then(r => { if (live) setChallenge(r); })
      .catch(e => { if (live) setCaptchaError(e.message); });
    return () => { live = false; };
  }, [captcha, version, mode]);
  function changeMode(value) {
    setMessage('');
    setMode(value);
  }
  async function submit(e) {
    e.preventDefault();
    const body = formData(e);
    await run(async () => {
      if (mode === 'register' && body.password !== body.confirmPassword) {
        throw new Error('Mật khẩu nhập lại chưa khớp.');
      }
      if (mode === 'forgot') {
        await sendResetCode();
        setMode('reset');
        return;
      }
      if (mode === 'reset') {
        await api('reset-password', { ...body, email });
        setMessage('Đã đổi mật khẩu. Bạn có thể đăng nhập lại.');
        setMode('login');
        return;
      }
      try {
        const { user } = await api(mode, { ...body, email, remember, captchaKey: challenge?.key });
        localStorage.removeItem(hint(email));
        location.href = user.role === 'ADMIN' ? '/admin' : user.role === 'CUSTOMER'
          ? (user.deletionState==='PENDING'||['/staff', '/admin'].includes(location.pathname) ? '/account' : location.pathname) : '/staff';
      } catch (e) {
        if (mode === 'login' && e.captchaRequired !== undefined) {
          setRequired(e.captchaRequired);
          if (e.captchaRequired) localStorage.setItem(hint(email), '1');
          else localStorage.removeItem(hint(email));
        }
        refresh(v => v + 1);
        throw e;
      }
    });
  }
  return (
    <Modal variant={'authglass ' + mode} title={titles[mode]} onClose={close}>
      <form key={mode} onSubmit={submit} className="form authform">
        {mode === 'register' && <LoginField title="Họ tên" type="text" name="name" autoComplete="name" />}
        {mode !== 'reset' && <LoginField title="Email" type="email" name="email" autoComplete="email" value={email}
          onChange={e => { setEmail(e.target.value); setRequired(localStorage.getItem(hint(e.target.value)) === '1'); }} />}
        {mode === 'register' && <LoginField title="Số điện thoại" type="tel" name="phone" autoComplete="tel" />}
        {mode === 'reset' && <>
          {message && <p className="reset-help" role="status">
            Kiểm tra hộp thư đến hoặc thư rác của <strong>{email}</strong>. Mã có hiệu lực 15 phút.
          </p>}
          <div className="reset-code">
            <label className="field">
              <span>Mã xác nhận</span>
              <input name="token" placeholder="6 chữ số" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
            </label>
            <button type="button" className="reset-resend" disabled={busy || wait > 0} onClick={() => run(sendResetCode)}>
              {wait ? 'Gửi lại (' + wait + 's)' : 'Gửi lại mã'}
            </button>
          </div>
        </>}
        {mode !== 'forgot' && <LoginField title={mode === 'reset' ? 'Mật khẩu mới (8–25 ký tự)' : mode === 'register' ? 'Mật khẩu (8–25 ký tự)' : 'Mật khẩu'}
          type="password" name="password" minLength={mode === 'login' ? 1 : 8} maxLength={mode === 'login' ? 128 : 25}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />}
        {mode === 'register' && <LoginField title="Nhập lại mật khẩu" type="password"
          name="confirmPassword" minLength={8} maxLength={25} autoComplete="new-password" />}
        {captcha && <div className="captchaFields">
          {challenge && <img src={challenge.image} alt="Mã CAPTCHA cần nhập" />}
          <button type="button" className="linkbtn" onClick={() => refresh(v => v + 1)}>Đổi mã</button>
          <LoginField key={challenge?.key} title="Nhập CAPTCHA" type="text" name="captcha" autoComplete="off" />
        </div>}
        {mode === 'login' && <div className="loginOptions">
          <label><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Ghi nhớ lần sau</label>
          <button type="button" className="linkbtn" onClick={() => changeMode('forgot')}>Quên mật khẩu?</button>
        </div>}
        <Notice text={captchaError || error} />
        {message && mode !== 'reset' && <p role="status">{message}</p>}
        <button className="primary" disabled={busy || (captcha && !challenge)}>
          {mode === 'forgot' ? 'Gửi mã qua email' : titles[mode]}
        </button>
      </form>
      <button className="linkbtn" onClick={() => changeMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Quay lại đăng nhập'}
      </button>
    </Modal>
  );
}
