import { Copy, EllipsisVertical, Pencil, Scissors, Trash2, X, ClipboardPaste, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, IconButton, styles } from './ui';

export function SelectionToolbar({ count, onCopy, onCut, onDelete, onRename, onMore, moreOpen }: {
  count: number;
  onCopy: () => void;
  onCut: () => void;
  onDelete: () => void;
  onRename: () => void;
  onMore: () => void;
  moreOpen: boolean;
}) {
  const actions: { label: string; icon: LucideIcon; run: () => void; disabled?: boolean }[] = [
    { label: 'Copy', icon: Copy, run: onCopy },
    { label: 'Cut', icon: Scissors, run: onCut },
    { label: 'Delete', icon: Trash2, run: onDelete },
    { label: 'Rename', icon: Pencil, run: onRename, disabled: count !== 1 },
    { label: 'More', icon: EllipsisVertical, run: onMore },
  ];
  return <View style={toolbar.bar}>
    {actions.map(({ label, icon: Icon, run, disabled }) => (
      <Pressable key={label} accessibilityRole="button" accessibilityState={{ disabled, expanded: label === 'More' ? moreOpen : undefined }}
        onPress={run} disabled={disabled}
        style={({ pressed }) => [
          toolbar.button, (pressed || (label === 'More' && moreOpen)) && styles.highlight,
          disabled && styles.disabled,
        ]}>
        <Icon size={20} color={label === 'Delete' ? colors.danger : colors.lavender} strokeWidth={1.65} />
        <Text numberOfLines={1} style={[toolbar.label, label === 'Delete' && { color: colors.danger }]}>{label}</Text>
      </Pressable>
    ))}
  </View>;
}

export function SelectionOverflow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
    <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Dismiss More menu" />
    <View style={toolbar.popover} accessibilityViewIsModal>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>{children}</ScrollView>
    </View>
  </View>;
}

export function PasteBar({ label, onPaste, onClear }: { label: string; onPaste: () => void; onClear: () => void }) {
  return <View style={toolbar.paste}>
    <Pressable style={toolbar.pasteAction} accessibilityRole="button" onPress={onPaste}>
      <ClipboardPaste size={19} color={colors.lavender} />
      <Text style={styles.buttonText}>{label}</Text>
    </Pressable>
    <IconButton icon={X} label="Clear file clipboard" onPress={onClear} />
  </View>;
}

const toolbar = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'stretch', backgroundColor: colors.rail,
    borderTopWidth: 1, borderColor: colors.line, paddingHorizontal: 7, paddingVertical: 6,
  },
  button: { flex: 1, minHeight: 53, justifyContent: 'center', alignItems: 'center', gap: 4, borderRadius: 12 },
  label: { color: colors.text, fontSize: 12, fontWeight: '600' },
  popover: {
    position: 'absolute', right: 10, bottom: 70, maxHeight: '72%', width: 248,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, borderRadius: 15,
    overflow: 'hidden', elevation: 8, boxShadow: '0 4px 18px #0007',
  },
  paste: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12,
    backgroundColor: colors.panel, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  pasteAction: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 48 },
});
