import { useQuery, useQueryClient } from '@tanstack/react-query';

import {
  checkRemoteVersion,
  type RemoteVersionStatus,
  setLastDismissedRemoteVersion,
} from '@/lib/remoteVersionUtils';

export const REMOTE_VERSION_QUERY_KEY = ['remoteVersion'];

export function useRemoteVersionCheck() {
  const queryClient = useQueryClient();

  const { data } = useQuery({
    queryKey: REMOTE_VERSION_QUERY_KEY,
    queryFn: checkRemoteVersion,
    staleTime: Infinity,
  });

  const dismiss = async () => {
    if (!data) return;
    if (data.latestVersion) {
      await setLastDismissedRemoteVersion(data.latestVersion);
    }
    queryClient.setQueryData<RemoteVersionStatus>(REMOTE_VERSION_QUERY_KEY, {
      ...data,
      hasUpdate: false,
    });
  };

  return {
    hasUpdate: data?.hasUpdate ?? false,
    isUpdateRequired: data?.isUpdateRequired ?? false,
    dismiss,
  };
}
