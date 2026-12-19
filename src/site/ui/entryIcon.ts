import { CameraIcon, MicIcon, NotebookPenIcon, PenLineIcon, type LucideIcon } from 'lucide-react-native';
import type { SiteEntryType } from '../../core/models';

export const ENTRY_ICON: Record<SiteEntryType, LucideIcon> = { PHOTO: CameraIcon, VOICE: MicIcon, TEXT: NotebookPenIcon, SKETCH: PenLineIcon };
