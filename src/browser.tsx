import { Image } from 'expo-image';
import { Archive, File, FileCode, FileImage, FileMusic, FileText, FileVideo, Folder, MoreVertical } from 'lucide-react-native';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Entry } from './files';
import { isText } from './files';
import { colors, IconButton, styles } from './ui';

function fileIcon(entry: Entry) {
  if (entry.folder) return Folder;
  if (entry.mime.startsWith('image/')) return FileImage;
  if (entry.mime.startsWith('video/')) return FileVideo;
  if (entry.mime.startsWith('audio/')) return FileMusic;
  if (/\.(zip|gz|tar|7z|rar)$/i.test(entry.name)) return Archive;
  if (/\.(json|html|js|ts|css|xml)$/i.test(entry.name)) return FileCode;
  return isText(entry) ? FileText : File;
}

function sizeLabel(size: number | null) {
  if (size === null) return '';
  if (size < 1024) return size + ' B';
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB';
  return (size / (1024 * 1024)).toFixed(1) + ' MB';
}

export function FileList({ entries, list, loading, empty, error, grid, welcome, search, onPress, onMore, onRefresh }: {
  entries: Entry[];
  list: string;
  loading: boolean;
  empty: string;
  error?: string;
  grid: boolean;
  welcome: boolean;
  search: boolean;
  onPress: (entry: Entry) => void;
  onMore: (entry: Entry) => void;
  onRefresh: () => void;
}) {
  const { width } = useWindowDimensions();
  const columns = grid ? (width >= 750 ? 3 : 2) : 1;
  return (
    <FlatList key={list + ':' + columns} accessibilityLabel={list} data={entries}
      numColumns={columns} keyExtractor={entry => entry.id}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.lavender} />}
      contentContainerStyle={file.content}
      ListEmptyComponent={loading ? <ActivityIndicator color={colors.lavender} style={{ padding: 24 }} /> :
        <Text style={styles.message}>{error || empty}</Text>}
      ListFooterComponent={welcome && !loading && !error ? (
        <View style={file.welcome}>
          <Image source={require('../assets/wadi-el-hol.png')} style={file.inscription} contentFit="contain" />
          <View style={file.greeting}>
            <Image source={require('../assets/brand.png')} style={file.mark} contentFit="contain" />
            <Text style={file.quote}>Hey Abe, can I stay with you for a bit?</Text>
          </View>
        </View>
      ) : undefined}
      renderItem={({ item }) => {
        const Icon = fileIcon(item);
        const tint = item.folder ? colors.gold : colors.lavender;
        const detail = search && item.parent ? item.parent.name : item.folder ? 'Folder' : sizeLabel(item.size);
        return (
          <View style={[file.row, grid && file.tile]}>
            <Pressable accessibilityRole="button" accessibilityLabel={item.name} onPress={() => onPress(item)}
              onLongPress={() => onMore(item)} style={({ pressed }) => [
                file.target, grid && file.tileTarget, pressed && { backgroundColor: colors.selected },
              ]}>
              <View style={[file.glyph, { backgroundColor: item.folder ? '#3b3129' : colors.selected }]}>
                {!item.folder && item.mime.startsWith('image/') && item.uri.startsWith('file:') ?
                  <Image source={item.uri} style={file.thumbnail} contentFit="cover" recyclingKey={item.id} /> :
                  <Icon size={22} strokeWidth={1.7} color={tint} />}
              </View>
              <View style={file.info}>
                <Text numberOfLines={1} style={file.name}>{item.name}</Text>
                {detail ? <Text numberOfLines={1} style={file.detail}>{detail}</Text> : null}
              </View>
            </Pressable>
            <IconButton icon={MoreVertical} label={'Actions for ' + item.name} onPress={() => onMore(item)} />
          </View>
        );
      }}
    />
  );
}

const file = StyleSheet.create({
  content: { paddingHorizontal: 15, paddingTop: 3, paddingBottom: 18, flexGrow: 1 },
  row: {
    flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 67,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  target: {
    flex: 1, minHeight: 66, flexDirection: 'row', alignItems: 'center',
    gap: 13, paddingHorizontal: 6, paddingVertical: 7, borderRadius: 11,
  },
  tile: {
    margin: 4, borderWidth: 1, borderBottomWidth: 1, borderColor: colors.line,
    borderRadius: 14, minHeight: 112, backgroundColor: colors.panel, alignItems: 'flex-start',
  },
  tileTarget: { flexDirection: 'column', alignItems: 'flex-start', gap: 8, padding: 10, minHeight: 112 },
  glyph: { width: 43, height: 43, alignItems: 'center', justifyContent: 'center', borderRadius: 11, overflow: 'hidden' },
  thumbnail: { width: 43, height: 43 },
  info: { flex: 1, justifyContent: 'center', gap: 3, alignSelf: 'stretch' },
  name: { color: colors.text, fontSize: 16, fontWeight: '500' },
  detail: { color: colors.muted, fontSize: 12 },
  welcome: {
    marginTop: 22, marginHorizontal: 6, borderWidth: 1, borderColor: '#4d4139',
    borderRadius: 17, backgroundColor: '#252028', overflow: 'hidden', minHeight: 159,
    flexDirection: 'row', alignItems: 'center',
  },
  inscription: { position: 'absolute', right: -11, bottom: -23, width: 235, height: 166, opacity: 0.4 },
  greeting: { paddingHorizontal: 18, paddingVertical: 16, gap: 9, width: '72%' },
  mark: { width: 35, height: 35 },
  quote: { fontFamily: 'Georgia', color: colors.gold, fontSize: 21, lineHeight: 27 },
});
