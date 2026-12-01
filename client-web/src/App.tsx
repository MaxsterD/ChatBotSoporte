import { useState } from 'react';
import { CALLS_ONLY_MODE } from './api';
import { ThemeProvider } from './context/ThemeContext';
import { SessionProvider, useSession } from './context/SessionContext';
import { RealtimeProvider } from './context/RealtimeContext';
import { LoginPage } from './pages/LoginPage';
import { ChatListPage } from './pages/ChatListPage';
import { ChatDetailPage } from './pages/ChatDetailPage';
import { CallsOnlyPage } from './pages/CallsOnlyPage';

function MainRouter() {
  const { session, loading } = useSession();
  const [activeChatId, setActiveChatId] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center bg-slate-50 dark:bg-[#0a131f] text-slate-500">
        <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#06a1b9] border-r-transparent mb-3" />
        <span className="text-xs font-semibold uppercase tracking-wider">Cargando SismaSalud...</span>
      </div>
    );
  }

  if (!session) {
    return <LoginPage />;
  }

  if (CALLS_ONLY_MODE) {
    return <CallsOnlyPage />;
  }

  if (activeChatId) {
    return (
      <ChatDetailPage
        chatId={activeChatId}
        onBack={() => setActiveChatId(null)}
      />
    );
  }

  return (
    <ChatListPage
      onOpenChat={(id) => setActiveChatId(id)}
    />
  );
}

export function App() {
  return (
    <ThemeProvider>
      <SessionProvider>
        <RealtimeProvider>
          <div className="h-full w-full flex flex-col">
            <MainRouter />
          </div>
        </RealtimeProvider>
      </SessionProvider>
    </ThemeProvider>
  );
}

export default App;
