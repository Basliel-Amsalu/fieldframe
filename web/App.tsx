import { useEffect, useState } from 'react';
import { Landing } from './Landing';
import { PublicForm } from './PublicForm';
import { Studio } from './Studio';

export function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const update = () => setPath(window.location.pathname);
    window.addEventListener('popstate', update);
    return () => window.removeEventListener('popstate', update);
  }, []);
  function go(next: string) { history.pushState({}, '', next); setPath(next); window.scrollTo({ top: 0, behavior: 'instant' }); }
  if (path === '/studio') return <Studio onHome={() => go('/')} />;
  if (/^\/f\/[A-Za-z0-9_-]{32}$/.test(path)) return <PublicForm token={path.slice(3)} onHome={() => go('/')} />;
  return <Landing onStudio={() => go('/studio')} />;
}
