import {
  Briefcase,
  Car,
  Coffee,
  CreditCard,
  Film,
  Gift,
  GraduationCap,
  HeartPulse,
  Home,
  Landmark,
  PiggyBank,
  Plane,
  Repeat,
  ShoppingBag,
  Smartphone,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  getCategoryStyle,
  type CategoryIconKey,
  type CategoryStyle,
} from '../services/visualRegistry';

interface CategoryIconBadgeProps {
  category: string;
  customStyles?: Record<string, CategoryStyle>;
  size?: number;
  iconSize?: number;
  solid?: boolean;
  className?: string;
}

function renderCategoryIcon(icon: CategoryIconKey, size: number) {
  switch (icon) {
    case 'utensils':
      return <Utensils size={size} aria-hidden="true" />;
    case 'shopping-bag':
      return <ShoppingBag size={size} aria-hidden="true" />;
    case 'car':
      return <Car size={size} aria-hidden="true" />;
    case 'home':
      return <Home size={size} aria-hidden="true" />;
    case 'zap':
      return <Zap size={size} aria-hidden="true" />;
    case 'heart-pulse':
      return <HeartPulse size={size} aria-hidden="true" />;
    case 'film':
      return <Film size={size} aria-hidden="true" />;
    case 'plane':
      return <Plane size={size} aria-hidden="true" />;
    case 'graduation-cap':
      return <GraduationCap size={size} aria-hidden="true" />;
    case 'repeat':
      return <Repeat size={size} aria-hidden="true" />;
    case 'wallet':
      return <Wallet size={size} aria-hidden="true" />;
    case 'landmark':
      return <Landmark size={size} aria-hidden="true" />;
    case 'piggy-bank':
      return <PiggyBank size={size} aria-hidden="true" />;
    case 'trending-up':
      return <TrendingUp size={size} aria-hidden="true" />;
    case 'gift':
      return <Gift size={size} aria-hidden="true" />;
    case 'coffee':
      return <Coffee size={size} aria-hidden="true" />;
    case 'smartphone':
      return <Smartphone size={size} aria-hidden="true" />;
    case 'briefcase':
      return <Briefcase size={size} aria-hidden="true" />;
    case 'credit-card':
      return <CreditCard size={size} aria-hidden="true" />;
    case 'tag':
    default:
      return <Tag size={size} aria-hidden="true" />;
  }
}

export function CategoryIconBadge({
  category,
  customStyles,
  size = 36,
  iconSize,
  solid = false,
  className = '',
}: CategoryIconBadgeProps) {
  const style = getCategoryStyle(category, customStyles);
  const resolvedIconSize = iconSize ?? Math.max(14, Math.round(size * 0.48));

  return (
    <span
      className={`cat-icon-badge ${className}`.trim()}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        minWidth: size,
        backgroundColor: solid ? style.color : style.bg,
        color: solid ? '#0b0b0c' : style.color,
      }}
    >
      {renderCategoryIcon(style.icon, resolvedIconSize)}
    </span>
  );
}
