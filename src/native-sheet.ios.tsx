import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { ReduceMotion, SlideInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeSheetProps } from './native-sheet';

const enter = SlideInDown.duration(245).reduceMotion(ReduceMotion.System);

export function NativeSheet({ open, tall, background, onClose, onAfterClose, children }: NativeSheetProps) {
  const { top, bottom } = useSafeAreaInsets();

  // The document picker needs a settled presenting controller. Modal's
  // onDismiss runs after UIKit completes the dismissal.
  return (
    <Modal transparent visible={open} presentationStyle="overFullScreen" animationType="none"
      onRequestClose={onClose} onDismiss={onAfterClose}>
      <View style={[sheet.overlay, { paddingTop: top }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss sheet"
          style={StyleSheet.absoluteFill} onPress={onClose} />
        <Animated.View entering={enter} accessibilityViewIsModal
          style={[sheet.panel, { height: tall ? '100%' : '68%', backgroundColor: background, paddingBottom: bottom }]}>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const sheet = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' },
  panel: { borderTopLeftRadius: 25, borderTopRightRadius: 25, overflow: 'hidden', paddingTop: 9 },
});
