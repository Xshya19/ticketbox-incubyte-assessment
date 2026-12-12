import {
  CircleHelp,
  Music2,
  Presentation,
  Shapes,
  Theater,
  Trophy,
  type LucideIcon,
} from 'lucide-react'

/** Category-specific outline icon and existing TicketBox category color. */
const EVENT_CATEGORY_ICONS: Record<
  string,
  { icon: LucideIcon; color: string }
> = {
  concert: { icon: Music2, color: 'text-primary' },
  conference: { icon: Presentation, color: 'text-teal' },
  sports: { icon: Trophy, color: 'text-ink' },
  theatre: { icon: Theater, color: 'text-amber' },
  other: { icon: Shapes, color: 'text-control-edge' },
}

interface EventCategoryIconProps {
  category: string
  size?: number
  className?: string
}

/** Decorative category cue; the adjacent category name remains the label. */
export default function EventCategoryIcon({
  category,
  size = 14,
  className = '',
}: EventCategoryIconProps) {
  const categoryIcon = EVENT_CATEGORY_ICONS[category.trim().toLowerCase()]
  const Icon = categoryIcon?.icon ?? CircleHelp

  return (
    <Icon
      aria-hidden="true"
      focusable="false"
      className={`${categoryIcon?.color ?? 'text-control-edge'} ${className}`.trim()}
      size={size}
      strokeWidth={1.75}
    />
  )
}
