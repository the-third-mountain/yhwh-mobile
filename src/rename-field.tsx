import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, StyleSheet, TextInput, type StyleProp, type TextStyle } from 'react-native';
import type { Entry } from './files';
import { colors } from './ui';

export type InlineRename = {
  entry: Entry;
  onFinish: (value: string) => void;
  onDraft: (value: string) => void;
};
export const namelessRed = '#e67e80';

export function RenameField({ name, onFinish, onDraft, label = 'Name', style }: {
  name: string;
  onFinish: (value: string) => void;
  onDraft: (value: string) => void;
  label?: string;
  style?: StyleProp<TextStyle>;
}) {
  const [value, setValue] = useState(name);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const latest = useRef(name);
  const finished = useRef(false);

  // Fabric's iOS mount-time autoFocus skips the selectTextOnFocus command.
  useEffect(() => {
    if (Platform.OS === 'ios') input.current?.focus();
  }, []);

  function finish(text: string) {
    if (finished.current) return;
    finished.current = true;
    onFinish(text.trim() || name);
  }

  return (
    <TextInput ref={input} accessibilityLabel={label} autoFocus={Platform.OS !== 'ios'} selectTextOnFocus
      autoCapitalize="none" autoCorrect={false} spellCheck={false}
      returnKeyType="done" submitBehavior="blurAndSubmit"
      selectionColor={colors.selected} cursorColor={namelessRed}
      style={[rename.field, style]} value={value}
      onChangeText={text => { latest.current = text; setValue(text); onDraft(text); }}
      onBlur={() => finish(latest.current)}
      onSubmitEditing={event => finish(event.nativeEvent.text)} />
  );
}

const rename = StyleSheet.create({
  field: {
    color: namelessRed, minWidth: 0, borderRadius: 6,
    backgroundColor: colors.panel, paddingHorizontal: 5, paddingVertical: 2,
  },
});
