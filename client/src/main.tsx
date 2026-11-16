import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import 'leaflet/dist/leaflet.css';
import type { SessionUser } from '../../shared/types';

function Root() {
  const [path, setPath] = useState(window.location.pathname);
  const [session, setSession] = useState<SessionUser | null>(() => {
    const stored = window.localStorage.getItem('sirasense.session');
    return stored ? JSON.parse(stored) as SessionUser : null;
  });

  useEffect(() => {
    const onPopState = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextPath: string) => {
    window.history.pushState({}, '', nextPath);
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onLogin = (user: SessionUser, token: string) => {
    window.localStorage.setItem('sirasense.session', JSON.stringify(user));
    window.localStorage.setItem('sirasense.token', token);
    setSession(user);
    navigate('/');
  };
  const onLogout = () => {
    window.localStorage.removeItem('sirasense.session');
    window.localStorage.removeItem('sirasense.token');
    setSession(null);
  };

  return <App path={path} navigate={navigate} session={session} onLogin={onLogin} onLogout={onLogout} />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
