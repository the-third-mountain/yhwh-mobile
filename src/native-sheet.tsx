import { BottomSheet, RNHostView } from '@expo/ui';
import type { ReactElement } from 'react';

export type NativeSheetProps = {
  open: boolean;
  tall?: boolean;
  background: string;
  onClose: () => void;
  onAfterClose: () => void;
  children: ReactElement;
};

export function NativeSheet({ open, tall, background, onClose, children }: NativeSheetProps) {
  return (
    <BottomSheet isPresented={open} onDismiss={onClose}
      contentPadding={{ top: 14, bottom: 0, left: 0, right: 0 }}
      containerColor={background} snapPoints={tall ? ['full'] : [{ fraction: 0.66 }, 'full']}>
      <RNHostView>{children}</RNHostView>
    </BottomSheet>
  );
}
