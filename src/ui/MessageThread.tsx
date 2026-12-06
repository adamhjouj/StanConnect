import { useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

export function MessageThread({ children }: { count: number; children: ReactNode }) {
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  return <ScrollView ref={list} accessibilityLabel="Match messages" className="max-h-80" nestedScrollEnabled
    onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}>
    <View className="gap-2">{children}</View>
  </ScrollView>;
}

export function MessageComposer({ children }: { children: ReactNode }) { return <>{children}</>; }
