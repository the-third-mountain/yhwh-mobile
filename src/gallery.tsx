import { Image } from 'expo-image';
import { ArrowLeft, EllipsisVertical, Image as Picture, ImageOff } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, type ListViewToken } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isRootEntry, stageFile, type Entry } from './files';
import { colors, IconButton } from './ui';

const thumbnailSize = 64;
const stripPadding = 12;
const thumbnailStride = thumbnailSize + 8;
const visiblePage = { itemVisiblePercentThreshold: 70 };

function GalleryImage({ entry, thumbnail, active }: { entry: Entry; thumbnail?: boolean; active: boolean }) {
  const [failed, setFailed] = useState(false);
  const [stagedUri, setStagedUri] = useState<string>();
  const elevated = isRootEntry(entry);
  useEffect(() => {
    if (!elevated || thumbnail || !active) return;
    let mounted = true;
    let staged: Awaited<ReturnType<typeof stageFile>> | undefined;
    void stageFile(entry).then(file => {
      if (mounted) {
        staged = file;
        setStagedUri(file.file.uri);
      } else file.dispose();
    }).catch(() => { if (mounted) setFailed(true); });
    return () => {
      mounted = false;
      staged?.dispose();
      setStagedUri(undefined);
    };
  }, [entry, elevated, thumbnail, active]);

  if (elevated && (thumbnail || !active || (!failed && !stagedUri))) {
    return <View style={gallery.unavailable}>
      {thumbnail ? <Picture size={20} color={colors.muted} /> :
        active ? <ActivityIndicator accessibilityLabel="Opening image" color={colors.lavender} /> : null}
    </View>;
  }

  return failed ? (
    <View style={gallery.unavailable}>
      <ImageOff size={thumbnail ? 19 : 34} color={colors.muted} />
      {!thumbnail && <Text style={gallery.count}>Image unavailable</Text>}
    </View>
  ) : (
    <Image source={elevated ? stagedUri : entry.uri} style={gallery.image} recyclingKey={entry.id}
      accessible={!thumbnail && active} accessibilityLabel={entry.name}
      autoplay={!thumbnail && active} enforceEarlyResizing
      cachePolicy="memory" contentFit={thumbnail ? 'cover' : 'contain'} onError={() => setFailed(true)} />
  );
}

export function Gallery({ images, initialId, wrapNames, onClose, onMore }: {
  images: Entry[];
  initialId: string;
  wrapNames: boolean;
  onClose: () => void;
  onMore: (entry: Entry) => void;
}) {
  const [selectedId, setSelectedId] = useState(initialId);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const pages = useRef<FlatList<Entry>>(null);
  const thumbnails = useRef<FlatList<Entry>>(null);
  const reduceMotion = useReducedMotion();
  const { left, right } = useSafeAreaInsets();
  const selectedIndex = Math.max(0, images.findIndex(entry => entry.id === selectedId));
  const selected = images[selectedIndex];
  const { width, height } = viewport;
  const onVisiblePage = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const visible = viewableItems[0];
    if (visible) setSelectedId(visible.key);
  }, []);

  useEffect(() => {
    if (width > 0 && selectedId) {
      thumbnails.current?.scrollToIndex({ index: selectedIndex, viewPosition: 0.5, animated: !reduceMotion });
    }
  }, [selectedId, selectedIndex, width, reduceMotion]);

  function select(index: number) {
    const next = images[index];
    if (!next || index === selectedIndex) return;
    setSelectedId(next.id);
    pages.current?.scrollToIndex({
      index, animated: !reduceMotion && Math.abs(index - selectedIndex) === 1,
    });
  }

  return (
    <View style={[gallery.screen, { paddingLeft: left, paddingRight: right }]}>
      <View style={gallery.header}>
        <IconButton icon={ArrowLeft} label="Back from photos" onPress={onClose} />
        <Text accessibilityRole="header" style={gallery.name} numberOfLines={wrapNames ? undefined : 1} ellipsizeMode="middle">
          {selected?.name ?? 'Photos'}
        </Text>
        {selected && <IconButton icon={EllipsisVertical} label="Photo actions" onPress={() => onMore(selected)} />}
      </View>
      <View style={gallery.viewport} onLayout={event => {
        const { width, height } = event.nativeEvent.layout;
        setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
      }}>
        {selected && width > 0 && height > 0 ? (
          <FlatList ref={pages} key={width} data={images} keyExtractor={entry => entry.id}
            horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false}
            initialScrollIndex={selectedIndex} initialNumToRender={3} maxToRenderPerBatch={3} windowSize={3}
            getItemLayout={(_, index) => ({ index, length: width, offset: index * width })}
            onViewableItemsChanged={onVisiblePage} viewabilityConfig={visiblePage}
            renderItem={({ item }) => (
              <View style={{ width, height }}>
                <GalleryImage entry={item} active={item.id === selected?.id} />
              </View>
            )} />
        ) : !selected && <Text style={[gallery.count, gallery.empty]}>No photos in this folder.</Text>}
      </View>
      {selected && (
        <View style={gallery.footer}>
          <FlatList ref={thumbnails} data={images} keyExtractor={entry => entry.id}
            horizontal showsHorizontalScrollIndicator={false} style={gallery.strip}
            contentContainerStyle={gallery.stripContent}
            getItemLayout={(_, index) => ({ index, length: thumbnailStride, offset: stripPadding + index * thumbnailStride })}
            renderItem={({ item, index }) => {
              const active = item.id === selected.id;
              return (
                <Pressable accessibilityLabel={item.name} accessibilityRole="button" accessibilityState={{ selected: active }}
                  onPress={() => select(index)}
                  style={({ pressed }) => [gallery.thumbnail, active && gallery.current, pressed && gallery.pressed]}>
                  <GalleryImage entry={item} thumbnail active={active} />
                </Pressable>
              );
            }} />
          <Text style={gallery.count} accessibilityRole="adjustable"
            accessibilityLabel={`Photo ${selectedIndex + 1} of ${images.length}`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={event => select(selectedIndex + (event.nativeEvent.actionName === 'increment' ? 1 : -1))}>
            {selectedIndex + 1} / {images.length}
          </Text>
        </View>
      )}
    </View>
  );
}

const gallery = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#111114' },
  header: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 6 },
  name: { flex: 1, color: colors.text, fontSize: 17, fontWeight: '600', paddingVertical: 6 },
  viewport: { flex: 1, justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  unavailable: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: colors.rail },
  empty: { textAlign: 'center' },
  footer: { gap: 7, paddingTop: 9, paddingBottom: 12 },
  strip: { flexGrow: 0 },
  stripContent: { paddingStart: stripPadding, paddingEnd: 4 },
  thumbnail: {
    width: thumbnailSize, height: thumbnailSize, marginEnd: 8, borderWidth: 2, borderRadius: 9,
    overflow: 'hidden', borderColor: colors.line, backgroundColor: colors.rail,
  },
  current: { borderColor: colors.lavender },
  pressed: { opacity: 0.78 },
  count: { textAlign: 'center', color: colors.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
});
