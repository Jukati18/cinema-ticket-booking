import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LogOut, ShieldCheck, Ticket, UserRound } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { accountApi } from '../lib/account-api';
import { errorText } from '../lib/api-errors';

export default function AccountMenu({ account, english = false }) {
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const root = useRef(null);
  const trigger = useRef(null);
  const panelId = useId();
  const navigate = useNavigate();
  const client = useQueryClient();

  function close() {
    setOpen(false);
    setPinned(false);
  }

  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!root.current?.contains(event.target)) close();
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await accountApi.logout();
      for (const key of ['profile', 'booking-history', 'booking']) {
        await client.cancelQueries({ queryKey: [key] });
        client.removeQueries({ queryKey: [key] });
      }
      close();
      navigate('/login', { replace: true });
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }

  if (!account) return <Link to="/login" className="account-menu-trigger">
    <UserRound size={20} aria-hidden="true" />
    <span>{english ? 'Sign in' : 'Đăng nhập'}</span>
  </Link>;

  const [initial] = account.user.fullName.trim().normalize('NFC');

  return <div className="account-menu" ref={root}
    onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true); }}
    onPointerLeave={event => {
      if (event.pointerType === 'mouse' && !pinned && !root.current?.contains(document.activeElement)) close();
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={event => { if (event.key === 'Escape' && open) { close(); trigger.current?.focus(); } }}>
    <button type="button" ref={trigger} className="account-menu-trigger account-menu-avatar"
      aria-label={account ? (english ? 'Account' : 'Tài khoản') : undefined}
      aria-expanded={open} aria-controls={panelId}
      onClick={() => { if (pinned) close(); else { setPinned(true); setOpen(true); } }}>
      {initial ? <span aria-hidden="true">{initial.toLocaleUpperCase('vi-VN')}</span> : <UserRound size={20} aria-hidden="true" />}
    </button>
    <div id={panelId} className="account-menu-flyout" hidden={!open}>
      <div className="account-menu-panel">
          <p className="account-menu-name">{account.user.fullName}</p>
          <Link to="/profile" onClick={close}><UserRound size={16} aria-hidden="true" /> {english ? "Profile" : "Hồ sơ"}</Link>
          {['admin', 'manager', 'staff'].includes(account.user.role) && <Link to="/admin" onClick={close}><ShieldCheck size={16} aria-hidden="true" /> {english ? "Operations" : "Quản trị & Vận hành"}</Link>}
          {account.user.role === 'customer' && <Link to="/booking-history" onClick={close}><Ticket size={16} aria-hidden="true" /> {english ? "Booking history" : "Lịch sử đặt vé"}</Link>}
          <button type="button" onClick={logout} disabled={busy}><LogOut size={16} aria-hidden="true" /> {busy ? (english ? 'Signing out…' : 'Đang đăng xuất…') : (english ? 'Sign out' : 'Đăng xuất')}</button>
          {error && <p role="alert" className="account-menu-error">{error}</p>}
      </div>
    </div>
  </div>;
}
