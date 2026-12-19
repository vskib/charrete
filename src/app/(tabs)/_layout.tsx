import { router } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Check, ChevronDown, Compass, FileText, FolderOpen, MapPin, Plus, SlidersHorizontal, Sun } from 'lucide-react-native';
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
        <Text numberOfLines={1} maxFontSizeMultiplier={1.2} className="flex-1 font-sansbold text-xl text-ink">Charrette</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={openSettings} className="min-h-12 flex-row items-center gap-2 rounded-md border border-line bg-card px-3 active:opacity-70">
          <SlidersHorizontal size={16} color={colors.ink} />
          <Text maxFontSizeMultiplier={1.3} className="font-sansmed text-ink">Settings</Text>
        </Pressable>
      </View>
      {project ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Switch project" onPress={() => setOpen(true)} className="min-h-14 flex-row items-center gap-3 border-b border-line py-1 active:opacity-70">
          <FolderOpen size={16} color={colors.ink} />
          <View className="flex-1">
            <Text className="font-sans text-xs text-muted">Current project</Text>
            <Text numberOfLines={1} className="font-sansmed text-ink">{project.name}</Text>
          </View>
          <Text maxFontSizeMultiplier={1.3} className="font-sansmed text-accent">Change</Text>
          <ChevronDown size={16} color={colors.muted} />
        </Pressable>
      ) : null}
      <View className="pt-2">
        {!permissions.notifications ? <Banner text="Notifications are off: you will get no reminders. Tap to fix." onPress={openSettings} /> : null}
        {permissions.notifications && !permissions.exactAlarms ? <Banner text="On-time reminders are off, so they may arrive late. Tap to fix." onPress={openSettings} /> : null}
        {reminderError ? <Banner text={reminderError} onPress={openSettings} /> : null}
        {cloudNotice ? <Banner text={cloudNotice} onPress={openSettings} /> : null}
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 justify-end bg-black/40" onPress={() => setOpen(false)}>
          <View className="w-full self-center rounded-t-xl bg-paper px-4 pt-4" style={{ maxWidth: 640, maxHeight: '70%', paddingBottom: bottom + 16 }}>
            <Text className="mb-2 font-sansbold text-xl text-ink">Choose a project</Text>
            <ScrollView>
            {repo.projects().map((p) => (
              <Pressable
                key={p.id}
                onPress={() => {
                  selectProject(p.id);
                  setOpen(false);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: p.id === project?.id }}
                className="min-h-14 flex-row items-center gap-3 border-b border-line">
                <Text className={`flex-1 font-sansmed ${p.id === project?.id ? 'text-accent' : 'text-ink'}`}>{p.name}</Text>
                {p.id === project?.id ? <Check size={18} color={colors.accent} /> : null}
              </Pressable>
            ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                router.push('/project-form');
              }}
              className="min-h-14 flex-row items-center gap-2">
              <Plus size={18} color={colors.accent} />
              <Text className="font-sansbold text-accent">New project</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const tab = (title: string, Icon: typeof Sun) => ({
  title,
  tabBarIcon: ({ color }: { color: unknown }) => <Icon size={22} color={color as string} />,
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
        tabBarLabelStyle: { fontFamily: 'SpaceGrotesk_500Medium', fontSize: 12 },
        sceneStyle: { backgroundColor: colors.paper },
      }}>
      <Tabs.Screen name="index" options={tab('Projects', FolderOpen)} />
      <Tabs.Screen name="plates" options={tab('Plates', FileText)} />
      <Tabs.Screen name="site" options={tab('Site', MapPin)} />
      <Tabs.Screen name="sun" options={tab('Sun', Sun)} />
    </Tabs>
  );
}
