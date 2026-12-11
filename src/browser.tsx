import { Archive, CheckCircle2, Circle, File, FileCode, FileImage, FileMusic, FileText, FileVideo, Folder, MoreVertical } from 'lucide-react-native';
import { useLayoutEffect, useRef } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FileThumbnail, thumbnailVisibility, useVisibleFileIds } from './file-thumbnail';
import type { Entry } from './files';
import { isImage, isText, isVideo } from './files';
import { RenameField, type InlineRename } from './rename-field';
import { colors, IconButton, styles } from './ui';

function fileIcon(entry: Entry) {
  if (entry.folder) return Folder;
  if (isImage(entry)) return FileImage;
  if (isVideo(entry)) return FileVideo;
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

export function FileList({ entries, list, folderId, loading, empty, error, grid, search, thumbnails, wrapNames,
  rename, selection, onPress, onMore, onSelect, onRefresh }: {
  entries: Entry[];
  list: string;
  folderId?: string;
  loading: boolean;
  empty: string;
  error?: string;
  grid: boolean;
  search: boolean;
  thumbnails: boolean;
  wrapNames: boolean;
  rename?: InlineRename;
  selection: ReadonlySet<string>;
  onPress: (entry: Entry) => void;
  onMore: (entry: Entry) => void;
  onSelect: (entry: Entry) => void;
  onRefresh: () => void;
}) {
  const { width } = useWindowDimensions();
  const columns = grid ? (width >= 750 ? 3 : 2) : 1;
  const listRef = useRef<FlatList<Entry>>(null);
  const { visibleIds, onViewableItemsChanged } = useVisibleFileIds();
  const renamingId = rename?.entry.id;
  // Keep the new row in view during editing. The current sort order applies
  // again when the name is accepted.
  const displayed = rename ? [rename.entry, ...entries.filter(item => item.id !== renamingId)] : entries;

  useLayoutEffect(() => {
    if (renamingId) listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [renamingId]);

  return (
    <FlatList ref={listRef} key={`${list}:${folderId ?? ''}:${columns}`} accessibilityLabel={list} data={displayed}
      numColumns={columns} keyExtractor={entry => entry.id}
      keyboardShouldPersistTaps="handled"
      windowSize={7} viewabilityConfig={thumbnailVisibility} onViewableItemsChanged={onViewableItemsChanged}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={onRefresh} tintColor={colors.lavender} />}
      contentContainerStyle={file.content} extraData={selection}
      ListEmptyComponent={loading ? <ActivityIndicator color={colors.lavender} style={{ padding: 24 }} /> :
        <Text style={styles.message}>{error || empty}</Text>}
      renderItem={({ item }) => {
        const Icon = fileIcon(item);
        const tint = item.folder ? colors.gold : colors.lavender;
        const detail = search && item.parent ? item.parent.name : item.folder ? 'Folder' : sizeLabel(item.size);
        const editing = rename?.entry.id === item.id ? rename : undefined;
        const checked = selection.has(item.id);
        const targetStyle = [file.target, grid && file.tileTarget];
        const itemContent = <>
          <View style={[file.glyph, { backgroundColor: item.folder ? '#3b3129' : colors.selected }]}>
            <FileThumbnail entry={item} size={43} enabled={thumbnails && visibleIds.has(item.id)}>
              <Icon size={22} strokeWidth={1.7} color={tint} />
            </FileThumbnail>
          </View>
          <View style={file.info}>
            {editing ? <RenameField label={item.folder ? 'Folder name' : 'File name'} name={item.name}
              onFinish={editing.onFinish} onDraft={editing.onDraft} style={file.nameField} /> :
              <Text numberOfLines={wrapNames ? undefined : 1} style={file.name}>{item.name}</Text>}
            {detail ? <Text numberOfLines={1} style={file.detail}>{detail}</Text> : null}
          </View>
        </>;
        return (
          <View style={[file.row, grid && file.tile, checked && file.checked]}>
            {editing ? <View style={targetStyle}>{itemContent}</View> : (
              <Pressable accessibilityRole="button" accessibilityLabel={item.name}
                testID={item.folder ? 'directory-entry:' + item.id : undefined}
                accessibilityState={{ selected: checked }} onPress={() => selection.size ? onSelect(item) : onPress(item)}
                onLongPress={() => onSelect(item)} style={({ pressed }) => [...targetStyle, pressed && styles.highlight]}>
                {itemContent}
              </Pressable>
            )}
            {selection.size ? (
              <IconButton icon={checked ? CheckCircle2 : Circle} label={(checked ? 'Deselect ' : 'Select ') + item.name}
                active={checked} onPress={() => onSelect(item)} />
            ) : <IconButton icon={MoreVertical} label={'Actions for ' + item.name} disabled={!!editing} onPress={() => onMore(item)} />}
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
  checked: { backgroundColor: colors.selected, borderRadius: 10 },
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
  info: { flex: 1, justifyContent: 'center', gap: 3, alignSelf: 'stretch' },
  name: { color: colors.text, fontSize: 16, fontWeight: '500' },
  nameField: { fontSize: 16, fontWeight: '500' },
  detail: { color: colors.muted, fontSize: 12 },
});
