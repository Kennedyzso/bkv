import type {
  Arrival,
  NearbyStop,
  NightServiceVisibility,
  RouteReference,
} from '../types'

export const NIGHT_SERVICE_VISIBLE_FROM_MINUTES = 22 * 60
export const NIGHT_SERVICE_VISIBLE_UNTIL_MINUTES = 5 * 60

const NIGHT_ROUTE_NAME = /^9\d{2}$/
const NIGHT_ROUTE_ID = /^BKK_9\d{2}0$/

export function isNightServiceRoute(route: RouteReference): boolean {
  const vehicleName = route.style?.vehicleIcon?.name ?? ''
  if (vehicleName.startsWith('night')) {
    return true
  }

  return [route.shortName, route.iconDisplayText, route.style?.icon?.text].some(
    (name) => typeof name === 'string' && NIGHT_ROUTE_NAME.test(name.trim()),
  )
}

export function isNightServiceReference(route: {
  routeId: string
  routeName: string
}): boolean {
  return (
    NIGHT_ROUTE_NAME.test(route.routeName.trim()) ||
    NIGHT_ROUTE_ID.test(route.routeId)
  )
}

export function isNightServiceVisible(
  visibility: NightServiceVisibility,
  timestamp: number,
): boolean {
  if (visibility === 'always') {
    return true
  }

  if (visibility === 'never') {
    return false
  }

  const minutes = getBudapestMinutes(timestamp)
  return (
    minutes >= NIGHT_SERVICE_VISIBLE_FROM_MINUTES ||
    minutes < NIGHT_SERVICE_VISIBLE_UNTIL_MINUTES
  )
}

function getBudapestMinutes(timestamp: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Budapest',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(timestamp))
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0)
  const minute = Number(
    parts.find((part) => part.type === 'minute')?.value ?? 0,
  )

  return (hour === 24 ? 0 : hour) * 60 + minute
}

export function filterNightRoutes<T extends RouteReference>(
  routes: T[],
  showNightService: boolean,
): T[] {
  return showNightService
    ? routes
    : routes.filter((route) => !isNightServiceRoute(route))
}

export function filterNightArrivals<T extends Pick<Arrival, 'routeId' | 'routeName'>>(
  arrivals: T[],
  showNightService: boolean,
): T[] {
  return showNightService
    ? arrivals
    : arrivals.filter((arrival) => !isNightServiceReference(arrival))
}

export function filterNightStops(
  stops: NearbyStop[],
  showNightService: boolean,
): NearbyStop[] {
  if (showNightService) {
    return stops
  }

  return stops.flatMap((stop) => {
    if (stop.routes.length === 0) {
      return [stop]
    }

    const routes = stop.routes.filter((route) => !isNightServiceRoute(route))
    if (routes.length === 0) {
      return []
    }

    return routes.length === stop.routes.length ? [stop] : [{ ...stop, routes }]
  })
}
