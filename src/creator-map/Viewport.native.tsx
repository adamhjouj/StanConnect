import { useImperativeHandle } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, clamp, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { cameraTiming } from '../ui/nativeMotion';
import { zoomRange, type ViewportProps } from './camera';

export { useSafeAreaInsets as useMapInsets } from 'react-native-safe-area-context';

const [minZoom, maxZoom] = zoomRange;

export function WebViewport({ camera, anchor, world, children }: ViewportProps) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const zoomTarget = useSharedValue<number | null>(null);
  const pinching = useSharedValue(false);
  const lastPinch = useSharedValue(0);
  function interruptCamera() {
    'worklet';
    cancelAnimation(x);
    cancelAnimation(y);
    cancelAnimation(scale);
    zoomTarget.value = null;
  }
  const pan = usePanGesture({
    minDistance: 7,
    onActivate: () => { if (!pinching.value) interruptCamera(); },
    onUpdate: ({ changeX, changeY, numberOfPointers }) => {
      if (pinching.value || numberOfPointers !== 1) return;
      x.value += changeX;
      y.value += changeY;
    },
  });
  const pinch = usePinchGesture({
    onActivate: () => { interruptCamera(); pinching.value = true; },
    onUpdate: ({ scaleChange, focalX, focalY, numberOfPointers }) => {
      if (numberOfPointers !== 2) return;
      const nextScale = clamp(scale.value * scaleChange, minZoom, maxZoom);
      const factor = nextScale / scale.value;
      x.value += (focalX - anchor.x - x.value) * (1 - factor);
      y.value += (focalY - anchor.y - y.value) * (1 - factor);
      scale.value = nextScale;
    },
    onDeactivate: () => { lastPinch.value = Date.now(); },
    onFinalize: () => { pinching.value = false; },
  });
  const gesture = useSimultaneousGestures(pan, pinch);
  const movement = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  useImperativeHandle(camera, () => ({
    reset() {
      zoomTarget.value = 1;
      x.value = withTiming(0, cameraTiming);
      y.value = withTiming(0, cameraTiming);
      scale.value = withTiming(1, cameraTiming);
    },
    zoom(factor) {
      const current = scale.value;
      const next = clamp((zoomTarget.value ?? current) * factor, minZoom, maxZoom);
      if (next === zoomTarget.value) return;
      zoomTarget.value = next;
      x.value = withTiming(x.value * next / current, cameraTiming);
      y.value = withTiming(y.value * next / current, cameraTiming);
      scale.value = withTiming(next, cameraTiming);
    },
    focus(point) {
      const zoom = zoomTarget.value ?? scale.value;
      x.value = withTiming((world.center.x - point.x) * zoom, cameraTiming);
      y.value = withTiming((world.center.y - point.y) * zoom, cameraTiming);
    },
    // A finger lifted from a pinch can also release a React Native press target.
    canSelect: () => !pinching.value && Date.now() - lastPinch.value > 120,
  }), [lastPinch, pinching, scale, world.center.x, world.center.y, x, y, zoomTarget]);

  return <GestureDetector gesture={gesture}>
    <View collapsable={false} style={[StyleSheet.absoluteFill, styles.viewport]}>
      <Animated.View style={[styles.scene, { width: world.width, height: world.height,
        left: anchor.x - world.center.x, top: anchor.y - world.center.y }, movement]}>
        {children}
      </Animated.View>
    </View>
  </GestureDetector>;
}

const styles = StyleSheet.create({
  viewport: { overflow: 'hidden' },
  scene: { position: 'absolute' },
});
