import {
  Baby,
  Bath,
  Milk,
  Utensils,
  Bandage,
  BriefcaseMedical,
  Citrus,
  Droplet,
  Droplets,
  Eye,
  FlaskConical,
  Heart,
  HeartPulse,
  Leaf,
  Package,
  Pill,
  PillBottle,
  ShieldPlus,
  Smile,
  SprayCan,
  Stethoscope,
  Sun,
  Syringe,
  Tablets,
  Thermometer,
  Virus,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  pill: Pill,
  tablets: Tablets,
  'pill-bottle': PillBottle,
  virus: Virus,
  'shield-plus': ShieldPlus,
  citrus: Citrus,
  sun: Sun,
  'briefcase-medical': BriefcaseMedical,
  syringe: Syringe,
  'spray-can': SprayCan,
  droplet: Droplet,
  droplets: Droplets,
  bandage: Bandage,
  thermometer: Thermometer,
  stethoscope: Stethoscope,
  'heart-pulse': HeartPulse,
  heart: Heart,
  baby: Baby,
  milk: Milk,
  utensils: Utensils,
  bath: Bath,
  eye: Eye,
  leaf: Leaf,
  smile: Smile,
  flask: FlaskConical,
  package: Package,
};

/** Accent colour per icon (most use the brand green). */
const ICON_TONES: Record<string, string> = {
  citrus: '#F59E0B',
  sun: '#F59E0B',
  heart: '#E11D48',
  smile: '#F59E0B',
  'heart-pulse': '#E11D48',
};

export const iconTone = (name?: string) => (name && ICON_TONES[name]) || 'var(--primary)';

export function CategoryIcon({ name, size = 22, toned }: { name?: string; size?: number; toned?: boolean }) {
  const Ic = (name && CATEGORY_ICONS[name]) || Package;
  return <Ic size={size} strokeWidth={1.6} aria-hidden color={toned ? iconTone(name) : undefined} />;
}
