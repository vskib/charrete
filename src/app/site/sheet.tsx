import { ChevronLeftIcon, ChevronRightIcon, Share2Icon } from 'lucide-react-native';
import { File, Paths } from 'expo-file-system';
import { useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useApp } from '../../core/app';
import type { SiteEntry } from '../../core/models';
import { attempt, Button, Heading, Screen, useContentWidth } from '../../core/ui';
import { groupByTag, paginate, type TagGroup } from '../../site/domain/sheet';
import { parseSketch } from '../../site/domain/sketch';
import { SketchView } from '../../site/ui/SketchView';

const PER_PAGE = 8;

function Page({ title, place, groups, number, total, width }: { title: string; place: string | null; groups: TagGroup<SiteEntry>[]; number: number; total: number; width: number }) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const card = (width - 36) / 2;
  const share = () =>
    attempt(async () => {
      const uri = await captureRef(view, { format: 'png', quality: 1, result: 'tmpfile' });
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `Site analysis sheet ${number}` });
    });

  return (
    <View className="mb-6">
      <View ref={view} collapsable={false} className="bg-card p-3" style={{ width }}>
        <Text className="font-mono text-xs uppercase text-muted">
          Site analysis{place ? ` · ${place}` : ''} · {number}/{total}
        </Text>
        <Text className="font-sansbold text-xl text-ink">{title}</Text>
        {groups.map((group) => (
          <View key={group.tag} className="mt-3">
            <Text className="border-b border-accent font-mono text-xs uppercase text-accent">{group.tag}</Text>
            <View className="flex-row flex-wrap gap-3 pt-2">
              {group.entries.map((e) => (
                <View key={e.id} style={{ width: card }}>
                  {e.filePath && e.type !== 'VOICE' ? (
                    <SketchView uri={new File(Paths.document, e.filePath).uri} items={parseSketch(e.sketch)} width={card} />
                  ) : null}
                  <Text className="font-sans text-xs text-ink">{e.note || (e.type === 'VOICE' ? '(voice note)' : '')}</Text>
                  <Text className="font-mono text-muted" style={{ fontSize: 9 }}>
                    {new Date(e.createdAt).toLocaleDateString()}
                    {e.tags.length > 1 ? ` · also ${e.tags.filter((t) => t !== group.tag).join(', ')}` : ''}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
      <Button icon={Share2Icon} label={total > 1 ? `Share sheet ${number} of ${total}` : 'Share sheet'} onPress={share} />
    </View>
  );
}

export default function Sheet() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const { repo, site } = useApp();
  const width = useContentWidth();
  // One sheet at a time is drawn, so many photos are not all in memory together.
  const [index, setIndex] = useState(0);
  const project = repo.project(projectId);
  const pages = paginate(groupByTag(site.entries(projectId)), PER_PAGE);

  if (!project || !pages.length) {
    return (
      <Screen>
        <Heading eyebrow="Site sheet" title="Nothing to show yet" note="Add a site entry first." />
      </Screen>
    );
  }
  const current = Math.min(index, pages.length - 1);
  return (
    <Screen>
      <Page key={current} title={project.name} place={project.locationLabel} groups={pages[current]} number={current + 1} total={pages.length} width={width} />
      {current > 0 ? <Button kind="ghost" icon={ChevronLeftIcon} label="Previous sheet" onPress={() => setIndex(current - 1)} /> : null}
      {current < pages.length - 1 ? <Button kind="ghost" icon={ChevronRightIcon} label="Next sheet" onPress={() => setIndex(current + 1)} /> : null}
    </Screen>
  );
}
