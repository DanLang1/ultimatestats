import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, RenderOptions } from '@testing-library/react-native';
import { ReactElement, ReactNode } from 'react';
import { SafeAreaFrameContext, SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { AlertProvider } from '@/components/ui/AlertProvider';
import { ThemeProvider } from '@/context/ThemeContext';
import { REMOTE_VERSION_QUERY_KEY } from '@/hooks/useRemoteVersionCheck';

const queryClients: QueryClient[] = [];
afterEach(() => {
  queryClients.splice(0).forEach((client) => client.clear());
});

/** Creates a client, with no app update pending, that is cleared automatically after the test. */
export function createTestQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { gcTime: Infinity, retry: false, staleTime: Infinity },
      mutations: { gcTime: Infinity, retry: false },
    },
  });
  // Screens that gate on the minimum version would otherwise fetch the published versions.
  client.setQueryData(REMOTE_VERSION_QUERY_KEY, {
    hasUpdate: false,
    latestVersion: null,
    isUpdateRequired: false,
  });
  queryClients.push(client);
  return client;
}

function TestProviders({
  children,
  queryClient,
}: {
  children: ReactNode;
  queryClient: QueryClient;
}) {
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaFrameContext.Provider value={{ x: 0, y: 0, width: 390, height: 844 }}>
        <SafeAreaInsetsContext.Provider value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <ThemeProvider>
            <AlertProvider>{children}</AlertProvider>
          </ThemeProvider>
        </SafeAreaInsetsContext.Provider>
      </SafeAreaFrameContext.Provider>
    </QueryClientProvider>
  );
}

type RenderScreenOptions = Omit<RenderOptions, 'wrapper'> & {
  queryClient?: QueryClient;
};

export function renderScreen(ui: ReactElement, options: RenderScreenOptions = {}) {
  const { queryClient = createTestQueryClient(), ...renderOptions } = options;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestProviders queryClient={queryClient}>{children}</TestProviders>
  );

  return render(ui, { wrapper, ...renderOptions });
}
