import { ArrowUpDown, ChevronDown, ChevronRight, ChevronsUp, FilePenLine, FileText, Folder, FolderPlus, PanelLeftClose, Settings } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Entry, Sort } from './files';
import { listEntries, sortEntries } from './files';
import { RenameField, type InlineRename } from './rename-field';
import { colors, IconButton } from './ui';

type Branch = { children?: Entry[]; error?: boolean };
type TreeRow = { entry: Entry; depth: number };

export function FileDrawer({
  root, selected, revision, sort, ascending, showHidden, rename, onOpenFile, onNewFile, onNewFolder, onSettings, onSort, onClose,
}: {
  root: Entry;
  selected?: Entry;
  revision: number;
  sort: Sort;
  ascending: boolean;
  showHidden: boolean;
  rename?: InlineRename;
  onOpenFile: (entry: Entry) => void;
  onNewFile: (folder?: Entry) => void;
  onNewFolder: (folder?: Entry) => void;
  onSettings: () => void;
  onSort: () => void;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState(new Map<string, Entry>());
  const [branches, setBranches] = useState<Record<string, Branch>>({});
  const [creationFolderId, setCreationFolderId] = useState<string>();
  const listRef = useRef<FlatList<TreeRow>>(null);
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(46, Math.ceil(fontScale * 22 + 8));
  const renameParent = rename?.entry.parent;

  useEffect(() => {
    if (!renameParent) return;
    const ancestors: Entry[] = [];
    let entry: Entry | null = renameParent;
    while (entry && entry.id !== root.id) {
      ancestors.push(entry);
      entry = entry.parent;
    }
    if (!entry || !ancestors.length) return;
    setExpanded(previous => {
      const next = new Map(previous);
      for (const ancestor of ancestors) next.set(ancestor.id, ancestor);
      return next;
    });
  }, [renameParent, root.id]);

  useEffect(() => {
    let active = true;
    const folders = [root, ...expanded.values()];
    for (const folder of folders) {
      listEntries(folder).then(children => {
        if (active) setBranches(existing => ({ ...existing, [folder.id]: { children } }));
      }, () => {
        if (active) setBranches(existing => ({ ...existing, [folder.id]: { error: true } }));
      });
    }
    return () => { active = false; };
  }, [root, expanded, revision]);

  const rows: TreeRow[] = [];
  function append(folder: Entry, depth: number) {
    let children = branches[folder.id]?.children ?? [];
    if (rename && renameParent?.id === folder.id && !children.some(child => child.id === rename.entry.id)) {
      children = [...children, rename.entry];
    }
    for (const entry of sortEntries(children.filter(item => showHidden || !item.name.startsWith('.')), sort, ascending)) {
      rows.push({ entry, depth });
      if (entry.folder && expanded.has(entry.id)) append(entry, depth + 1);
    }
  }
  append(root, 0);
  const creationFolder = rows.find(({ entry }) => entry.id === creationFolderId)?.entry;
  const renamingId = rename?.entry.id;
  const renamingIndex = renamingId ? rows.findIndex(({ entry }) => entry.id === renamingId) : -1;

  useLayoutEffect(() => {
    if (renamingIndex >= 0) {
      listRef.current?.scrollToIndex({ index: renamingIndex, viewPosition: 0.25, animated: false });
    }
  }, [renamingId, renamingIndex, rowHeight]);

  return (
    <View style={drawer.panel}>
      <View style={drawer.header}>
        <View style={drawer.heading}>
          <Text style={drawer.title}>Files</Text>
          <Text numberOfLines={1} style={drawer.hint}>{creationFolder?.name ?? root.name}</Text>
        </View>
        <IconButton icon={PanelLeftClose} label="Close file drawer" onPress={onClose} />
      </View>
      <FlatList ref={listRef} data={rows} keyExtractor={({ entry }) => entry.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={drawer.content}
        getItemLayout={(_, index) => ({ index, length: rowHeight, offset: 10 + index * rowHeight })}
        ListEmptyComponent={branches[root.id] ?
          <Text style={drawer.empty}>{branches[root.id].error ? 'Folder unavailable. Refresh the folder.' : 'This folder is empty.'}</Text> :
          <ActivityIndicator color={colors.lavender} />}
        renderItem={({ item: { entry, depth } }) => {
          const isExpanded = expanded.has(entry.id);
          const Ch = isExpanded ? ChevronDown : ChevronRight;
          const editing = rename?.entry.id === entry.id ? rename : undefined;
          const selectedRow = entry.id === selected?.id || entry.id === creationFolder?.id;
          const rowStyle = [drawer.row, { height: rowHeight, paddingLeft: 8 + Math.min(depth, 9) * 12 }];
          const rowContent = <>
            {entry.folder ? <Ch size={16} color={colors.muted} /> : <View style={{ width: 16 }} />}
            {entry.folder ? <Folder size={17} color={colors.gold} strokeWidth={1.55} /> :
              <FileText size={17} color={colors.lavender} strokeWidth={1.55} />}
            {editing ? <RenameField label="Folder name" name={entry.name} onFinish={editing.onFinish}
              onDraft={editing.onDraft} style={drawer.nameField} /> :
              <Text numberOfLines={1} style={drawer.name}>{entry.name}</Text>}
            {isExpanded && !branches[entry.id] && <ActivityIndicator size="small" color={colors.lavender} />}
            {isExpanded && branches[entry.id]?.error && <Text style={{ color: colors.danger }}>!</Text>}
          </>;
          if (editing) return <View style={rowStyle}>{rowContent}</View>;
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={entry.name}
              accessibilityState={{ expanded: entry.folder ? isExpanded : undefined, selected: selectedRow }}
              onPress={() => {
                if (!entry.folder) {
                  onOpenFile(entry);
                  return;
                }
                setCreationFolderId(isExpanded ? entry.parent?.id : entry.id);
                setExpanded(previous => {
                  const next = new Map(previous);
                  if (next.has(entry.id)) next.delete(entry.id);
                  else next.set(entry.id, entry);
                  return next;
                });
              }}
              style={({ pressed }) => [...rowStyle, (pressed || selectedRow) && { backgroundColor: colors.selected }]}>
              {rowContent}
            </Pressable>
          );
        }}
      />
      <View style={drawer.tools}>
        <IconButton icon={FilePenLine} label="New file" onPress={() => onNewFile(creationFolder)} />
        <IconButton icon={FolderPlus} label="New folder" onPress={() => onNewFolder(creationFolder)} />
        <IconButton icon={ArrowUpDown} label="Sort files" onPress={onSort} />
        <IconButton icon={ChevronsUp} label="Collapse folders" disabled={expanded.size === 0}
          onPress={() => { setExpanded(new Map()); setCreationFolderId(undefined); }} />
        <IconButton icon={Settings} label="Settings" onPress={onSettings} />
      </View>
    </View>
  );
}

const drawer = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.rail, borderRightWidth: 1, borderColor: colors.line },
  header: {
    flexDirection: 'row', alignItems: 'center', minHeight: 73, paddingHorizontal: 15,
    paddingLeft: 22, borderBottomWidth: 1, borderColor: colors.line,
  },
  heading: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 23, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: 13 },
  content: { paddingHorizontal: 10, paddingVertical: 10 },
  row: { gap: 7, borderRadius: 9, flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  name: { color: colors.text, fontSize: 15, flex: 1 },
  nameField: { fontSize: 15, flex: 1 },
  empty: { color: colors.muted, padding: 15 },
  tools: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    borderTopWidth: 1, borderColor: colors.line, paddingVertical: 9,
  },
});
