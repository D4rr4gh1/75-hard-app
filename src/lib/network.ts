import NetInfo from '@react-native-community/netinfo';
import { useEffect, useState } from 'react';

export function useIsOnline(): boolean {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    return NetInfo.addEventListener((state) => {
      // isInternetReachable is null while undetermined; treat that as online
      // so we don't flash an offline state on every cold start.
      setIsOnline(state.isConnected !== false && state.isInternetReachable !== false);
    });
  }, []);

  return isOnline;
}
