import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { homeConfigDependencies, observeHomeNetwork } from '../services/home-config';
import { HomeConfigClient } from '../services/home-config-client';

export function useHomeConfig(visible: boolean, onNetworkRecover?: () => void) {
  const [client] = useState(() => new HomeConfigClient(homeConfigDependencies()));
  const [snapshot, setSnapshot] = useState(client.getSnapshot);
  const [recoverCallback] = useState<{ current?: () => void }>(() => ({ current: onNetworkRecover }));
  recoverCallback.current = onNetworkRecover;

  useEffect(() => {
    const unsubscribe = client.subscribe(() => setSnapshot(client.getSnapshot()));
    client.loadCache();
    setSnapshot(client.getSnapshot());
    return () => { unsubscribe(); client.dispose(); };
  }, [client]);

  useEffect(() => {
    if (!visible) { client.setActive(false); return; }
    let active = AppState.currentState === 'active' || AppState.currentState == null;
    client.setActive(active);
    const app = AppState.addEventListener('change', state => {
      active = state === 'active';
      client.setActive(active);
    });
    const stopNetwork = observeHomeNetwork(() => {
      client.recover();
      if (active) recoverCallback.current?.();
    });
    return () => { app.remove(); stopNetwork(); client.setActive(false); };
  }, [client, visible]);

  return { ...snapshot, retry: client.retry, resolveEntryRule: client.resolveEntryRule };
}
