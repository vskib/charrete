import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, useColorScheme, View } from 'react-native';

/** Same size and place as the system's opening screen (app.json), so one turns into the other. */
const LOGO = 120;

/**
 * The app itself is always light, but the opening screen follows the phone: in dark mode some
 * phones darken a light one by themselves and hide the logo. Colours match app.json.
 */
const LIGHT = { back: '#F6F4EE', name: '#222624', note: '#6B6F6A', line: '#B04125', logo: require('../../../assets/splash-icon.png') };
const DARK = { back: '#222624', name: '#F6F4EE', note: '#B9BBB4', line: '#E0663F', logo: require('../../../assets/splash-icon-dark.png') };

/** The end of the opening screen: the name appears, then it fades. The app loads underneath. */
export function Opening() {
  const [done, setDone] = useState(false);
  const look = useColorScheme() === 'dark' ? DARK : LIGHT;
  const enter = useRef(new Animated.Value(0)).current;
  const leave = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let running: Animated.CompositeAnimation | undefined;
    let gone = false;
    AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((still) => {
      if (gone) return;
      if (still) return setDone(true);
      running = Animated.sequence([
        Animated.timing(enter, { toValue: 1, duration: 450, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.delay(350),
        Animated.timing(leave, { toValue: 0, duration: 250, useNativeDriver: true }),
      ]);
      running.start(() => setDone(true));
    });
    return () => {
      gone = true;
      running?.stop();
    };
  }, [enter, leave]);

  if (done) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: leave, alignItems: 'center', justifyContent: 'center', backgroundColor: look.back }]}>
      <Animated.Image source={look.logo} style={{ width: LOGO, height: LOGO }} />
      {/* Placed below the logo without moving it from the centre. */}
      <View className="absolute inset-x-0 items-center" style={{ top: '50%', paddingTop: LOGO / 2 + 20 }}>
        <Animated.View style={{ opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
          <Text maxFontSizeMultiplier={1.2} style={{ color: look.name }} className="text-center font-sansbold text-3xl">Charrette</Text>
        </Animated.View>
        <Animated.View style={{ width: 160, height: 1, marginVertical: 12, backgroundColor: look.line, transform: [{ scaleX: enter }] }} />
        <Animated.View style={{ opacity: enter }}>
          <Text maxFontSizeMultiplier={1.2} style={{ color: look.note }} className="text-center font-sans">From site visit to final plates</Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}
