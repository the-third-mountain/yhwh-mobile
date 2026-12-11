import { Image } from 'expo-image';
import { Play } from 'lucide-react-native';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View, type ListViewToken } from 'react-native';
import storageAccess from '../modules/yhwh-storage-access/src/YhwhStorageAccessModule';
import { isImage, isRootEntry, isVideo, type Entry } from './files';

type FrameListener = (uri: string | null) => void;
type FrameRequest = { key: string; uri: string; listeners: Set<FrameListener> };
const frameCache = new Map<string, string>();
const requests = new Map<string, FrameRequest>();
const waiting = new Set<FrameRequest>();
let decoding = 0;

function decodeFrames() {
  while (decoding < 2 && waiting.size > 0) {
    const request = waiting.values().next().value!;
    waiting.delete(request);
    decoding += 1;
    void Promise.resolve(storageAccess?.videoThumbnail?.(request.uri)).catch(() => null).then(result => {
      if (result) {
        frameCache.set(request.key, result);
        if (frameCache.size > 100) frameCache.delete(frameCache.keys().next().value!);
      }
      requests.delete(request.key);
      for (const listener of request.listeners) listener(result ?? null);
    }).finally(() => {
      decoding -= 1;
      decodeFrames();
    });
  }
}

function subscribeToFrame(key: string, uri: string, listener: FrameListener) {
  const cached = frameCache.get(key);
  if (cached) {
    frameCache.delete(key);
    frameCache.set(key, cached);
    listener(cached);
    return;
  }
  const request = requests.get(key) ?? { key, uri, listeners: new Set<FrameListener>() };
  request.listeners.add(listener);
  if (!requests.has(key)) {
    requests.set(key, request);
    waiting.add(request);
    decodeFrames();
  }
  return () => {
    request.listeners.delete(listener);
    if (request.listeners.size === 0 && waiting.delete(request)) requests.delete(key);
  };
}

export const thumbnailVisibility = { minimumViewTime: 80, itemVisiblePercentThreshold: 10 };

export function useVisibleFileIds() {
  const [visibleIds, setVisibleIds] = useState<ReadonlySet<string>>(() => new Set());
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const next = new Set(viewableItems.map(item => item.key));
    setVisibleIds(current => current.size === next.size && [...next].every(id => current.has(id)) ? current : next);
  }, []);
  return { visibleIds, onViewableItemsChanged };
}

export function FileThumbnail({ entry, enabled, size, children }: {
  entry: Entry; enabled: boolean; size: number; children: ReactNode;
}) {
  if (!enabled || isRootEntry(entry) || (!isImage(entry) && !isVideo(entry))) return children;
  const version = JSON.stringify([entry.uri, entry.modified, entry.size]);
  return <Preview key={version} uri={entry.uri} version={version} video={isVideo(entry)} size={size}>{children}</Preview>;
}

function Preview({ uri, version, video, size, children }: {
  uri: string; version: string; video: boolean; size: number; children: ReactNode;
}) {
  const [frame, setFrame] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (video && storageAccess?.videoThumbnail) return subscribeToFrame(version, uri, setFrame);
  }, [uri, version, video]);
  const source = video ? frame : uri;

  return <>
    {(!loaded || failed) && children}
    {source && !failed && <Image source={{ uri: source, cacheKey: version }} style={StyleSheet.absoluteFill}
      accessible={false} contentFit="cover" autoplay={false} enforceEarlyResizing cachePolicy="memory"
      recyclingKey={version} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />}
    {video && loaded && !failed && <View style={thumbnail.play} pointerEvents="none">
      <Play size={size > 30 ? 15 : 10} color="#fff" fill="#fff" />
    </View>}
  </>;
}

const thumbnail = StyleSheet.create({
  play: {
    position: 'absolute', backgroundColor: '#0009', padding: 3, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center',
  },
});
