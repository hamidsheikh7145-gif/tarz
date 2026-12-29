import {
  Bookmark,
  BookOpen,
  Code,
  Compass,
  Cpu,
  Database,
  Download,
  FileCode2,
  FileText,
  Film,
  Flame,
  Globe,
  Hash,
  Headphones,
  Image,
  Layers,
  Link,
  Music,
  Play,
  Scissors,
  Search,
  Sparkles,
  Star,
  Tag,
  Terminal,
  Tv,
  Video,
  Wand2,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export const COMMAND_ICONS: Record<string, LucideIcon> = {
  Globe,
  Film,
  BookOpen,
  Tv,
  Video,
  Sparkles,
  Download,
  Terminal,
  Scissors,
  Link,
  Search,
  Wand2,
  Code,
  FileCode2,
  Database,
  Zap,
  Bookmark,
  Tag,
  Image,
  Layers,
  Star,
  Compass,
  Flame,
  Music,
  Headphones,
  Play,
  FileText,
  Hash,
  Cpu,
}

export const COMMAND_ICON_NAMES = Object.keys(COMMAND_ICONS)

export const COMMAND_COLORS = [
  { id: 'slate', label: 'Slate', hex: '#5D6B82' },
  { id: 'coral', label: 'Coral', hex: '#E56B52' },
  { id: 'sage', label: 'Sage', hex: '#4F8A68' },
  { id: 'sky', label: 'Sky', hex: '#4A82B5' },
  { id: 'amber', label: 'Amber', hex: '#C68535' },
  { id: 'sand', label: 'Sand', hex: '#8F7B64' },
  { id: 'teal', label: 'Teal', hex: '#428A8A' },
  { id: 'ink', label: 'Ink', hex: '#343A4A' },
] as const

export function getCommandIcon(name?: string): LucideIcon {
  if (!name) return Sparkles
  if (name === 'Youtube') return Video
  return COMMAND_ICONS[name] ?? Sparkles
}
