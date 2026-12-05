import { type ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';

export default function AppFrame({ children }: { children: ReactNode }) {
  return <View style={styles.root}>{children}</View>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#f7f4ec' } });
