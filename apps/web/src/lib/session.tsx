import type { User } from '@sytime/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, endpoint, queryClient } from './api';
function storedUser(): User | null {
  try {
    return JSON.parse(localStorage.getItem('user') || 'null');
  } catch {
    return null;
  }
}
const SessionContext = createContext({
  user: null as User | null,
  token: '',
  login: (_token: string, _user: User) => {},
  logout: () => {},
});
export function SessionProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [saved, setSaved] = useState(storedUser);
  const profile = useQuery({
    ...endpoint<{ user: User }>('/api/user/profile'),
    enabled: !!token,
    staleTime: 30_000,
  });
  const user = token ? profile.data?.user || saved : null;
  function logout() {
    void api<{ logout_url?: string }>('/api/logout', { method: 'POST' })
      .then((data) => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        setToken('');
        setSaved(null);
        queryClient.clear();
        location.assign(data.logout_url || '/');
      })
      .catch(() => {
        window.alert('退出未完成，请重试以结束服务器会话。');
      });
  }
  useEffect(() => {
    const expired = () => {
      setToken('');
      setSaved(null);
      queryClient.clear();
    };
    window.addEventListener('sytime:session-expired', expired);
    return () => window.removeEventListener('sytime:session-expired', expired);
  }, []);
  useEffect(() => {
    if (profile.data) {
      localStorage.setItem('user', JSON.stringify(profile.data.user));
      if (
        profile.data.user.sso_sync_required &&
        location.pathname !== '/login' &&
        !location.pathname.endsWith('login.html')
      ) {
        const next = location.pathname + location.search + location.hash;
        location.replace('/api/sso/start?purpose=sync&next=' + encodeURIComponent(next));
      }
    }
  }, [profile.data]);
  return (
    <SessionContext
      value={{
        user,
        token,
        login: (_value, account) => {
          localStorage.setItem('token', 'session');
          localStorage.setItem('user', JSON.stringify(account));
          setToken('session');
          setSaved(account);
          queryClient.clear();
        },
        logout,
      }}
    >
      {children}
    </SessionContext>
  );
}
export function useSession() {
  return useContext(SessionContext);
}
export function RequireLogin({ children }: { children: ReactNode }) {
  const { token } = useSession();
  useEffect(() => {
    if (!token)
      location.replace(
        `/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`,
      );
  }, [token]);
  return token ? children : null;
}
