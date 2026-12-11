import { ArrowUpDown, ChevronDown, ChevronRight, ChevronsUp, FileImage, FilePenLine, FileText, FileVideo, Folder, FolderPlus, PanelLeftClose, Settings } from 'lucide-react-native';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { FileThumbnail, thumbnailVisibility, useVisibleFileIds } from './file-thumbnail';
import type { Entry, Sort } from './files';
import { isImage, isVideo, listEntries, sortEntries } from './files';
import { RenameField, type InlineRename } from './rename-field';
import { colors, IconButton } from './ui';

type Branch = { children?: Entry[]; error?: boolean };
type TreeRow = { entry: Entry; depth: number };
type BranchRequests = { pending: Set<string>; current: boolean };
const emptyBranches = new Map<string, Branch>();
const noChildren: Entry[] = [];

export function FileDrawer({
  root, open, selected, revision, sort, ascending, showHidden, thumbnails, wrapNames, rename,
  onOpenFile, onNewFile, onNewFolder, onSettings, onSort, onClose,
}: {
  root: Entry;
  open: boolean;
  selected?: Entry;
  revision: number;
  sort: Sort;
  ascending: boolean;
  showHidden: boolean;
  thumbnails: boolean;
  wrapNames: boolean;
  rename?: InlineRename;
  onOpenFile: (entry: Entry, siblings?: Entry[]) => void;
  onNewFile: (folder?: Entry) => void;
  onNewFolder: (folder?: Entry) => void;
  onSettings: () => void;
  onSort: () => void;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState(() => new Set<string>());
  const requests = useMemo<BranchRequests>(() => ({ pending: new Set(), current: true }), [root.uri, revision]);
  const [loaded, setLoaded] = useState<{ requests: BranchRequests; branches: Map<string, Branch> }>();
  const branches = loaded?.requests === requests ? loaded.branches : emptyBranches;
  const sorted = useMemo(() => new WeakMap<Entry[], Entry[]>(), [sort, ascending, showHidden]);
  const [creationFolderId, setCreationFolderId] = useState<string>();
  const listRef = useRef<FlatList<TreeRow>>(null);
  const renameScroll = useRef<{ attempts: number; timer?: ReturnType<typeof setTimeout> }>({ attempts: 0 });
  const { visibleIds, onViewableItemsChanged } = useVisibleFileIds();
  const { fontScale } = useWindowDimensions();
  const rowHeight = Math.max(46, Math.ceil(fontScale * 22 + 8));
  const renameParent = rename?.entry.parent;

  useEffect(() => {
    if (!renameParent) return;
    const ancestors: string[] = [];
    let entry: Entry | null = renameParent;
    while (entry && entry.id !== root.id) {
      ancestors.push(entry.id);
      entry = entry.parent;
    }
    if (entry && ancestors.length) setExpanded(previous => new Set([...previous, ...ancestors]));
  }, [renameParent, root.id]);

  const renamingEntry = rename?.entry;
  const { rows, folders } = useMemo(() => {
    const rows: TreeRow[] = [];
    const folders: Entry[] = [];
    const visited = new Set<string>();
    function append(folder: Entry, depth: number) {
      if (visited.has(folder.id)) return;
      visited.add(folder.id);
      folders.push(folder);
      let children = branches.get(folder.id)?.children ?? noChildren;
      if (renamingEntry?.parent?.id === folder.id && !children.some(child => child.id === renamingEntry.id)) {
        children = [...children, renamingEntry];
      }
      let ordered = sorted.get(children);
      if (!ordered) {
        ordered = sortEntries(children.filter(item => showHidden || !item.name.startsWith('.')), sort, ascending);
        sorted.set(children, ordered);
      }
      for (const entry of ordered) {
        rows.push({ entry, depth });
        if (entry.folder && expanded.has(entry.id)) append(entry, depth + 1);
      }
    }
    append(root, 0);
    return { rows, folders };
  }, [root, branches, expanded, renamingEntry, sorted, showHidden, sort, ascending]);

  useEffect(() => {
    requests.current = true;
    return () => { requests.current = false; };
  }, [requests]);

  useEffect(() => {
    if (!open) return;
    for (const folder of folders) {
      if (branches.has(folder.id) || requests.pending.has(folder.id)) continue;
      requests.pending.add(folder.id);
      const finish = (branch: Branch) => {
        if (!requests.current) return;
        setLoaded(previous => {
          const branches = new Map(previous?.requests === requests ? previous.branches : undefined);
          branches.set(folder.id, branch);
          return { requests, branches };
        });
      };
      // Keep the request marked until its result commits, even when the row collapses.
      void listEntries(folder).then(children => finish({ children }), () => finish({ error: true }));
    }
  }, [open, folders, branches, requests]);

  const creationFolder = rows.find(({ entry }) => entry.id === creationFolderId)?.entry;
  const renamingId = renamingEntry?.id;
  const renamingIndex = renamingId ? rows.findIndex(({ entry }) => entry.id === renamingId) : -1;

  function scrollToName(index: number) {
    listRef.current?.scrollToIndex({ index, viewPosition: 0.25, animated: false });
  }

  useLayoutEffect(() => {
    if (!open || renamingIndex < 0) return;
    renameScroll.current.attempts = 0;
    scrollToName(renamingIndex);
    return () => clearTimeout(renameScroll.current.timer);
  }, [open, renamingId, renamingIndex, rowHeight, wrapNames]);

  return (
    <View style={drawer.panel}>
      <View style={drawer.header}>
        <View style={drawer.heading}>
          <Text style={drawer.title}>Files</Text>
          <Text numberOfLines={wrapNames ? undefined : 1} style={drawer.hint}>{creationFolder?.name ?? root.name}</Text>
        </View>
        <IconButton icon={PanelLeftClose} label="Close file drawer" onPress={onClose} />
      </View>
      <FlatList ref={listRef} data={rows} keyExtractor={({ entry }) => entry.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={drawer.content}
        windowSize={7} viewabilityConfig={thumbnailVisibility} onViewableItemsChanged={onViewableItemsChanged}
        getItemLayout={wrapNames ? undefined : (_, index) => ({ index, length: rowHeight, offset: 10 + index * rowHeight })}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          const retry = renameScroll.current;
          if (index !== renamingIndex || retry.attempts >= 4) return;
          retry.attempts += 1;
          listRef.current?.scrollToOffset({ offset: 10 + index * Math.max(averageItemLength, rowHeight), animated: false });
          clearTimeout(retry.timer);
          retry.timer = setTimeout(() => scrollToName(index), 130);
        }}
        ListEmptyComponent={branches.has(root.id) ?
          <Text style={drawer.empty}>{branches.get(root.id)?.error ? 'Folder unavailable. Refresh the folder.' : 'This folder is empty.'}</Text> :
          <ActivityIndicator color={colors.lavender} />}
        renderItem={({ item: { entry, depth } }) => {
          const isExpanded = expanded.has(entry.id);
          const Ch = isExpanded ? ChevronDown : ChevronRight;
          const Icon = entry.folder ? Folder : isImage(entry) ? FileImage : isVideo(entry) ? FileVideo : FileText;
          const editing = rename?.entry.id === entry.id ? rename : undefined;
          const selectedRow = entry.id === selected?.id || entry.id === creationFolder?.id;
          const rowStyle = [drawer.row, wrapNames ? { minHeight: rowHeight } : { height: rowHeight },
            { paddingLeft: 8 + Math.min(depth, 9) * 12 }];
          const rowContent = <>
            {entry.folder ? <Ch size={16} color={colors.muted} /> : <View style={{ width: 16 }} />}
            <View style={drawer.glyph}>
              <FileThumbnail entry={entry} size={25} enabled={open && thumbnails && visibleIds.has(entry.id)}>
                <Icon size={17} color={entry.folder ? colors.gold : colors.lavender} strokeWidth={1.55} />
              </FileThumbnail>
            </View>
            {editing ? <RenameField label="Folder name" name={entry.name} onFinish={editing.onFinish}
              onDraft={editing.onDraft} style={drawer.nameField} /> :
              <Text numberOfLines={wrapNames ? undefined : 1} style={drawer.name}>{entry.name}</Text>}
            {isExpanded && !branches.has(entry.id) && <ActivityIndicator size="small" color={colors.lavender} />}
            {isExpanded && branches.get(entry.id)?.error && <Text style={{ color: colors.danger }}>!</Text>}
          </>;
          if (editing) return <View style={rowStyle}>{rowContent}</View>;
          return (
            <Pressable accessibilityRole="button" accessibilityLabel={entry.name}
              accessibilityState={{ expanded: entry.folder ? isExpanded : undefined, selected: selectedRow }}
              onPress={() => {
                if (!entry.folder) {
                  onOpenFile(entry, entry.parent ? branches.get(entry.parent.id)?.children : undefined);
                  return;
                }
                if (isExpanded && branches.get(entry.id)?.error) {
                  requests.pending.delete(entry.id);
                  setLoaded(previous => {
                    if (!previous || previous.requests !== requests) return previous;
                    const branches = new Map(previous.branches);
                    branches.delete(entry.id);
                    return { requests, branches };
                  });
                }
                setCreationFolderId(isExpanded ? entry.parent?.id : entry.id);
                setExpanded(previous => {
                  const next = new Set(previous);
                  if (next.has(entry.id)) next.delete(entry.id);
                  else next.add(entry.id);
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
          onPress={() => { setExpanded(new Set()); setCreationFolderId(undefined); }} />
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
  row: { gap: 7, borderRadius: 9, flexDirection: 'row', alignItems: 'center', paddingRight: 8, paddingVertical: 4 },
  glyph: { width: 25, height: 25, borderRadius: 5, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, flex: 1 },
  nameField: { fontSize: 15, flex: 1 },
  empty: { color: colors.muted, padding: 15 },
  tools: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
    borderTopWidth: 1, borderColor: colors.line, paddingVertical: 9,
  },
});
