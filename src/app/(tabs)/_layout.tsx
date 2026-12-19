import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { ChevronDown, Compass, FileText, FolderOpen, MapPin, SlidersHorizontal, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../core/app';
import { Banner, colors } from '../../core/ui';

/** Brand, project switcher and warnings: shared by all tabs, because the project organizes them. */
function Header() {
  const { project, repo, selectProject, permissions, reminderError, cloudNotice } = useApp();
  const [open, setOpen] = useState(false);
  const { top, bottom, left, right } = useSafeAreaInsets();
  const openSettings = () => router.push('/settings');
  return (
    <View className="bg-paper" style={{ paddingTop: top + 8, paddingLeft: left + 16, paddingRight: right + 16 }}>
      <View className="flex-row items-center gap-3 border-b border-line pb-2">
        <View className="h-9 w-9 items-center justify-center rounded bg-accent">
          <Compass size={18} color="white" />
        </View>
        <Text className="flex-1 font-sansbold text-xl text-ink">Charrette</Text>
        <Pressable accessibilityLabel="Settings" onPress={openSettings} className="h-12 w-12 items-center justify-center">
          <SlidersHorizontal size={20} color={colors.ink} />
        </Pressable>
      </View>
      {project ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Switch project" onPress={() => setOpen(true)} className="min-h-12 flex-row items-center gap-2 border-b border-line">
          <FolderOpen size={16} color={colors.ink} />
          <Text numberOfLines={1} className="flex-1 font-sansmed text-ink">{project.name}</Text>
          <ChevronDown size={16} color={colors.muted} />
        </Pressable>
      ) : null}
      <View className="pt-2">
        {!permissions.notifications ? <Banner text="Notifications are off: you will get no reminders. Tap to fix." onPress={openSettings} /> : null}
        {permissions.notifications && !permissions.exactAlarms ? <Banner text="Exact alarms are off: reminders may arrive late. Tap to fix." onPress={openSettings} /> : null}
        {reminderError ? <Banner text={reminderError} onPress={openSettings} /> : null}
        {cloudNotice ? <Banner text={cloudNotice} onPress={openSettings} /> : null}
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 justify-end bg-black/40" onPress={() => setOpen(false)}>
          <View className="w-full self-center rounded-t-xl bg-paper px-4 pt-4" style={{ maxWidth: 640, maxHeight: '70%' }}>
            <ScrollView contentContainerStyle={{ paddingBottom: bottom + 32 }}>
            {repo.projects().map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  selectProject(p.id);
                  setOpen(false);
                }}
                className="min-h-12 justify-center border-b border-line">
                <Text className={`font-sansmed ${p.id === project?.id ? 'text-accent' : 'text-ink'}`}>{p.name}</Text>
              </Pressable>
            ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const tab = (title: string, Icon: typeof Sun) => ({
  title,
  tabBarIcon: ({ color }: { color: unknown }) => <Icon size={20} color={color as string} />,
});

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        header: () => <Header />,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
        // The bar has a fixed height, so larger text would be cut off by the navigation bar.
        tabBarAllowFontScaling: false,
        tabBarLabelStyle: { fontFamily: 'SpaceGrotesk_500Medium' },
        sceneStyle: { backgroundColor: colors.paper },
      }}>
      <Tabs.Screen name="index" options={tab('Projects', FolderOpen)} />
      <Tabs.Screen name="plates" options={tab('Plates', FileText)} />
      <Tabs.Screen name="site" options={tab('Site', MapPin)} />
      <Tabs.Screen name="sun" options={tab('Sun', Sun)} />
    </Tabs>
  );
}
