import type { CommuteGroup, GroupScheduleRule } from '../types'

export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'H' },
  { value: 2, label: 'K' },
  { value: 3, label: 'Sze' },
  { value: 4, label: 'Cs' },
  { value: 5, label: 'P' },
  { value: 6, label: 'Szo' },
  { value: 7, label: 'V' },
] as const

export function minutesToTimeValue(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return `${String(hours).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}

export function timeValueToMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value)
  if (!match) {
    return null
  }

  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) {
    return null
  }

  return hours * 60 + minutes
}

export function normalizeGroupSchedules(value: unknown): GroupScheduleRule[] {
  if (!Array.isArray(value)) {
    return []
  }

  return value.flatMap((item, index) => {
    if (typeof item !== 'object' || item === null) {
      return []
    }

    const rule = item as Record<string, unknown>
    const groupId = typeof rule.groupId === 'string' ? rule.groupId : ''
    const startMinutes = rule.startMinutes
    const endMinutes = rule.endMinutes
    const days = Array.isArray(rule.days)
      ? [...new Set(
          rule.days.filter(
            (day): day is number =>
              typeof day === 'number' &&
              Number.isInteger(day) &&
              day >= 1 &&
              day <= 7,
          ),
        )].sort((left, right) => left - right)
      : []

    if (
      !groupId ||
      days.length === 0 ||
      typeof startMinutes !== 'number' ||
      typeof endMinutes !== 'number' ||
      !Number.isInteger(startMinutes) ||
      !Number.isInteger(endMinutes) ||
      startMinutes < 0 ||
      endMinutes > 24 * 60 ||
      startMinutes >= endMinutes
    ) {
      return []
    }

    return [
      {
        id:
          typeof rule.id === 'string' && rule.id
            ? rule.id
            : `schedule-${index}`,
        groupId,
        days,
        startMinutes,
        endMinutes,
      },
    ]
  })
}

export function resolveScheduledGroup(
  groups: CommuteGroup[],
  rules: GroupScheduleRule[],
  timestamp: number,
): { groupId: string | null; key: string } {
  const fallbackId = groups[0]?.id ?? null
  if (groups.length === 0) {
    return { groupId: null, key: 'default:' }
  }

  const date = new Date(timestamp)
  const day = date.getDay() === 0 ? 7 : date.getDay()
  const minutes = date.getHours() * 60 + date.getMinutes()
  const knownGroupIds = new Set(groups.map((group) => group.id))
  const match = rules.find(
    (rule) =>
      knownGroupIds.has(rule.groupId) &&
      rule.days.includes(day) &&
      minutes >= rule.startMinutes &&
      minutes < rule.endMinutes,
  )

  if (!match) {
    return { groupId: fallbackId, key: `default:${fallbackId}` }
  }

  return { groupId: match.groupId, key: `${match.id}:${match.groupId}` }
}
