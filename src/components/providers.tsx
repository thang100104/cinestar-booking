'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { Toaster } from 'sonner';
import { useResource } from '@/hooks/use-resource';
import type { UserView } from '@/types/api';
const Context = createContext<{
  user: UserView | null;
  loading: boolean;
  refresh: () => Promise<void>;
}>({ user: null, loading: true, refresh: async () => {} });
export function Providers({ children }: { children: ReactNode }) {
  const auth = useResource<UserView>('/api/auth/me');
  return (
    <Context.Provider value={{ user: auth.data, loading: auth.loading, refresh: auth.refresh }}>
      {children}
      <Toaster richColors theme="dark" position="top-right" closeButton />
    </Context.Provider>
  );
}
export const useAuth = () => useContext(Context);
