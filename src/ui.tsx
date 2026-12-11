import type { LucideIcon } from 'lucide-react-native';
import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { NativeSheet } from './native-sheet';

export const colors = {
  background: '#1b1b20',
  rail: '#17171c',
  panel: '#24232a',
  raised: '#2b2932',
  line: '#37343e',
  text: '#eae7ef',
  muted: '#aaa6b5',
  lavender: '#c5b3f3',
  selected: '#3b304f',
  gold: '#d8bc86',
  danger: '#f0a7a7',
};

export function IconButton({ icon: Icon, label, onPress, disabled, active, style }: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      onPress={onPress} disabled={disabled}
      style={({ pressed }) => [styles.icon, style, (pressed || active) && styles.highlight, disabled && styles.disabled]}>
      <Icon size={21} strokeWidth={1.65} color={active ? colors.lavender : colors.muted} />
    </Pressable>
  );
}

export function RowAction({ icon: Icon, label, detail, onPress, danger }: {
  icon: LucideIcon;
  label: string;
  detail?: string;
  onPress: () => void;
  danger?: boolean;
}) {
  const tint = danger ? colors.danger : colors.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.highlight]}>
      <Icon size={20} color={danger ? tint : colors.lavender} strokeWidth={1.65} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.actionLabel, { color: tint }]}>{label}</Text>
        {detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
    </Pressable>
  );
}

export function Sheet({ open, title, onClose, onAfterClose, children, tall, wrapTitle }: {
  open: boolean;
  title: string;
  onClose: () => void;
  onAfterClose: () => void;
  children: ReactNode;
  tall?: boolean;
  wrapTitle?: boolean;
}) {
  return (
    <NativeSheet open={open} tall={tall} background={colors.panel} onClose={onClose} onAfterClose={onAfterClose}>
      <View style={styles.sheetContent}>
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} numberOfLines={wrapTitle ? undefined : 1}>{title}</Text>
          <IconButton icon={X} label="Close menu" onPress={onClose} />
        </View>
        <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetScroll}>
          {children}
        </ScrollView>
      </View>
    </NativeSheet>
  );
}

export const styles = StyleSheet.create({
  icon: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  highlight: { backgroundColor: colors.selected },
  disabled: { opacity: 0.4 },
  detail: { color: colors.muted, fontSize: 13, marginTop: 3, lineHeight: 18 },
  group: { backgroundColor: colors.raised, borderRadius: 15, overflow: 'hidden', marginBottom: 12 },
  action: {
    minHeight: 53, paddingVertical: 11, paddingHorizontal: 15, flexDirection: 'row',
    alignItems: 'center', gap: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line,
  },
  actionLabel: { fontSize: 16, color: colors.text },
  sheetContent: { flex: 1, backgroundColor: colors.panel },
  sheetHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingLeft: 24,
  },
  sheetTitle: { fontSize: 21, fontWeight: '700', color: colors.text, flex: 1 },
  sheetScroll: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24 },
  label: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  message: { color: colors.muted, fontSize: 15, lineHeight: 23, paddingHorizontal: 22, paddingVertical: 18 },
  button: {
    minHeight: 48, borderRadius: 12, backgroundColor: colors.selected, paddingHorizontal: 18,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start',
  },
  buttonText: { color: colors.lavender, fontSize: 15, fontWeight: '700' },
});
