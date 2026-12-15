import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  ChangeEvent,
  CSSProperties,
  FormEvent,
  ReactNode,
} from 'react'
import {
  getArrivalsForConnection,
  getNearbyStops,
  getNearbyStopIds,
  filterRoutesByQuery,
  getRouteName,
  getRouteForStopTime,
  getRouteIdForStopTime,
  getRoutes,
  getStopsForRoute,
  getStopName,
  getStops,
  getTripRouteIdsForStop,
  hasApiKey,
  searchTransit,
} from './lib/bkkApi'
import { BkkApiError } from './lib/bkkApi'
import {
  createId,
  loadState,
  loadPinnedArrivals,
  parseGroups,
  savePinnedArrivals,
  saveState,
  serializeGroups,
} from './lib/storage'
import {
  filterNightArrivals,
  filterNightRoutes,
  filterNightStops,
  isNightServiceReference,
  isNightServiceRoute,
  isNightServiceVisible,
} from './lib/nightService'
import {
  ARRIVALS_LOAD_MORE_STEP,
  ARRIVALS_PER_CONNECTION_OPTIONS,
  getModeColor,
  getModeLabel,
  REFRESH_INTERVAL_OPTIONS,
} from './constants'
import { NearbyStopsMap } from './NearbyStopsMap'
import {
  minutesToTimeValue,
  resolveScheduledGroup,
  timeValueToMinutes,
  WEEKDAY_OPTIONS,
} from './lib/groupSchedule'
import type {
  ArrivalsEntry,
  Arrival,
  BkkResponse,
  CommuteGroup,
  ConnectionDepartures,
  GroupDepartures,
  GroupScheduleRule,
  NavPlacement,
  NearbyStop,
  NightServiceVisibility,
  PinnedArrival,
  RouteReference,
  RouteStopOption,
  RouteStopsResult,
  SavedConnection,
  TransportMode,
} from './types'

type ViewMode = 'all' | 'grouped'
type SettingsTab = 'technical' | 'behavior'
type GroupedSortMode = 'custom' | 'earliest' | 'routeName'
type ModalType = 'group' | 'connection' | null

function getPinnedArrivalExpiryTimestamp(arrival: PinnedArrival): number {
  if (
    arrival.destinationStopName &&
    arrival.destinationTimestamp !== undefined
  ) {
    return arrival.destinationTimestamp
  }

  return arrival.timestamp
}

function isPinnedArrivalActive(
  arrival: PinnedArrival,
  nowSeconds: number,
): boolean {
  return getPinnedArrivalExpiryTimestamp(arrival) > nowSeconds
}

type IconName =
  | 'arrow'
  | 'check'
  | 'chevron'
  | 'clock'
  | 'close'
  | 'download'
  | 'dots'
  | 'eye'
  | 'edit'
  | 'plus'
  | 'refresh'
  | 'search'
  | 'settings'
  | 'spark'
  | 'trash'
  | 'train'
  | 'upload'
  | 'location'
  | 'pin'
  | 'goal'
  | 'swap'
  | 'sort'

function Icon({
  name,
  size = 20,
}: {
  name: IconName
  size?: number
}) {
  const paths: Record<IconName, ReactNode> = {
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
    check: <path d="m5 12 4 4L19 6" />,
    chevron: <path d="m8 10 4 4 4-4" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    close: <path d="m6 6 12 12M18 6 6 18" />,
    download: <path d="M12 4v11m-4-4 4 4 4-4M5 20h14" />,
    dots: (
      <>
        <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
      </>
    ),
    eye: (
      <>
        <path d="M2.5 12s3.5-5 9.5-5 9.5 5 9.5 5-3.5 5-9.5 5-9.5-5-9.5-5Z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    edit: (
      <>
        <path d="m4 16.5-.8 3.8 3.8-.8L18.2 8.3a2.1 2.1 0 0 0-3-3L4 16.5Z" />
        <path d="m13.8 6.2 3 3" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    pin: (
      <path d="M16 9V4h1V2H7v2h1v5c0 1.1-.9 2-2 2v2h5v5l1 1 1-1v-5h5v-2c-1.1 0-2-.9-2-2Z" />
    ),
    location: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21" />
      </>
    ),
    goal: (
      <>
        <circle cx="12" cy="12.5" r="7" />
        <circle cx="12" cy="12.5" r="3.6" />
        <circle cx="12" cy="12.5" r="1" fill="currentColor" stroke="none" />
        <path d="M18.8 5.2 13.2 10.8" />
        <path d="M15.4 4.8h3.8v3.8" />
      </>
    ),
    swap: (
      <>
        <path d="M7 7h12" />
        <path d="m15 3 4 4-4 4" />
        <path d="M17 17H5" />
        <path d="m9 13-4 4 4 4" />
      </>
    ),
    sort: (
      <>
        <path d="M8 7h11" />
        <path d="M8 12h7" />
        <path d="M8 17h3" />
      </>
    ),
    refresh: (
      <>
        <path d="M21 12a9 9 0 0 0-15.3-6.4L3 8" />
        <path d="M3 3v5h5" />
        <path d="M3 12a9 9 0 0 0 15.3 6.4L21 16" />
        <path d="M21 21v-5h-5" />
      </>
    ),
    search: (
      <>
        <circle cx="10.7" cy="10.7" r="6.2" />
        <path d="m16 16 4 4" />
      </>
    ),
    settings: (
      <path
        d="M19.43 12.98c.04-.32.07-.65.07-.98s-.02-.66-.07-.98l2.11-1.65c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.37-.31-.6-.22l-2.49 1c-.52-.4-1.08-.73-1.69-.98L14.5 2.42C14.47 2.18 14.25 2 14 2h-4c-.25 0-.46.18-.5.42L9.12 5.07c-.61.25-1.17.58-1.69.98l-2.49-1c-.23-.08-.48 0-.6.22l-2 3.46c-.13.22-.07.49.12.64l2.11 1.65c-.04.32-.08.65-.08.98s.03.66.08.98l-2.11 1.65c-.19.15-.24.42-.12.64l2 3.46c.12.22.37.31.6.22l2.49-1c.52.4 1.08.73 1.69.98l.38 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.38-2.65c.61-.25 1.17-.58 1.69-.98l2.49 1c.23.08.48 0 .6-.22l2-3.46c.12-.22.07-.49-.12-.64l-2.11-1.65ZM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5Z"
        fill="currentColor"
        fillRule="evenodd"
        stroke="none"
      />
    ),
    spark: (
      <>
        <path d="m12 3 1.2 5.8L19 10l-5.8 1.2L12 17l-1.2-5.8L5 10l5.8-1.2L12 3Z" />
        <path d="m19 16 .5 2.5L22 19l-2.5.5L19 22l-.5-2.5L16 19l2.5-.5L19 16Z" />
      </>
    ),
    trash: (
      <>
        <path d="M4 7h16M10 11v5m4-5v5M6 7l1 13h10l1-13M9 7V4h6v3" />
      </>
    ),
    train: (
      <>
        <rect x="5" y="3.5" width="14" height="14" rx="3" />
        <path d="M8 17.5 6 21m10-3.5 2 3.5M5 12.5h14M8 7.5h.01M16 7.5h.01" />
      </>
    ),
    upload: <path d="M12 20V9m-4 4 4-4 4 4M5 4h14" />,
  }

  return (
    <svg
      aria-hidden="true"
      className="icon"
      fill="none"
      height={size}
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.8"
      viewBox="0 0 24 24"
      width={size}
    >
      {paths[name]}
    </svg>
  )
}

function AppNavButtons({
  variant,
  quickSearchOpen,
  settingsOpen,
  onOpenDepartures,
  onOpenQuickSearch,
  onOpenSettings,
}: {
  variant: 'toolbar' | 'floating'
  quickSearchOpen: boolean
  settingsOpen: boolean
  onOpenDepartures: () => void
  onOpenQuickSearch: () => void
  onOpenSettings: () => void
}) {
  const className = (active: boolean) =>
    `icon-button ${
      variant === 'toolbar' ? 'icon-button-on-dark' : 'app-nav-button'
    } ${active ? 'is-active' : ''}`

  return (
    <>
      <button
        aria-label="Indulások"
        aria-pressed={!quickSearchOpen && !settingsOpen}
        className={className(!quickSearchOpen && !settingsOpen)}
        onClick={onOpenDepartures}
        type="button"
      >
        <Icon name="train" />
      </button>
      <button
        aria-label="Gyors keresés"
        aria-pressed={quickSearchOpen}
        className={className(quickSearchOpen)}
        onClick={onOpenQuickSearch}
        type="button"
      >
        <Icon name="search" />
      </button>
      <button
        aria-label="Beállítások"
        aria-pressed={settingsOpen}
        className={className(settingsOpen)}
        onClick={onOpenSettings}
        type="button"
      >
        <Icon name="settings" />
      </button>
    </>
  )
}

function mapArrivalsForConnection(
  connection: SavedConnection,
  response: BkkResponse<ArrivalsEntry>,
  tripRouteIds: Record<string, string>,
  stopTimeType: 'ARRIVAL' | 'DEPARTURE' = 'DEPARTURE',
  restrictToConnectionRoute = true,
): Arrival[] {
  const entry = response.data?.entry
  const routes = getRoutes(response.data?.references)
  const stop = getStops(response.data?.references).find(
    (candidate) => candidate.id === connection.stopId,
  )
  const serverNow =
    response.currentTime && response.currentTime > 100_000_000_000
      ? response.currentTime / 1000
      : Date.now() / 1000

  return (entry?.stopTimes ?? [])
    .map((stopTime): Arrival | null => {
      const timestamp =
        stopTimeType === 'ARRIVAL'
          ? stopTime.predictedArrivalTime ?? stopTime.arrivalTime
          : stopTime.predictedDepartureTime ?? stopTime.departureTime

      if (!timestamp || timestamp < serverNow - 15) {
        return null
      }

      const identifiedRouteId = getRouteIdForStopTime(stopTime, tripRouteIds)
      if (
        restrictToConnectionRoute &&
        identifiedRouteId &&
        identifiedRouteId !== connection.routeId
      ) {
        return null
      }

      const identifiedRoute = identifiedRouteId
        ? routes.find((route) => route.id === identifiedRouteId)
        : undefined
      const route =
        identifiedRoute ??
        getRouteForStopTime(
          stopTime,
          routes,
          restrictToConnectionRoute ? connection.routeId : '',
          tripRouteIds,
        )

      return {
        id: `${connection.id}-${stopTime.tripId}`,
        connectionId: connection.id,
        tripId: stopTime.tripId,
        routeId: route?.id ?? connection.routeId,
        routeName: route
          ? getRouteName(route)
          : connection.routeName || 'Járat',
        routeType: route?.type ?? connection.routeType,
        routeColor:
          route?.style?.color ?? route?.color ?? connection.routeColor,
        routeTextColor:
          route?.style?.icon?.textColor ??
          route?.textColor ??
          connection.routeTextColor,
        stopId: connection.stopId,
        stopName: stop ? getStopName(stop) : connection.stopName,
        destination:
          stopTime.stopHeadsign ||
          route?.description?.split('|')[1]?.trim() ||
          'Célállomás nélkül',
        timestamp,
        minutes: Math.max(
          0,
          Math.round((timestamp - serverNow) / 60),
        ),
        isRealtime:
          stopTimeType === 'ARRIVAL'
            ? stopTime.predictedArrivalTime !== undefined
            : stopTime.predictedDepartureTime !== undefined,
        uncertain: stopTime.uncertain ?? false,
      }
    })
    .filter((arrival): arrival is Arrival => arrival !== null)
    .sort((a, b) => a.timestamp - b.timestamp)
}

function normalizeStopName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('hu-HU')
}

function reverseConnectionDirection(
  connection: SavedConnection,
  routeStops?: RouteStopsResult,
): SavedConnection {
  if (!connection.destinationStopId) {
    return connection
  }

  const swapped: SavedConnection = {
    ...connection,
    stopId: connection.destinationStopId,
    stopName: connection.destinationStopName ?? connection.destinationStopId,
    stopDirection: undefined,
    destinationStopId: connection.stopId,
    destinationStopName: connection.stopName,
  }

  if (!routeStops) {
    return swapped
  }

  const forwardDirection = routeStops.directions.find((direction) => {
    const stops = routeStops.stops.filter(
      (option) => option.directionId === direction.id,
    )
    const originIndex = stops.findIndex(
      (option) => option.stop.id === connection.stopId,
    )
    const destinationIndex = stops.findIndex(
      (option) => option.stop.id === connection.destinationStopId,
    )
    return originIndex >= 0 && destinationIndex > originIndex
  })
  if (!forwardDirection) {
    return swapped
  }

  const originName = normalizeStopName(connection.stopName)
  const destinationName = normalizeStopName(
    connection.destinationStopName ?? connection.destinationStopId,
  )
  const reverseMatches = routeStops.directions
    .filter((direction) => direction.id !== forwardDirection.id)
    .flatMap((direction) => {
      const stops = routeStops.stops.filter(
        (option) => option.directionId === direction.id,
      )
      const originIndex = stops.findIndex(
        (option) =>
          normalizeStopName(getStopName(option.stop)) === destinationName,
      )
      const destinationIndex = stops.findIndex(
        (option) => normalizeStopName(getStopName(option.stop)) === originName,
      )
      return originIndex >= 0 && destinationIndex > originIndex
        ? [{ direction, origin: stops[originIndex], destination: stops[destinationIndex] }]
        : []
    })
  const reverseMatch =
    reverseMatches.find(
      (match) => normalizeStopName(match.direction.label) === originName,
    ) ?? reverseMatches[0]

  if (!reverseMatch) {
    return swapped
  }

  return {
    ...connection,
    stopId: reverseMatch.origin.stop.id,
    stopName: getStopName(reverseMatch.origin.stop),
    stopDirection:
      reverseMatch.origin.directionLabel || reverseMatch.origin.stop.direction,
    destinationStopId: reverseMatch.destination.stop.id,
    destinationStopName: getStopName(reverseMatch.destination.stop),
  }
}

function createDestinationConnection(
  connection: SavedConnection,
): SavedConnection | undefined {
  if (!connection.destinationStopId) {
    return undefined
  }

  return {
    ...connection,
    id: `${connection.id}-destination`,
    stopId: connection.destinationStopId,
    stopName: connection.destinationStopName ?? connection.destinationStopId,
  }
}

function attachDestinationTimes(
  connection: SavedConnection,
  arrivals: Arrival[],
  destinationArrivals: Arrival[],
): Arrival[] {
  if (!connection.destinationStopId) {
    return arrivals
  }

  const destinationByTripId = new Map(
    destinationArrivals.map((arrival) => [arrival.tripId, arrival]),
  )

  return arrivals.map((arrival) => {
    const destinationArrival = destinationByTripId.get(arrival.tripId)
    return {
      ...arrival,
      destinationStopName:
        connection.destinationStopName ?? connection.destinationStopId,
      destinationTimestamp: destinationArrival?.timestamp,
    }
  })
}

function updatePinnedArrivals(
  pinnedArrivals: PinnedArrival[],
  refreshedGroup: GroupDepartures,
  now: number,
): PinnedArrival[] {
  const nowSeconds = now / 1000

  return pinnedArrivals.flatMap((pinnedArrival) => {
    const connectionResult = refreshedGroup.connections.find(
      (result) => result.connection.id === pinnedArrival.connectionId,
    )
    const liveArrival = connectionResult?.arrivals.find(
      (arrival) => arrival.id === pinnedArrival.id,
    )
    const destinationArrival = connectionResult?.destinationArrivals?.find(
      (arrival) => arrival.tripId === pinnedArrival.tripId,
    )
    const refreshedArrival: PinnedArrival = {
      ...pinnedArrival,
      ...(liveArrival ?? {}),
      destinationStopName: pinnedArrival.destinationStopName,
      destinationTimestamp:
        destinationArrival?.timestamp ?? pinnedArrival.destinationTimestamp,
    }

    if (!isPinnedArrivalActive(refreshedArrival, nowSeconds)) {
      return []
    }

    return [refreshedArrival]
  })
}

function App() {
  const [appState, setAppState] = useState(loadState)
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() => {
    const state = loadState()
    return resolveScheduledGroup(
      state.groups,
      state.settings.groupSchedules,
      Date.now(),
    ).groupId
  })
  const [viewMode, setViewMode] = useState<ViewMode>('all')
  const [modal, setModal] = useState<ModalType>(null)
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null)
  const [editingConnectionId, setEditingConnectionId] = useState<string | null>(
    null,
  )
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [quickSearchOpen, setQuickSearchOpen] = useState(false)
  const [settingsInitialTab, setSettingsInitialTab] =
    useState<SettingsTab>('behavior')
  const [departures, setDepartures] = useState<Record<string, GroupDepartures>>(
    {},
  )
  const [pinnedArrivalsByGroup, setPinnedArrivalsByGroup] =
    useState(loadPinnedArrivals)
  const [additionalArrivalsByGroup, setAdditionalArrivalsByGroup] = useState<
    Record<string, number>
  >({})
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [fetchError, setFetchError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [departureQueryTime, setDepartureQueryTime] = useState<number | null>(
    null,
  )
  const [isPageVisible, setIsPageVisible] = useState(
    () =>
      typeof document === 'undefined' ||
      document.visibilityState === 'visible',
  )
  const refreshInFlight = useRef(new Set<string>())
  const appliedScheduleKey = useRef<string | null>(null)
  const scheduledGroup = resolveScheduledGroup(
    appState.groups,
    appState.settings.groupSchedules,
    now,
  )

  const activeGroup = useMemo(
    () =>
      appState.groups.find((group) => group.id === activeGroupId) ??
      appState.groups[0],
    [activeGroupId, appState.groups],
  )

  useEffect(() => {
    saveState(appState)
  }, [appState])

  useEffect(() => {
    const groupIds = new Set(appState.groups.map((group) => group.id))
    const hasOrphanSchedule = appState.settings.groupSchedules.some(
      (rule) => !groupIds.has(rule.groupId),
    )
    if (!hasOrphanSchedule) {
      return
    }

    setAppState((current) => ({
      ...current,
      settings: {
        ...current.settings,
        groupSchedules: current.settings.groupSchedules.filter((rule) =>
          current.groups.some((group) => group.id === rule.groupId),
        ),
      },
    }))
  }, [appState.groups, appState.settings.groupSchedules])

  useEffect(() => {
    if (appliedScheduleKey.current === scheduledGroup.key) {
      return
    }

    appliedScheduleKey.current = scheduledGroup.key
    setActiveGroupId(scheduledGroup.groupId)
  }, [scheduledGroup.groupId, scheduledGroup.key])

  useEffect(() => {
    const groupStillExists = appState.groups.some(
      (group) => group.id === activeGroupId,
    )
    if (groupStillExists || appState.groups.length === 0) {
      return
    }

    appliedScheduleKey.current = scheduledGroup.key
    setActiveGroupId(scheduledGroup.groupId)
  }, [
    activeGroupId,
    appState.groups,
    scheduledGroup.groupId,
    scheduledGroup.key,
  ])

  useEffect(() => {
    const validConnectionIdsByGroup = new Map(
      appState.groups.map((group) => [
        group.id,
        new Set(group.connections.map((connection) => connection.id)),
      ]),
    )
    const nowSeconds = Date.now() / 1000

    setPinnedArrivalsByGroup((current) => {
      let changed = false
      const next = Object.fromEntries(
        Object.entries(current).flatMap(([groupId, arrivals]) => {
          const validConnectionIds = validConnectionIdsByGroup.get(groupId)
          const filtered = validConnectionIds
            ? arrivals.filter(
                (arrival) =>
                  validConnectionIds.has(arrival.connectionId) &&
                  isPinnedArrivalActive(arrival, nowSeconds),
              )
            : []

          if (!validConnectionIds || filtered.length !== arrivals.length) {
            changed = true
          }

          return filtered.length > 0 ? [[groupId, filtered]] : []
        }),
      )

      return changed ? next : current
    })
  }, [appState.groups])

  useEffect(() => {
    savePinnedArrivals(pinnedArrivalsByGroup)
  }, [pinnedArrivalsByGroup])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsPageVisible(document.visibilityState === 'visible')
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  const refreshAll = useCallback(async () => {
    if (appState.groups.length === 0) {
      return
    }

    const groupToRefresh =
      appState.groups.find((group) => group.id === activeGroupId) ??
      appState.groups[0]
    if (!groupToRefresh || refreshInFlight.current.has(groupToRefresh.id)) {
      return
    }

    if (!hasApiKey(appState.settings.apiKey)) {
      setFetchError('A valós idejű adatokhoz add meg a BKK API-kulcsot.')
      return
    }

    refreshInFlight.current.add(groupToRefresh.id)
    setIsRefreshing(true)
    setFetchError('')
    const queryTime =
      departureQueryTime ?? Math.floor(Date.now() / 1000)
    const queryOptions = {
      time: queryTime,
      minutesBefore: departureQueryTime ? 0 : 1,
      minutesAfter: 90,
    }

    try {
      const refreshedGroups = await Promise.all(
        [groupToRefresh].map(async (group): Promise<GroupDepartures> => {
          const hiddenConnectionIds = new Set(
            group.hiddenConnectionIds ?? [],
          )
          const connectionResults = await Promise.all(
            group.connections
              .filter((connection) => !hiddenConnectionIds.has(connection.id))
              .map(
                async (connection): Promise<ConnectionDepartures> => {
                  try {
                    const destinationConnection =
                      createDestinationConnection(connection)
                    const destinationResponsePromise = destinationConnection
                      ? getArrivalsForConnection(
                          destinationConnection,
                          appState.settings.apiKey,
                          {
                            stopTimeType: 'ARRIVAL',
                            onlyDepartures: false,
                            ...queryOptions,
                          },
                        ).catch(() => undefined)
                      : Promise.resolve(undefined)
                    const [response, tripRouteIds, destinationResponse] =
                      await Promise.all([
                        getArrivalsForConnection(
                          connection,
                          appState.settings.apiKey,
                          queryOptions,
                        ),
                        getTripRouteIdsForStop(
                          connection.stopId,
                          appState.settings.apiKey,
                        ),
                        destinationResponsePromise,
                      ])
                    const destinationArrivals =
                      destinationResponse && destinationConnection
                        ? mapArrivalsForConnection(
                            destinationConnection,
                            destinationResponse,
                            tripRouteIds,
                            'ARRIVAL',
                          )
                        : []
                    const arrivals = attachDestinationTimes(
                      connection,
                      mapArrivalsForConnection(
                        connection,
                        response,
                        tripRouteIds,
                      ),
                      destinationArrivals,
                    )

                    return { connection, arrivals, destinationArrivals }
                  } catch (error) {
                    return {
                      connection,
                      arrivals: [],
                      error: getErrorMessage(error),
                    }
                  }
                },
              ),
          )

          return {
            groupId: group.id,
            updatedAt: Date.now(),
            connections: connectionResults,
            allArrivals: connectionResults
              .flatMap((result) => result.arrivals)
              .sort((a, b) => a.timestamp - b.timestamp),
            error:
              connectionResults.length > 0 &&
              connectionResults.every((result) => result.error)
                ? 'A csoport adatai nem tölthetők be.'
                : undefined,
          }
        }),
      )

      setDepartures((current) => {
        const next = { ...current }
        refreshedGroups.forEach((group) => {
          next[group.groupId] = group
        })
        return next
      })
      setPinnedArrivalsByGroup((current) => {
        const next = { ...current }
        refreshedGroups.forEach((group) => {
          const updated = updatePinnedArrivals(
            current[group.groupId] ?? [],
            group,
            Date.now(),
          )
          if (updated.length > 0) {
            next[group.groupId] = updated
          } else {
            delete next[group.groupId]
          }
        })
        return next
      })
    } catch (error) {
      setFetchError(getErrorMessage(error))
    } finally {
      refreshInFlight.current.delete(groupToRefresh.id)
      setIsRefreshing(refreshInFlight.current.size > 0)
    }
  }, [
    activeGroupId,
    appState.groups,
    appState.settings.apiKey,
    departureQueryTime,
  ])

  useEffect(() => {
    if (
      isPageVisible &&
      appState.groups.length > 0 &&
      hasApiKey(appState.settings.apiKey)
    ) {
      void refreshAll()
    }
  }, [
    appState.groups.length,
    appState.settings.apiKey,
    isPageVisible,
    refreshAll,
  ])

  useEffect(() => {
    if (
      !isPageVisible ||
      appState.groups.length === 0 ||
      !hasApiKey(appState.settings.apiKey)
    ) {
      return
    }

    const timer = window.setInterval(
      () => void refreshAll(),
      appState.settings.refreshInterval * 1000,
    )
    return () => window.clearInterval(timer)
  }, [
    appState.groups.length,
    appState.settings.apiKey,
    appState.settings.refreshInterval,
    isPageVisible,
    refreshAll,
  ])

  function updateSettings(
    settings: Partial<typeof appState.settings>,
  ): void {
    setAppState((current) => ({
      ...current,
      settings: { ...current.settings, ...settings },
    }))
  }

  function exportGroups(): void {
    if (appState.groups.length === 0) {
      return
    }

    const blob = new Blob([serializeGroups(appState.groups)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const date = new Date().toISOString().slice(0, 10)

    link.href = url
    link.download = `bkv-figyelo-csoportok-${date}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  async function importGroups(file: File): Promise<number> {
    const importedGroups = parseGroups(await file.text())

    setAppState((current) => ({
      ...current,
      groups: [...current.groups, ...importedGroups],
    }))
    setActiveGroupId(importedGroups[0].id)

    return importedGroups.length
  }

  function loadMoreArrivals(groupId: string): void {
    setAdditionalArrivalsByGroup((current) => ({
      ...current,
      [groupId]: (current[groupId] ?? 0) + ARRIVALS_LOAD_MORE_STEP,
    }))
  }

  function updateDepartureQueryTime(timestamp: number | null): void {
    setDepartureQueryTime(timestamp)
    setAdditionalArrivalsByGroup({})
  }

  function moveConnection(
    groupId: string,
    connectionId: string,
    direction: 'up' | 'down',
  ): void {
    setAppState((current) => ({
      ...current,
      groups: current.groups.map((group) => {
        if (group.id !== groupId) {
          return group
        }

        const connectionIndex = group.connections.findIndex(
          (connection) => connection.id === connectionId,
        )
        const targetIndex =
          direction === 'up' ? connectionIndex - 1 : connectionIndex + 1

        if (
          connectionIndex < 0 ||
          targetIndex < 0 ||
          targetIndex >= group.connections.length
        ) {
          return group
        }

        const connections = [...group.connections]
        const movedConnection = connections[connectionIndex]
        connections[connectionIndex] = connections[targetIndex]
        connections[targetIndex] = movedConnection

        return { ...group, connections }
      }),
    }))
  }

  function togglePinnedArrival(groupId: string, arrival: Arrival): void {
    setPinnedArrivalsByGroup((current) => {
      const groupPins = current[groupId] ?? []
      const isPinned = groupPins.some((pinned) => pinned.id === arrival.id)

      return {
        ...current,
        [groupId]: isPinned
          ? groupPins.filter((pinned) => pinned.id !== arrival.id)
          : [
              ...groupPins,
              {
                ...arrival,
                pinnedAt: Date.now(),
              },
            ],
      }
    })
  }

  function openGroupModal(groupId: string | null = null): void {
    setEditingGroupId(groupId)
    setModal('group')
  }

  function openConnectionModal(connectionId: string | null = null): void {
    setEditingConnectionId(connectionId)
    setModal('connection')
  }

  function closeConnectionModal(): void {
    setEditingConnectionId(null)
    setModal(null)
  }

  function closeGroupModal(): void {
    setEditingGroupId(null)
    setModal(null)
  }

  function createGroup(name: string): void {
    const group: CommuteGroup = {
      id: createId('group'),
      name: name.trim(),
      connections: [],
    }

    setAppState((current) => ({
      ...current,
      groups: [...current.groups, group],
    }))
    setActiveGroupId(group.id)
    setModal(null)
  }

  function saveGroup(name: string): void {
    const trimmedName = name.trim()
    if (!trimmedName) {
      return
    }

    if (editingGroupId) {
      setAppState((current) => ({
        ...current,
        groups: current.groups.map((group) =>
          group.id === editingGroupId
            ? { ...group, name: trimmedName }
            : group,
        ),
      }))
      closeGroupModal()
      return
    }

    createGroup(trimmedName)
  }

  function saveConnection(connection: SavedConnection): boolean {
    if (!activeGroup) {
      return false
    }

    const isEditing = activeGroup.connections.some(
      (existing) => existing.id === connection.id,
    )
    const hasDuplicate = activeGroup.connections.some(
      (existing) =>
        existing.id !== connection.id &&
        existing.routeId === connection.routeId &&
        existing.stopId === connection.stopId,
    )

    if (hasDuplicate) {
      return false
    }

    setAppState((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === activeGroup.id
          ? {
              ...group,
              connections: isEditing
                ? group.connections.map((existing) =>
                    existing.id === connection.id ? connection : existing,
                  )
                : [...group.connections, connection],
            }
          : group,
      ),
    }))
    if (isEditing) {
      setPinnedArrivalsByGroup((current) => {
        const groupPins = current[activeGroup.id] ?? []
        const remaining = groupPins.filter(
          (pinned) => pinned.connectionId !== connection.id,
        )
        if (remaining.length === groupPins.length) {
          return current
        }

        return {
          ...current,
          [activeGroup.id]: remaining,
        }
      })
    }
    closeConnectionModal()
    return true
  }

  function setConnectionsHidden(
    groupId: string,
    connectionIds: string[],
    hidden: boolean,
  ): void {
    if (connectionIds.length === 0) {
      return
    }

    setAppState((current) => ({
      ...current,
      groups: current.groups.map((group) => {
        if (group.id !== groupId) {
          return group
        }

        const hiddenConnectionIds = new Set(group.hiddenConnectionIds ?? [])
        for (const connectionId of connectionIds) {
          if (hidden) {
            hiddenConnectionIds.add(connectionId)
          } else {
            hiddenConnectionIds.delete(connectionId)
          }
        }

        return {
          ...group,
          hiddenConnectionIds: Array.from(hiddenConnectionIds),
        }
      }),
    }))
  }

  function toggleConnectionVisibility(
    groupId: string,
    connectionId: string,
  ): void {
    const group = appState.groups.find((candidate) => candidate.id === groupId)
    const isHidden = group?.hiddenConnectionIds?.includes(connectionId) ?? false
    setConnectionsHidden(groupId, [connectionId], !isHidden)
  }

  async function reverseGroupDirection(groupId: string): Promise<void> {
    const group = appState.groups.find((candidate) => candidate.id === groupId)
    if (
      !group ||
      !group.connections.some((connection) => connection.destinationStopId)
    ) {
      return
    }

    const reversedConnectionIds = new Set(
      group.connections
        .filter((connection) => connection.destinationStopId)
        .map((connection) => connection.id),
    )
    const routeStopsById = new Map<string, RouteStopsResult | undefined>()
    if (hasApiKey(appState.settings.apiKey)) {
      await Promise.all(
        [...new Set(group.connections.map((connection) => connection.routeId))].map(
          async (routeId) => {
            try {
              routeStopsById.set(
                routeId,
                await getStopsForRoute(routeId, appState.settings.apiKey),
              )
            } catch {
              routeStopsById.set(routeId, undefined)
            }
          },
        ),
      )
    }

    setAppState((current) => ({
      ...current,
      groups: current.groups.map((candidate) =>
        candidate.id === groupId
          ? {
              ...candidate,
              connections: candidate.connections.map((connection) =>
                reverseConnectionDirection(
                  connection,
                  routeStopsById.get(connection.routeId),
                ),
              ),
            }
          : candidate,
      ),
    }))
    setPinnedArrivalsByGroup((current) => {
      const groupPins = current[groupId] ?? []
      const remaining = groupPins.filter(
        (pinned) => !reversedConnectionIds.has(pinned.connectionId),
      )
      if (remaining.length === groupPins.length) {
        return current
      }

      if (remaining.length === 0) {
        const next = { ...current }
        delete next[groupId]
        return next
      }

      return {
        ...current,
        [groupId]: remaining,
      }
    })
  }

  function removeConnection(connectionId: string): void {
    if (!activeGroup) {
      return
    }

    setAppState((current) => ({
      ...current,
      groups: current.groups.map((group) =>
        group.id === activeGroup.id
          ? {
              ...group,
              connections: group.connections.filter(
                (connection) => connection.id !== connectionId,
              ),
              hiddenConnectionIds: group.hiddenConnectionIds?.filter(
                (hiddenId) => hiddenId !== connectionId,
              ),
            }
          : group,
      ),
    }))
  }

  function removeGroup(groupId: string): void {
    const group = appState.groups.find((candidate) => candidate.id === groupId)
    if (!group || !window.confirm(`Törlöd a(z) „${group.name}” csoportot?`)) {
      return
    }

    setAppState((current) => ({
      ...current,
      groups: current.groups.filter((candidate) => candidate.id !== groupId),
      settings: {
        ...current.settings,
        groupSchedules: current.settings.groupSchedules.filter(
          (rule) => rule.groupId !== groupId,
        ),
      },
    }))
    setPinnedArrivalsByGroup((current) => {
      if (!(groupId in current)) {
        return current
      }

      const next = { ...current }
      delete next[groupId]
      return next
    })
    setDepartures((current) => {
      const next = { ...current }
      delete next[groupId]
      return next
    })
    setAdditionalArrivalsByGroup((current) => {
      const next = { ...current }
      delete next[groupId]
      return next
    })
  }

  const activeDepartures = activeGroup
    ? departures[activeGroup.id]
    : undefined
  const isApiKeyMissing = !hasApiKey(appState.settings.apiKey)
  const navPlacements = appState.settings.navPlacements

  function openDepartures(): void {
    setQuickSearchOpen(false)
    setSettingsOpen(false)
  }

  function openQuickSearch(): void {
    setSettingsOpen(false)
    setQuickSearchOpen(true)
  }

  function updateNavPlacements(navPlacements: NavPlacement[]): void {
    if (navPlacements.length === 0) {
      return
    }

    updateSettings({ navPlacements })
  }

  function openSettings(initialTab: SettingsTab = 'behavior'): void {
    setQuickSearchOpen(false)
    setSettingsInitialTab(initialTab)
    setSettingsOpen(true)
  }

  return (
    <div className="app-shell">
      {navPlacements.includes('toolbar') && (
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <img
              alt="BKK"
              className="brand-logo"
              src={`${import.meta.env.BASE_URL}bkk-logo.jpg`}
            />
            <div>
              <div className="brand-name">BKK Figyelő</div>
              <div className="brand-caption">Indulás előtt egy pillantás</div>
            </div>
          </div>
          <div className="topbar-actions">
            <AppNavButtons
              onOpenDepartures={openDepartures}
              onOpenQuickSearch={openQuickSearch}
              onOpenSettings={() => openSettings()}
              quickSearchOpen={quickSearchOpen}
              settingsOpen={settingsOpen}
              variant="toolbar"
            />
          </div>
        </div>
      </header>
      )}

      <main className="main-content">
        {quickSearchOpen ? (
            <QuickSearchView
            apiKey={appState.settings.apiKey}
            arrivalsPerConnection={appState.settings.arrivalsPerConnection}
            onOpenSettings={() => openSettings('technical')}
            nightServiceVisibility={appState.settings.nightServiceVisibility}
          />
        ) : settingsOpen ? (
          <SettingsView
            apiKey={appState.settings.apiKey}
            arrivalsPerConnection={appState.settings.arrivalsPerConnection}
            groups={appState.groups}
            initialTab={settingsInitialTab}
            onApiKeyChange={(apiKey) => updateSettings({ apiKey })}
            onArrivalsPerConnectionChange={(arrivalsPerConnection) =>
              updateSettings({ arrivalsPerConnection })
            }
            onExportGroups={exportGroups}
            onImportGroups={importGroups}
            onRefreshIntervalChange={(refreshInterval) =>
              updateSettings({ refreshInterval })
            }
            onNightServiceVisibilityChange={(nightServiceVisibility) =>
              updateSettings({ nightServiceVisibility })
            }
            onShowTripHeadsignChange={(showTripHeadsign) =>
              updateSettings({ showTripHeadsign })
            }
            onGroupSchedulesChange={(groupSchedules) =>
              updateSettings({ groupSchedules })
            }
            navPlacements={navPlacements}
            onNavPlacementsChange={updateNavPlacements}
            groupSchedules={appState.settings.groupSchedules}
            refreshInterval={appState.settings.refreshInterval}
            nightServiceVisibility={appState.settings.nightServiceVisibility}
            showTripHeadsign={appState.settings.showTripHeadsign}
          />
        ) : isApiKeyMissing ? (
          <ApiKeyGate onOpenSettings={() => openSettings('technical')} />
        ) : (
          <>
            {appState.groups.length > 0 && (
              <GroupTabs
                activeGroupId={activeGroup?.id}
                groups={appState.groups}
                onAdd={() => openGroupModal()}
                onSelect={setActiveGroupId}
              />
            )}

            {fetchError && (
              <div className="notice notice-warning" role="alert">
                <div className="notice-icon">
                  <Icon name="spark" size={17} />
                </div>
                <div>
                  <strong>Az adatok frissítése megakadt</strong>
                  <p>{fetchError}</p>
                </div>
                <button
                  aria-label="Értesítés bezárása"
                  className="notice-close"
                  onClick={() => setFetchError('')}
                  type="button"
                >
                  <Icon name="close" size={17} />
                </button>
              </div>
            )}

            {appState.groups.length === 0 ? (
              <EmptyDashboard onAdd={() => openGroupModal()} />
            ) : activeGroup ? (
              <GroupDashboard
                departures={activeDepartures}
                group={activeGroup}
                arrivalsPerConnection={appState.settings.arrivalsPerConnection}
                additionalArrivals={additionalArrivalsByGroup[activeGroup.id] ?? 0}
                isRefreshing={isRefreshing}
                now={now}
                onAddConnection={() => openConnectionModal()}
                onDeleteConnection={removeConnection}
                onDeleteGroup={() => removeGroup(activeGroup.id)}
                onEditConnection={openConnectionModal}
                onEditGroup={() => openGroupModal(activeGroup.id)}
                onReverseDirection={() => reverseGroupDirection(activeGroup.id)}
                onLoadMoreArrivals={() => loadMoreArrivals(activeGroup.id)}
                onMoveConnection={(connectionId, direction) =>
                  moveConnection(activeGroup.id, connectionId, direction)
                }
                onTogglePin={togglePinnedArrival}
                onToggleConnectionVisibility={toggleConnectionVisibility}
                onSetConnectionsHidden={setConnectionsHidden}
                departureQueryTime={departureQueryTime}
                onDepartureQueryTimeChange={updateDepartureQueryTime}
                pinnedArrivals={pinnedArrivalsByGroup[activeGroup.id] ?? []}
                nightServiceVisibility={appState.settings.nightServiceVisibility}
                showTripHeadsign={appState.settings.showTripHeadsign}
                apiKey={appState.settings.apiKey}
                onViewModeChange={setViewMode}
                viewMode={viewMode}
              />
            ) : null}
          </>
        )}
      </main>

      {(['bottom', 'left', 'right'] as const)
        .filter((placement) => navPlacements.includes(placement))
        .map((placement) => (
          <nav
            aria-label={
              placement === 'bottom'
                ? 'Alsó navigáció'
                : placement === 'left'
                  ? 'Bal oldali navigáció'
                  : 'Jobb oldali navigáció'
            }
            className={`app-nav-floating is-${placement}`}
            key={placement}
          >
            <AppNavButtons
              onOpenDepartures={openDepartures}
              onOpenQuickSearch={openQuickSearch}
              onOpenSettings={() => openSettings()}
              quickSearchOpen={quickSearchOpen}
              settingsOpen={settingsOpen}
              variant="floating"
            />
          </nav>
        ))}

      <footer className="app-footer">
        <span>Adatok: BKK FUTÁR</span>
        <span className="footer-dot" />
        <span>Csak ezen az eszközön tárolva</span>
      </footer>

      {!isApiKeyMissing && modal === 'group' && (
        <GroupModal
          initialName={
            editingGroupId
              ? appState.groups.find((group) => group.id === editingGroupId)
                  ?.name ?? ''
              : ''
          }
          isEditing={editingGroupId !== null}
          onClose={closeGroupModal}
          onSave={saveGroup}
        />
      )}
      {!isApiKeyMissing && modal === 'connection' && (
        <ConnectionModal
          apiKey={appState.settings.apiKey}
          editingConnection={activeGroup?.connections.find(
            (connection) => connection.id === editingConnectionId,
          )}
          existingConnections={activeGroup?.connections ?? []}
          onClose={closeConnectionModal}
          onOpenSettings={() => {
            closeConnectionModal()
            openSettings('technical')
          }}
          onSave={saveConnection}
          nightServiceVisibility={appState.settings.nightServiceVisibility}
        />
      )}
    </div>
  )
}

function GroupTabs({
  groups,
  activeGroupId,
  onSelect,
  onAdd,
}: {
  groups: CommuteGroup[]
  activeGroupId?: string
  onSelect: (groupId: string) => void
  onAdd: () => void
}) {
  return (
    <div className="group-tabs-wrap">
      <div className="group-tabs" role="tablist" aria-label="Csoportok">
        <button
          aria-label="Új csoport"
          className="add-tab"
          onClick={onAdd}
          type="button"
        >
          <Icon name="plus" size={18} />
        </button>
        {groups.map((group) => (
          <button
            aria-selected={group.id === activeGroupId}
            className={`group-tab ${group.id === activeGroupId ? 'is-active' : ''}`}
            key={group.id}
            onClick={() => onSelect(group.id)}
            role="tab"
            type="button"
          >
            <span className="group-tab-name">{group.name}</span>
            <span className="group-tab-count">{group.connections.length}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

function EmptyDashboard({ onAdd }: { onAdd: () => void }) {
  return (
    <section className="empty-dashboard">
      <div className="empty-group-icon">
        <Icon name="train" size={28} />
      </div>
      <p className="eyebrow">Saját indulási táblád</p>
      <h2>Még nincs csoportod</h2>
      <p className="empty-copy">
        Hozz létre egy csoportot, például „Munkába menet”, majd add hozzá a
        használni kívánt járatokat és megállókat.
      </p>
      <button className="primary-button" onClick={onAdd} type="button">
        <Icon name="plus" size={18} />
        Első csoport létrehozása
      </button>
    </section>
  )
}

function ApiKeyGate({ onOpenSettings }: { onOpenSettings: () => void }) {
  return (
    <section className="empty-dashboard api-key-gate">
      <div className="empty-group-icon api-key-gate-icon">
        <Icon name="settings" size={24} />
      </div>
      <p className="eyebrow">BKK FUTÁR kapcsolat</p>
      <h2>Először add meg az API-kulcsot</h2>
      <p className="empty-copy">
        Az alkalmazás használatához szükség van a BKK FUTÁR API-kulcsodra.
        Beállítás nélkül nem lehet csoportot vagy járatot hozzáadni.
      </p>
      <button className="primary-button" onClick={onOpenSettings} type="button">
        <Icon name="settings" size={17} />
        Beállítások megnyitása
        <Icon name="arrow" size={16} />
      </button>
    </section>
  )
}

function getAllArrivalsInWindow(
  connections: ConnectionDepartures[],
  arrivalsPerConnection: number,
): Arrival[] {
  const referenceArrivals = connections.flatMap((result) =>
    result.arrivals.slice(0, arrivalsPerConnection),
  )

  if (referenceArrivals.length === 0) {
    return []
  }

  const firstTimestamp = Math.min(
    ...referenceArrivals.map((arrival) => arrival.timestamp),
  )
  const lastTimestamp = Math.max(
    ...referenceArrivals.map((arrival) => arrival.timestamp),
  )

  return connections
    .flatMap((result) => result.arrivals)
    .filter(
      (arrival) =>
        arrival.timestamp >= firstTimestamp &&
        arrival.timestamp <= lastTimestamp,
    )
    .sort((a, b) => a.timestamp - b.timestamp)
}

function GroupDashboard({
  group,
  departures,
  arrivalsPerConnection,
  additionalArrivals,
  viewMode,
  now,
  isRefreshing,
  onAddConnection,
  onDeleteConnection,
  onDeleteGroup,
  onEditConnection,
  onEditGroup,
  onReverseDirection,
  onLoadMoreArrivals,
  onMoveConnection,
  onTogglePin,
  onToggleConnectionVisibility,
  onSetConnectionsHidden,
  onViewModeChange,
  departureQueryTime,
  onDepartureQueryTimeChange,
  pinnedArrivals,
  nightServiceVisibility,
  showTripHeadsign,
  apiKey,
}: {
  group: CommuteGroup
  departures?: GroupDepartures
  arrivalsPerConnection: number
  additionalArrivals: number
  viewMode: ViewMode
  now: number
  isRefreshing: boolean
  onAddConnection: () => void
  onDeleteConnection: (connectionId: string) => void
  onDeleteGroup: () => void
  onEditConnection: (connectionId: string) => void
  onEditGroup: () => void
  onReverseDirection: () => void | Promise<void>
  onLoadMoreArrivals: () => void
  onMoveConnection: (
    connectionId: string,
    direction: 'up' | 'down',
  ) => void
  onTogglePin: (groupId: string, arrival: Arrival) => void
  onToggleConnectionVisibility: (
    groupId: string,
    connectionId: string,
  ) => void
  onSetConnectionsHidden: (
    groupId: string,
    connectionIds: string[],
    hidden: boolean,
  ) => void
  onViewModeChange: (viewMode: ViewMode) => void
  departureQueryTime: number | null
  onDepartureQueryTimeChange: (timestamp: number | null) => void
  pinnedArrivals: PinnedArrival[]
  nightServiceVisibility: NightServiceVisibility
  showTripHeadsign: boolean
  apiKey: string
}) {
  const hasData = departures !== undefined
  const [reversingDirection, setReversingDirection] = useState(false)
  const canReverseDirection = group.connections.some(
    (connection) => connection.destinationStopId,
  )
  const [groupedSortMode, setGroupedSortMode] =
    useState<GroupedSortMode>('earliest')
  const [nearbyOnly, setNearbyOnly] = useState(false)
  const [nearbyMatch, setNearbyMatch] = useState<{
    ids: Set<string>
    names: Set<string>
  } | null>(null)
  const [nearbyLoading, setNearbyLoading] = useState(false)
  const [nearbyError, setNearbyError] = useState('')
  const [nearbyAutoHiddenIds, setNearbyAutoHiddenIds] = useState<string[]>([])
  const [nearbyGroupId, setNearbyGroupId] = useState(group.id)
  const pendingNearbyRestoreRef = useRef<{
    groupId: string
    ids: string[]
  } | null>(null)
  if (nearbyGroupId !== group.id) {
    pendingNearbyRestoreRef.current = {
      groupId: nearbyGroupId,
      ids: nearbyAutoHiddenIds,
    }
    setNearbyGroupId(group.id)
    setNearbyOnly(false)
    setNearbyMatch(null)
    setNearbyAutoHiddenIds([])
    setNearbyError('')
  }

  useEffect(() => {
    const pending = pendingNearbyRestoreRef.current
    if (!pending) {
      return
    }

    pendingNearbyRestoreRef.current = null
    onSetConnectionsHidden(pending.groupId, pending.ids, false)
  })
  const hiddenConnectionIds = new Set(group.hiddenConnectionIds ?? [])
  const showNightService = isNightServiceVisible(
    nightServiceVisibility,
    departureQueryTime != null ? departureQueryTime * 1000 : now,
  )
  const displayedConnections = group.connections.filter(
    (connection) =>
      showNightService || !isNightServiceReference(connection),
  )
  const nearbyActive = nearbyOnly && nearbyMatch !== null
  const hasNearbyConnection =
    nearbyActive &&
    displayedConnections.some((connection) =>
      matchesNearbyStop(connection, nearbyMatch),
    )
  const activePinnedArrivals = pinnedArrivals
    .filter(
      (arrival) =>
        !hiddenConnectionIds.has(arrival.connectionId) &&
        displayedConnections.some(
          (connection) => connection.id === arrival.connectionId,
        ) &&
        isPinnedArrivalActive(arrival, now / 1000),
    )
    .sort((left, right) => {
      return (
        getPinnedArrivalExpiryTimestamp(left) -
          getPinnedArrivalExpiryTimestamp(right) ||
        left.pinnedAt - right.pinnedAt
      )
    })
  const pinnedArrivalIds = new Set(
    activePinnedArrivals.map((arrival) => arrival.id),
  )
  const departureResultsByConnectionId = new Map(
    (departures?.connections ?? []).map((result) => [
      result.connection.id,
      result,
    ]),
  )
  const visibleDepartures = displayedConnections
    .filter((connection) => !hiddenConnectionIds.has(connection.id))
    .map((connection) => departureResultsByConnectionId.get(connection.id))
    .filter(
      (result): result is ConnectionDepartures => result !== undefined,
    )
  const visibleArrivalsLimit = arrivalsPerConnection + additionalArrivals
  const visibleConnections = visibleDepartures.map((result) => ({
    ...result,
    arrivals: filterNightArrivals(
      result.arrivals,
      showNightService,
    ).slice(0, visibleArrivalsLimit),
  }))
  const visibleAllArrivals = filterNightArrivals(
    getAllArrivalsInWindow(visibleDepartures, visibleArrivalsLimit),
    showNightService,
  ).filter((arrival) => !pinnedArrivalIds.has(arrival.id))
  const hasMoreArrivals =
    visibleDepartures.some(
      (result) => result.arrivals.length > visibleArrivalsLimit,
    ) ?? false

  function restoreNearbySelection(): void {
    onSetConnectionsHidden(group.id, nearbyAutoHiddenIds, false)
    setNearbyAutoHiddenIds([])
    setNearbyOnly(false)
    setNearbyError('')
  }

  function handleConnectionToggle(connectionId: string): void {
    const connection = displayedConnections.find(
      (candidate) => candidate.id === connectionId,
    )
    const isHidden = hiddenConnectionIds.has(connectionId)
    const isFarRoute =
      nearbyActive &&
      connection !== undefined &&
      !matchesNearbyStop(connection, nearbyMatch)

    if (isFarRoute && isHidden) {
      setNearbyOnly(false)
      setNearbyAutoHiddenIds((current) =>
        current.filter((id) => id !== connectionId),
      )
      onSetConnectionsHidden(group.id, [connectionId], false)
      return
    }

    if (nearbyAutoHiddenIds.includes(connectionId)) {
      setNearbyAutoHiddenIds((current) =>
        current.filter((id) => id !== connectionId),
      )
    }
    onToggleConnectionVisibility(group.id, connectionId)
  }

  function applyNearbyMatch(match: {
    ids: Set<string>
    names: Set<string>
  }): void {
    const manuallyHiddenIds = new Set(
      displayedConnections
        .filter(
          (connection) =>
            hiddenConnectionIds.has(connection.id) &&
            !nearbyAutoHiddenIds.includes(connection.id),
        )
        .map((connection) => connection.id),
    )
    const farIds = displayedConnections
      .filter(
        (connection) =>
          !matchesNearbyStop(connection, match) &&
          !manuallyHiddenIds.has(connection.id),
      )
      .map((connection) => connection.id)
    const idsToShow = nearbyAutoHiddenIds.filter((id) => !farIds.includes(id))
    const idsToHide = farIds.filter((id) => !hiddenConnectionIds.has(id))

    onSetConnectionsHidden(group.id, idsToShow, false)
    onSetConnectionsHidden(group.id, idsToHide, true)
    setNearbyAutoHiddenIds(farIds)
    setNearbyMatch(match)
    setNearbyOnly(true)
  }

  async function locateNearbyStops(forceFresh: boolean): Promise<void> {
    if (!hasApiKey(apiKey)) {
      setNearbyError(
        'A kereséshez előbb add meg a BKK API-kulcsot a beállításokban.',
      )
      return
    }

    if (!navigator.geolocation) {
      setNearbyError('Ez a böngésző nem támogatja a helymeghatározást.')
      return
    }

    setNearbyLoading(true)
    setNearbyError('')

    try {
      const position = await requestCurrentPosition(forceFresh ? 0 : 15_000)
      const match = await getNearbyStopIds(
        position.coords.latitude,
        position.coords.longitude,
        apiKey,
      )
      applyNearbyMatch(match)
    } catch (error) {
      if (!nearbyOnly) {
        setNearbyOnly(false)
        setNearbyMatch(null)
      }
      setNearbyError(
        error instanceof Error
          ? error.message
          : 'A közeli megállók lekérése nem sikerült.',
      )
    } finally {
      setNearbyLoading(false)
    }
  }

  async function toggleNearbyStops(): Promise<void> {
    if (nearbyOnly) {
      restoreNearbySelection()
      return
    }

    await locateNearbyStops(false)
  }

  async function refreshNearbyStops(): Promise<void> {
    await locateNearbyStops(true)
  }

  return (
    <section className="group-dashboard">
      <div className="group-heading">
        <div>
          <p className="eyebrow">Aktív csoport</p>
          <div className="group-title-row">
            <h2>{group.name}</h2>
            <button
              aria-label="Csoport nevének szerkesztése"
              className="subtle-icon-button"
              onClick={onEditGroup}
              type="button"
            >
              <Icon name="edit" size={17} />
            </button>
            <button
              aria-label="Csoport törlése"
              className="subtle-icon-button danger-on-hover"
              onClick={onDeleteGroup}
              type="button"
            >
              <Icon name="trash" size={17} />
            </button>
          </div>
          <p className="group-meta">
            {group.connections.length === 0
              ? 'Adj hozzá járatokat és megállókat'
              : displayedConnections.length === 0
                ? 'Az éjszakai járatok rejtve vannak'
                : `${displayedConnections.length} figyelt járat és megálló`}
          </p>
        </div>
        <div className="group-heading-actions">
          {canReverseDirection && (
            <button
              className="add-connection-button"
              disabled={reversingDirection}
              onClick={() => {
                setReversingDirection(true)
                void Promise.resolve(onReverseDirection()).finally(() =>
                  setReversingDirection(false),
                )
              }}
              title="A felszállás és a leszállás helye felcserélődik. Ahol nincs leszállási megálló, az változatlan marad."
              type="button"
            >
              <Icon name="swap" size={17} />
              <span className="stable-button-label">
                <span aria-hidden={reversingDirection || undefined}>
                  Irány megfordítása
                </span>
                <span aria-hidden={!reversingDirection || undefined}>
                  Fordítás…
                </span>
              </span>
            </button>
          )}
          <button className="add-connection-button" onClick={onAddConnection} type="button">
            <Icon name="plus" size={17} />
            <span>Járat hozzáadása</span>
          </button>
        </div>
      </div>

      {group.connections.length === 0 ? (
        <div className="empty-group">
          <div className="empty-group-icon">
            <Icon name="train" size={24} />
          </div>
          <h3>Ez a csoport még üres</h3>
          <p>
            Válassz egy járatot és egy megállót. Ezután mindig látni fogod a
            következő {arrivalsPerConnection} érkezést.
          </p>
          <button className="secondary-button" onClick={onAddConnection} type="button">
            <Icon name="plus" size={17} />
            Járat és megálló hozzáadása
          </button>
        </div>
      ) : displayedConnections.length === 0 ? (
        <div className="empty-group">
          <div className="empty-group-icon">
            <Icon name="clock" size={24} />
          </div>
          <h3>Az éjszakai járatok rejtve vannak</h3>
          <p>
            Ebben a csoportban csak éjszakai járatok vannak. A Beállítások
            megjelenítés lapján újra megjelenítheted őket.
          </p>
        </div>
      ) : (
        <>
          <div className="view-switcher" role="tablist" aria-label="Nézet">
            <button
              aria-selected={viewMode === 'all'}
              className={viewMode === 'all' ? 'is-active' : ''}
              onClick={() => onViewModeChange('all')}
              role="tab"
              type="button"
            >
              <span className="view-switcher-icon">≡</span>
              Összes érkezés
            </button>
            <button
              aria-selected={viewMode === 'grouped'}
              className={viewMode === 'grouped' ? 'is-active' : ''}
              onClick={() => onViewModeChange('grouped')}
              role="tab"
              type="button"
            >
              <span className="view-switcher-icon">▦</span>
              Járatonként
            </button>
          </div>

          <ConnectionVisibilityFilter
            connections={displayedConnections}
            hiddenConnectionIds={hiddenConnectionIds}
            nearbyError={nearbyError}
            nearbyLoading={nearbyLoading}
            nearbyOnly={nearbyOnly}
            onRefreshNearby={() => void refreshNearbyStops()}
            onToggle={handleConnectionToggle}
            onToggleNearby={() => void toggleNearbyStops()}
          />

          <DepartureTimePicker
            now={now}
            onChange={onDepartureQueryTimeChange}
            value={departureQueryTime}
          />

          {viewMode === 'grouped' && (
            <label className="grouped-sort-control" htmlFor="grouped-arrivals-sort">
              <Icon name="sort" size={16} />
              <span>Rendezés</span>
              <span className="grouped-sort-value">
                {groupedSortMode === 'custom'
                  ? 'Saját sorrend'
                  : groupedSortMode === 'routeName'
                    ? 'Járat neve'
                    : 'Legkorábbi'}
              </span>
              <Icon name="chevron" size={15} />
              <select
                id="grouped-arrivals-sort"
                onChange={(event) =>
                  setGroupedSortMode(event.target.value as GroupedSortMode)
                }
                value={groupedSortMode}
              >
                <option value="custom">Saját sorrend</option>
                <option value="earliest">Legkorábbi</option>
                <option value="routeName">Járat neve</option>
              </select>
            </label>
          )}

          {activePinnedArrivals.length > 0 && (
            <PinnedArrivalsView
              arrivals={activePinnedArrivals}
              now={now}
              showTripHeadsign={showTripHeadsign}
              onUnpin={(arrivalId) => {
                const arrival = activePinnedArrivals.find(
                  (candidate) => candidate.id === arrivalId,
                )
                if (arrival) {
                  onTogglePin(group.id, arrival)
                }
              }}
            />
          )}

          {hasData && visibleDepartures.length === 0 ? (
            <div className="no-arrivals">
              <div className="no-arrivals-icon">
                <Icon name={
                  nearbyActive && !hasNearbyConnection
                    ? 'location'
                    : 'eye'
                } size={23} />
              </div>
              <strong>
                {nearbyActive && !hasNearbyConnection
                  ? 'Nincs közeli figyelt megálló'
                  : 'Minden járat el van rejtve'}
              </strong>
              <p>
                {nearbyActive && !hasNearbyConnection
                  ? 'A közeledben egyik mentett megálló sem található. Kapcsold ki a közeli szűrést, ha az összes járatot látni szeretnéd.'
                  : 'A lenyíló listában jelöld be azokat a járatokat, amelyeket látni szeretnél.'}
              </p>
            </div>
          ) : viewMode === 'all' ? (
            visibleAllArrivals.length > 0 ||
            activePinnedArrivals.length === 0 ||
            isRefreshing ||
            !hasData ? (
              <AllArrivalsView
                arrivals={visibleAllArrivals}
                isRefreshing={isRefreshing || !hasData}
                now={now}
                onTogglePin={(arrival) => onTogglePin(group.id, arrival)}
                pinnedArrivalIds={pinnedArrivalIds}
                showTripHeadsign={showTripHeadsign}
              />
            ) : null
          ) : (
            <GroupedArrivalsView
              connections={visibleConnections}
              isRefreshing={isRefreshing || !hasData}
              now={now}
              onDeleteConnection={onDeleteConnection}
              onEditConnection={onEditConnection}
              onMoveConnection={onMoveConnection}
              onTogglePin={(arrival) => onTogglePin(group.id, arrival)}
              pinnedArrivalIds={pinnedArrivalIds}
              sortMode={groupedSortMode}
            />
          )}
          {hasMoreArrivals && (
            <button
              className="load-more-button"
              onClick={onLoadMoreArrivals}
              type="button"
            >
              <Icon name="plus" size={17} />
              További érkezések megjelenítése
            </button>
          )}
        </>
      )}
    </section>
  )
}

function DepartureTimePicker({
  now,
  value,
  onChange,
}: {
  now: number
  value: number | null
  onChange: (timestamp: number | null) => void
}) {
  const isPlanning = value !== null
  const maxPlanningTime = getOneMonthLater(now)
  const minPlanningTimestamp = Math.floor(now / 1000)
  const maxPlanningTimestamp = Math.floor(maxPlanningTime / 1000)
  const committedValue = value === null ? '' : formatDateTimeInput(value * 1000)
  const [draftValue, setDraftValue] = useState(committedValue)
  const [isOpen, setIsOpen] = useState(false)
  const pickerRef = useRef<HTMLDivElement>(null)
  const hasDraftChanges = draftValue !== committedValue

  useEffect(() => {
    setDraftValue(committedValue)
  }, [committedValue])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !pickerRef.current?.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  function commitDraft(): void {
    const timestamp = parseDateTimeInput(draftValue)

    if (timestamp === null) {
      if (draftValue === '') {
        onChange(null)
      }
      return
    }

    if (
      timestamp > minPlanningTimestamp &&
      timestamp <= maxPlanningTimestamp
    ) {
      onChange(timestamp)
    }
  }

  function handleDraftChange(nextValue: string): void {
    if (nextValue === '') {
      setDraftValue('')
      return
    }

    const timestamp = parseDateTimeInput(nextValue)
    if (
      timestamp === null ||
      (timestamp > minPlanningTimestamp &&
        timestamp <= maxPlanningTimestamp)
    ) {
      setDraftValue(nextValue)
    }
  }

  return (
    <div
      className={`departure-time-picker ${isPlanning ? 'is-planning' : ''}`}
      ref={pickerRef}
    >
      <button
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`departure-time-toggle ${isOpen ? 'is-open' : ''}`}
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <Icon name="clock" size={16} />
        <span>{isPlanning ? 'Tervezett indulások' : 'Élő indulások'}</span>
        <span className="departure-time-status">
          {value !== null ? formatPlanningDateTime(value) : 'mostantól'}
        </span>
        <Icon name="chevron" size={15} />
      </button>
      {isOpen && (
        <div
          aria-label="Indulás időpontja"
          className="departure-time-menu"
          role="dialog"
        >
          <label className="departure-time-field">
            <span>Indulás ettől</span>
            <input
              aria-label="Indulások kezdő időpontja"
              autoComplete="off"
              max={formatDateTimeInput(maxPlanningTime)}
              min={formatDateTimeInput(now)}
              onBlur={commitDraft}
              onChange={(event) => handleDraftChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  commitDraft()
                }
              }}
              type="datetime-local"
              value={draftValue}
            />
          </label>
          {(hasDraftChanges || isPlanning) && (
            <div className="departure-time-actions">
              {hasDraftChanges && (
                <button
                  className="departure-time-apply"
                  onClick={commitDraft}
                  type="button"
                >
                  Alkalmaz
                </button>
              )}
              {isPlanning && (
                <button
                  aria-label="Visszaállítás élő indulásokra"
                  className="departure-time-reset"
                  onClick={() => {
                    setDraftValue('')
                    onChange(null)
                  }}
                  type="button"
                >
                  Most
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function PinnedArrivalsView({
  arrivals,
  now,
  onUnpin,
  showTripHeadsign,
}: {
  arrivals: PinnedArrival[]
  now: number
  onUnpin: (arrivalId: string) => void
  showTripHeadsign: boolean
}) {
  return (
    <section className="pinned-arrivals-section">
      <div className="pinned-arrivals-title">
        <Icon name="pin" size={16} />
        <strong>Rögzített járatok</strong>
        <span>{arrivals.length}</span>
      </div>
      <div className="arrival-list">
        {arrivals.map((arrival) => (
          <ArrivalCard
            arrival={arrival}
            isFirst={false}
            isPinned
            showTripHeadsign={showTripHeadsign}
            key={arrival.id}
            now={now}
            onTogglePin={() => onUnpin(arrival.id)}
          />
        ))}
      </div>
    </section>
  )
}

function AllArrivalsView({
  arrivals,
  emptyMessage = 'Az elkövetkező 90 percben nincs találat a figyelt járatokra.',
  heading = 'Legkorábban érkezik',
  now,
  isRefreshing,
  onSelectArrival,
  onTogglePin,
  pinnedArrivalIds,
  showTripHeadsign = false,
}: {
  arrivals: Arrival[]
  emptyMessage?: string
  heading?: string
  now: number
  isRefreshing: boolean
  onSelectArrival?: (arrival: Arrival) => void
  onTogglePin?: (arrival: Arrival) => void
  pinnedArrivalIds?: Set<string>
  showTripHeadsign?: boolean
}) {
  if (isRefreshing && arrivals.length === 0) {
    return <LoadingList />
  }

  if (arrivals.length === 0) {
    return (
      <div className="no-arrivals">
        <div className="no-arrivals-icon">
          <Icon name="clock" size={23} />
        </div>
        <strong>Nincs közelgő érkezés</strong>
        <p>{emptyMessage}</p>
      </div>
    )
  }

  return (
    <div className="arrival-list">
      <div className="list-heading">
        <span>{heading}</span>
        <span>{arrivals.length} találat</span>
      </div>
      {arrivals.map((arrival, index) => (
        <ArrivalCard
          arrival={arrival}
          isFirst={index === 0}
          key={arrival.id}
          now={now}
          onSelect={
            onSelectArrival ? () => onSelectArrival(arrival) : undefined
          }
          onTogglePin={
            onTogglePin ? () => onTogglePin(arrival) : undefined
          }
          isPinned={pinnedArrivalIds?.has(arrival.id) ?? false}
          showTripHeadsign={showTripHeadsign}
        />
      ))}
    </div>
  )
}

function matchesNearbyStop(
  connection: SavedConnection,
  nearby: { ids: Set<string>; names: Set<string> },
): boolean {
  return (
    nearby.ids.has(connection.stopId) ||
    nearby.names.has(connection.stopName.trim().toLocaleLowerCase('hu-HU'))
  )
}

function ConnectionVisibilityFilter({
  connections,
  hiddenConnectionIds,
  nearbyError,
  nearbyLoading,
  nearbyOnly,
  onRefreshNearby,
  onToggle,
  onToggleNearby,
}: {
  connections: SavedConnection[]
  hiddenConnectionIds: Set<string>
  nearbyError: string
  nearbyLoading: boolean
  nearbyOnly: boolean
  onRefreshNearby: () => void
  onToggle: (connectionId: string) => void
  onToggleNearby: () => void
}) {
  const [isOpen, setIsOpen] = useState(false)
  const filterRef = useRef<HTMLDivElement>(null)
  const visibleCount = connections.filter(
    (connection) => !hiddenConnectionIds.has(connection.id),
  ).length
  const hiddenCount = connections.length - visibleCount

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !filterRef.current?.contains(event.target)
      ) {
        setIsOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  return (
    <div className="connection-filter" ref={filterRef}>
      <button
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`connection-filter-toggle ${isOpen ? 'is-open' : ''}`}
        onClick={() => setIsOpen((current) => !current)}
        type="button"
      >
        <Icon name="eye" size={16} />
        <span>Járatok megjelenítése</span>
        <span className="connection-filter-count">
          {visibleCount}/{connections.length}
        </span>
        <Icon name="chevron" size={15} />
      </button>
      {isOpen && (
        <div
          aria-label="Megjelenített járatok"
          className="connection-filter-menu"
          role="group"
        >
          <div className="connection-filter-heading">
            <span>Válaszd ki a listában látható járatokat</span>
            {hiddenCount > 0 && (
              <button
                className="connection-filter-reset"
                onClick={() =>
                  connections
                    .filter((connection) =>
                      hiddenConnectionIds.has(connection.id),
                    )
                    .forEach((connection) => onToggle(connection.id))
                }
                type="button"
              >
                Összes
              </button>
            )}
          </div>
          <div className="connection-filter-nearby-row">
            <label className="connection-filter-option connection-filter-nearby">
              <input
                checked={nearbyOnly}
                disabled={nearbyLoading}
                onChange={onToggleNearby}
                type="checkbox"
              />
              <Icon name="location" size={16} />
              <span className="connection-filter-copy">
                <strong>Csak a közeli megállók</strong>
                <span>
                  {nearbyLoading
                    ? 'Helyzet keresése…'
                    : nearbyError ||
                      'A közeledben lévő figyelt járatok'}
                </span>
              </span>
            </label>
            <button
              aria-label="Helyzet frissítése"
              className={`connection-filter-nearby-refresh ${
                nearbyLoading ? 'is-spinning' : ''
              }`}
              disabled={nearbyLoading}
              onClick={onRefreshNearby}
              title="Helyzet frissítése"
              type="button"
            >
              <Icon name="refresh" size={15} />
            </button>
          </div>
          <div className="connection-filter-options">
            {connections.map((connection) => (
              <label
                className="connection-filter-option"
                key={connection.id}
              >
                <input
                  checked={!hiddenConnectionIds.has(connection.id)}
                  onChange={() => onToggle(connection.id)}
                  type="checkbox"
                />
                <span
                  aria-hidden="true"
                  className="connection-filter-color"
                  style={{
                    backgroundColor: getModeColor(
                      connection.routeType,
                      connection.routeColor,
                    ),
                  }}
                />
                <span className="connection-filter-copy">
                  <strong>{connection.routeName}</strong>
                  <span>
                    {connection.stopName}
                    {connection.stopDirection
                      ? ` · ${connection.stopDirection}`
                      : ''}
                    {connection.destinationStopName
                      ? ` → ${connection.destinationStopName}`
                      : ''}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function GroupedArrivalsView({
  connections,
  now,
  isRefreshing,
  onDeleteConnection,
  onEditConnection,
  onMoveConnection,
  onTogglePin,
  pinnedArrivalIds,
  sortMode,
}: {
  connections: ConnectionDepartures[]
  now: number
  isRefreshing: boolean
  onDeleteConnection: (connectionId: string) => void
  onEditConnection: (connectionId: string) => void
  onMoveConnection: (
    connectionId: string,
    direction: 'up' | 'down',
  ) => void
  onTogglePin?: (arrival: Arrival) => void
  pinnedArrivalIds?: Set<string>
  sortMode: GroupedSortMode
}) {
  if (isRefreshing && connections.length === 0) {
    return <LoadingList />
  }

  const sortedConnections =
    sortMode === 'custom'
      ? connections
      : [...connections].sort((left, right) => {
          if (sortMode === 'routeName') {
            return left.connection.routeName.localeCompare(
              right.connection.routeName,
              'hu',
              { numeric: true, sensitivity: 'base' },
            )
          }

          return (
            (left.arrivals[0]?.timestamp ?? Number.POSITIVE_INFINITY) -
              (right.arrivals[0]?.timestamp ?? Number.POSITIVE_INFINITY) ||
            left.connection.routeName.localeCompare(
              right.connection.routeName,
              'hu',
              {
                numeric: true,
                sensitivity: 'base',
              },
            )
          )
        })

  return (
    <>
      <div className="connection-list">
        {sortedConnections.map((connectionResult, index) => (
          <ConnectionCard
            connectionResult={connectionResult}
            isRefreshing={isRefreshing}
            key={connectionResult.connection.id}
            now={now}
            onDelete={() => onDeleteConnection(connectionResult.connection.id)}
            onEdit={() => onEditConnection(connectionResult.connection.id)}
            onMoveDown={() =>
              onMoveConnection(connectionResult.connection.id, 'down')
            }
            onMoveUp={() =>
              onMoveConnection(connectionResult.connection.id, 'up')
            }
            onTogglePin={onTogglePin}
            pinnedArrivalIds={pinnedArrivalIds}
            canMoveDown={index < sortedConnections.length - 1}
            canMoveUp={index > 0}
            showReorderControls={sortMode === 'custom'}
          />
        ))}
      </div>
    </>
  )
}

function ConnectionCard({
  connectionResult,
  now,
  isRefreshing,
  onDelete,
  onEdit,
  onMoveDown,
  onMoveUp,
  onTogglePin,
  pinnedArrivalIds,
  canMoveDown,
  canMoveUp,
  showReorderControls,
}: {
  connectionResult: ConnectionDepartures
  now: number
  isRefreshing: boolean
  onDelete: () => void
  onEdit: () => void
  onMoveDown: () => void
  onMoveUp: () => void
  onTogglePin?: (arrival: Arrival) => void
  pinnedArrivalIds?: Set<string>
  canMoveDown: boolean
  canMoveUp: boolean
  showReorderControls: boolean
}) {
  const { connection, arrivals, error } = connectionResult
  const color = getModeColor(connection.routeType, connection.routeColor)
  const direction = connection.stopDirection || arrivals[0]?.destination

  return (
    <article className="connection-card">
      <div className="connection-card-heading">
        <div className="connection-identity">
          <RouteBadge
            color={color}
            name={connection.routeName}
            textColor={connection.routeTextColor}
            type={connection.routeType}
          />
          <div>
            <p>
              {connection.stopName}
              {connection.destinationStopName
                ? ` → ${connection.destinationStopName}`
                : ''}
            </p>
          </div>
        </div>
        <div className="connection-card-actions">
          {showReorderControls && (
            <div className="connection-reorder-actions">
              <button
                aria-label={`${connection.routeName} előrébb mozgatása`}
                className="subtle-icon-button reorder-button"
                disabled={!canMoveUp}
                onClick={onMoveUp}
                title="Előrébb"
                type="button"
              >
                <Icon name="chevron" size={16} />
              </button>
              <button
                aria-label={`${connection.routeName} hátrébb mozgatása`}
                className="subtle-icon-button reorder-button"
                disabled={!canMoveDown}
                onClick={onMoveDown}
                title="Hátrébb"
                type="button"
              >
                <Icon name="chevron" size={16} />
              </button>
            </div>
          )}
          <button
            aria-label={`${connection.routeName} módosítása`}
            className="subtle-icon-button"
            onClick={onEdit}
            type="button"
          >
            <Icon name="edit" size={16} />
          </button>
          <button
            aria-label={`${connection.routeName} törlése`}
            className="subtle-icon-button danger-on-hover"
            onClick={() => {
              if (window.confirm('Törlöd ezt a figyelt járatot?')) {
                onDelete()
              }
            }}
            type="button"
          >
            <Icon name="trash" size={16} />
          </button>
        </div>
      </div>
      {direction && (
        <div className="direction-label">
          <Icon name="arrow" size={14} />
          {direction}
        </div>
      )}
      {error ? (
        <div className="connection-error">
          <span>{error}</span>
          <span>Frissítsd újra később.</span>
        </div>
      ) : isRefreshing && arrivals.length === 0 ? (
        <div className="mini-loading">
          <span />
          <span />
          <span />
        </div>
      ) : arrivals.length === 0 ? (
        <div className="connection-empty">Nincs közelgő indulás</div>
      ) : (
        <div
          className={`mini-arrivals ${
            connection.destinationStopName ? 'has-destination' : ''
          } ${onTogglePin ? 'has-pin' : ''}`}
        >
          <div className="mini-arrivals-heading">
            <div
              className={`mini-arrival-schedule ${
                connection.destinationStopName ? 'has-destination' : ''
              }`}
            >
              <span>Indulás</span>
              {connection.destinationStopName && <span>Érkezés</span>}
            </div>
          </div>
          {arrivals.map((arrival) => (
            <MiniArrival
              arrival={arrival}
              isPinned={pinnedArrivalIds?.has(arrival.id) ?? false}
              key={arrival.id}
              now={now}
              onTogglePin={
                onTogglePin ? () => onTogglePin(arrival) : undefined
              }
            />
          ))}
        </div>
      )}
    </article>
  )
}

function ArrivalCard({
  arrival,
  now,
  isFirst,
  isPinned = false,
  onSelect,
  onTogglePin,
  showTripHeadsign = false,
}: {
  arrival: Arrival
  now: number
  isFirst: boolean
  isPinned?: boolean
  onSelect?: () => void
  onTogglePin?: () => void
  showTripHeadsign?: boolean
}) {
  const color = getModeColor(arrival.routeType, arrival.routeColor)
  const hasDeparted = arrival.timestamp <= now / 1000
  const title = arrival.destinationStopName || arrival.destination
  const headsign =
    showTripHeadsign &&
    arrival.destination !== 'Célállomás nélkül' &&
    arrival.destination !== title
      ? arrival.destination
      : undefined

  return (
    <article
      className={`arrival-card ${isFirst ? 'is-first' : ''} ${
        onSelect ? 'is-selectable' : ''
      }`}
      onClick={onSelect}
      onKeyDown={
        onSelect
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onSelect()
              }
            }
          : undefined
      }
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
    >
      <div className="arrival-route-column">
        <RouteBadge
          color={color}
          name={arrival.routeName}
          textColor={arrival.routeTextColor}
          type={arrival.routeType}
        />
        {onTogglePin && (
          <button
            aria-label={
              isPinned
                ? `${arrival.routeName} rögzítésének feloldása`
                : `${arrival.routeName} rögzítése`
            }
            aria-pressed={isPinned}
            className={`arrival-pin-button ${
              isPinned ? 'is-pinned' : ''
            }`}
            onClick={onTogglePin}
            title={isPinned ? 'Rögzítés feloldása' : 'Járat rögzítése'}
            type="button"
          >
            <Icon name="pin" size={16} />
          </button>
        )}
      </div>
      <div className="arrival-details">
        <strong>{title}</strong>
        <span>{arrival.stopName}</span>
        {headsign && <span>Végállomás: {headsign}</span>}
        {arrival.destinationStopName && (
            <span className="arrival-alighting">
              {(arrival.destinationTimestamp
                ? formatDestinationArrival(
                    arrival.destinationTimestamp,
                    now,
                  ).split(' · ')
                : ['nincs adat']
              ).map((part, index) => (
                <Fragment key={`${index}-${part}`}>
                  {index > 0 && ' '}
                  <span className="arrival-alighting-part">
                    {index === 0 && (
                      <>
                        <span className="visually-hidden">Leszállás: </span>
                        <Icon name="goal" size={13} />
                      </>
                    )}
                    {index > 0 ? `· ${part}` : part}
                  </span>
                </Fragment>
              ))}
            </span>
          )}
      </div>
      {!(isPinned && hasDeparted) && (
        <TimeDisplay arrival={arrival} now={now} showStatus />
      )}
    </article>
  )
}

function MiniArrival({
  arrival,
  now,
  isPinned = false,
  onTogglePin,
}: {
  arrival: Arrival
  now: number
  isPinned?: boolean
  onTogglePin?: () => void
}) {
  return (
    <div
      className={`mini-arrival ${
        onTogglePin ? 'has-pin' : ''
      }`}
    >
      <div
        className={`mini-arrival-schedule ${
          arrival.destinationStopName ? 'has-destination' : ''
        }`}
      >
        <MiniScheduleTime
          isRealtime={arrival.isRealtime}
          now={now}
          showStatus
          timestamp={arrival.timestamp}
        />
        {arrival.destinationStopName && (
          <MiniScheduleTime
            now={now}
            timestamp={arrival.destinationTimestamp}
          />
        )}
      </div>
      {onTogglePin && (
        <button
          aria-label={
            isPinned
              ? `${arrival.routeName} rögzítésének feloldása`
              : `${arrival.routeName} rögzítése`
          }
          aria-pressed={isPinned}
          className={`arrival-pin-button ${
            isPinned ? 'is-pinned' : ''
          }`}
          onClick={onTogglePin}
          title={isPinned ? 'Rögzítés feloldása' : 'Járat rögzítése'}
          type="button"
        >
          <Icon name="pin" size={15} />
        </button>
      )}
    </div>
  )
}

function MiniScheduleTime({
  timestamp,
  now,
  isRealtime = false,
  showStatus = false,
}: {
  timestamp?: number
  now: number
  isRealtime?: boolean
  showStatus?: boolean
}) {
  const minutes =
    timestamp === undefined
      ? undefined
      : Math.max(0, Math.round((timestamp - now / 1000) / 60))

  return (
    <div className="mini-arrival-time">
      <span className="mini-arrival-time-value">
        {showStatus && (
          <span
            aria-label={isRealtime ? 'Valós idejű adat' : 'Menetrend szerint'}
            className={`mini-arrival-status-dot ${
              isRealtime ? 'is-realtime' : 'is-scheduled'
            }`}
            title={isRealtime ? 'Valós idejű adat' : 'Menetrend szerint'}
          />
        )}
        {timestamp === undefined || minutes === undefined ? (
          <strong className="is-unavailable">Nincs adat</strong>
        ) : (
          <strong>{formatRelativeMinutes(minutes, true)}</strong>
        )}
      </span>
      {timestamp !== undefined && minutes !== undefined && (
        <span>{formatTime(timestamp)}</span>
      )}
    </div>
  )
}

function TimeDisplay({
  arrival,
  now,
  compact = false,
  label,
  showStatus = false,
}: {
  arrival: Arrival
  now: number
  compact?: boolean
  label?: string
  showStatus?: boolean
}) {
  const minutes = Math.max(
    0,
    Math.round((arrival.timestamp - now / 1000) / 60),
  )

  return (
    <div className={`time-display ${compact ? 'is-compact' : ''}`}>
      {label && <span className="time-display-label">{label}</span>}
      <strong>
        {showStatus && <ArrivalStatusDot arrival={arrival} />}
        {formatRelativeMinutes(minutes, compact)}
      </strong>
      <span>{formatTime(arrival.timestamp)}</span>
    </div>
  )
}

function ArrivalStatusDot({ arrival }: { arrival: Arrival }) {
  const label = arrival.uncertain
    ? arrival.isRealtime
      ? 'Valós idejű adat, bizonytalan'
      : 'Menetrend szerint, bizonytalan'
    : arrival.isRealtime
      ? 'Valós idejű adat'
      : 'Menetrend szerint'

  return (
    <span
      aria-label={label}
      className={`arrival-status-dot ${
        arrival.isRealtime ? 'is-realtime' : ''
      }`}
      role="img"
      title={label}
    />
  )
}

function formatDestinationArrival(
  timestamp: number,
  now: number,
  compact = false,
): string {
  const minutes = Math.max(
    0,
    Math.round((timestamp - now / 1000) / 60),
  )
  return `${formatRelativeMinutes(minutes, compact)} · ${formatTime(timestamp)}`
}

function formatRelativeMinutes(minutes: number, compact = false): string {
  if (minutes === 0) {
    return 'Most'
  }

  if (minutes < 60) {
    return `${minutes} perc`
  }

  const totalHours = Math.floor(minutes / 60)
  const days = Math.floor(totalHours / 24)
  const hours = totalHours % 24

  if (days > 0) {
    return compact
      ? `${days} nap`
      : `${days} nap${hours > 0 ? ` ${hours} óra` : ''}`
  }

  if (compact) {
    return `${totalHours} óra`
  }

  const remainingMinutes = minutes % 60
  return `${totalHours} óra${
    remainingMinutes > 0 ? ` ${remainingMinutes} perc` : ''
  }`
}

function RouteBadge({
  name,
  type,
  color,
  textColor,
}: {
  name: string
  type: TransportMode
  color: string
  textColor?: string
}) {
  const style = {
    '--route-color': color,
    '--route-text-color': textColor?.startsWith('#')
      ? textColor
      : textColor
        ? `#${textColor}`
        : '#ffffff',
  } as CSSProperties

  return (
    <div className="route-badge" style={style}>
      <span className="route-badge-icon">
        {type === 'TRAM' ? 'V' : type === 'SUBWAY' ? 'M' : type === 'TROLLEYBUS' ? 'TB' : 'B'}
      </span>
      <span>{name}</span>
    </div>
  )
}

function LoadingList() {
  return (
    <div className="loading-list" aria-label="Betöltés">
      {[1, 2, 3].map((item) => (
        <div className="loading-card" key={item}>
          <span className="loading-badge" />
          <span className="loading-lines">
            <i />
            <i />
            <i />
          </span>
          <span className="loading-time" />
        </div>
      ))}
    </div>
  )
}

function GroupModal({
  initialName,
  isEditing,
  onClose,
  onSave,
}: {
  initialName: string
  isEditing: boolean
  onClose: () => void
  onSave: (name: string) => void
}) {
  const [name, setName] = useState(initialName)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (name.trim()) {
      onSave(name.trim())
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={isEditing ? 'Csoport átnevezése' : 'Új csoport'}
    >
      <form autoComplete="off" className="modal-form" onSubmit={submit}>
        <p className="modal-intro">
          {isEditing
            ? 'Módosítsd a csoport nevét.'
            : 'Csoportosítsd azokat a járatokat, amelyeket ugyanazon az úton használsz.'}
        </p>
        <label className="field-label" htmlFor="group-label">
          Csoport neve
        </label>
        <input
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="sentences"
          className="text-input"
          id="group-label"
          name="group-label"
          onChange={(event) => setName(event.target.value)}
          placeholder="Például: Munkába menet"
          spellCheck={false}
          value={name}
        />
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose} type="button">
            Mégse
          </button>
          <button className="primary-button" disabled={!name.trim()} type="submit">
            {isEditing ? 'Mentés' : 'Létrehozás'}
            <Icon name="arrow" size={16} />
          </button>
        </div>
      </form>
    </Modal>
  )
}

function ConnectionModal({
  apiKey,
  editingConnection,
  existingConnections,
  onClose,
  onOpenSettings,
  onSave,
  nightServiceVisibility,
}: {
  apiKey: string
  editingConnection?: SavedConnection
  existingConnections: SavedConnection[]
  onClose: () => void
  onOpenSettings: () => void
  onSave: (connection: SavedConnection) => boolean
  nightServiceVisibility: NightServiceVisibility
}) {
  const isEditing = editingConnection !== undefined
  const showNightService = isNightServiceVisible(
    nightServiceVisibility,
    Date.now(),
  )
  const [routeQuery, setRouteQuery] = useState(
    editingConnection?.routeName ?? '',
  )
  const [routeResults, setRouteResults] = useState<RouteReference[]>([])
  const [routeStops, setRouteStops] = useState<RouteStopsResult>()
  const [selectedDirectionId, setSelectedDirectionId] = useState('')
  const [selectedRoute, setSelectedRoute] = useState<RouteReference | undefined>(
    () =>
      editingConnection
        ? {
            id: editingConnection.routeId,
            shortName: editingConnection.routeName,
            type: editingConnection.routeType,
            color: editingConnection.routeColor,
            textColor: editingConnection.routeTextColor,
          }
        : undefined,
  )
  const [selectedStop, setSelectedStop] = useState<RouteStopOption>()
  const [selectedDestinationStop, setSelectedDestinationStop] =
    useState<RouteStopOption>()
  const [searching, setSearching] = useState(false)
  const [loadingStops, setLoadingStops] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!selectedRoute || !hasApiKey(apiKey)) {
      setRouteStops(undefined)
      setSelectedDirectionId('')
      setSelectedStop(undefined)
      setSelectedDestinationStop(undefined)
      setLoadingStops(false)
      return
    }

    let cancelled = false
    setRouteStops(undefined)
    setSelectedDirectionId('')
    setSelectedStop(undefined)
    setSelectedDestinationStop(undefined)
    setLoadingStops(true)
    setError('')
    const shouldRestoreEditingSelection =
      editingConnection !== undefined &&
      selectedRoute.id === editingConnection.routeId

    void getStopsForRoute(selectedRoute.id, apiKey)
      .then((result) => {
        if (!cancelled) {
          setRouteStops(result)
          if (shouldRestoreEditingSelection && editingConnection) {
            const matchingStop = result.stops.find(
              (option) => option.stop.id === editingConnection.stopId,
            )
            const matchingDirection = result.directions.find(
              (direction) =>
                direction.id === matchingStop?.directionId ||
                direction.label === editingConnection.stopDirection,
            )
            const directionId =
              matchingStop?.directionId ?? matchingDirection?.id ?? ''
            const directionStops = result.stops.filter(
              (option) => option.directionId === directionId,
            )
            const originIndex = directionStops.findIndex(
              (option) => option.stop.id === editingConnection.stopId,
            )
            const matchingDestinationStop = directionStops.find(
              (option) =>
                option.stop.id === editingConnection.destinationStopId,
            )

            setSelectedDirectionId(directionId)
            setSelectedStop(
              result.stops.find(
                (option) =>
                  option.stop.id === editingConnection.stopId &&
                  option.directionId === directionId,
              ) ?? matchingStop,
            )
            setSelectedDestinationStop(
              originIndex >= 0 &&
                matchingDestinationStop !== undefined &&
                directionStops.indexOf(matchingDestinationStop) > originIndex
                ? matchingDestinationStop
                : undefined,
            )
          }
          if (result.directions.length === 0 || result.stops.length === 0) {
            setError('Ehhez a járathoz nem sikerült megállókat betölteni.')
          }
        }
      })
      .catch((routeError) => {
        if (!cancelled) {
          setError(getErrorMessage(routeError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingStops(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [apiKey, editingConnection, selectedRoute])

  const selectedDirectionStops = useMemo(
    () =>
      routeStops?.stops.filter(
        (option) => option.directionId === selectedDirectionId,
      ) ?? [],
    [routeStops, selectedDirectionId],
  )
  const destinationStopOptions = useMemo(() => {
    if (!selectedStop) {
      return []
    }

    const originIndex = selectedDirectionStops.findIndex(
      (option) => option.stop.id === selectedStop.stop.id,
    )
    return originIndex >= 0 ? selectedDirectionStops.slice(originIndex + 1) : []
  }, [selectedDirectionStops, selectedStop])

  async function search(query: string) {
    if (!query.trim()) {
      return
    }

    if (!hasApiKey(apiKey)) {
      setError('A kereséshez előbb add meg a BKK API-kulcsot a beállításokban.')
      return
    }

    setSearching(true)
    setError('')
    try {
      const response = await searchTransit(query, apiKey)
      setRouteResults(
        filterRoutesByQuery(
          getRoutes(response.data?.references),
          query,
        ),
      )
    } catch (searchError) {
      setError(getErrorMessage(searchError))
    } finally {
      setSearching(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedRoute || !selectedStop) {
      setError('Válassz ki egy járatot és egy megállót is.')
      return
    }

    const connection: SavedConnection = {
      id: editingConnection?.id ?? createId('connection'),
      routeId: selectedRoute.id,
      routeName: getRouteName(selectedRoute),
      routeType: selectedRoute.type ?? 'BUS',
      routeColor: selectedRoute.style?.color ?? selectedRoute.color,
      routeTextColor:
        selectedRoute.style?.icon?.textColor ?? selectedRoute.textColor,
      stopId: selectedStop.stop.id,
      stopName: getStopName(selectedStop.stop),
      stopDirection:
        selectedStop.directionLabel || selectedStop.stop.direction,
      destinationStopId: selectedDestinationStop?.stop.id,
      destinationStopName: selectedDestinationStop
        ? getStopName(selectedDestinationStop.stop)
        : undefined,
    }

    if (
      existingConnections.some(
        (existing) =>
          existing.id !== connection.id &&
          existing.routeId === connection.routeId &&
          existing.stopId === connection.stopId,
      )
    ) {
      setError('Ez a járat és megálló már szerepel ebben a csoportban.')
      return
    }

    if (onSave(connection)) {
      onClose()
    } else {
      setError('Ezt a járatot és megállót már figyeled ebben a csoportban.')
    }
  }

  return (
    <Modal
      onClose={onClose}
      title={isEditing ? 'Járat módosítása' : 'Járat hozzáadása'}
    >
      <form
        autoComplete="off"
        className="modal-form connection-form"
        onSubmit={submit}
      >
        {!hasApiKey(apiKey) ? (
          <div className="modal-key-prompt">
            <div className="modal-key-prompt-icon">
              <Icon name="settings" size={20} />
            </div>
            <div>
              <strong>API-kulcs szükséges a kereséshez</strong>
              <p>A BKK FUTÁR adataihoz egyszer kell beállítani a kulcsot.</p>
              <button onClick={onOpenSettings} type="button">
                Beállítások megnyitása <Icon name="arrow" size={15} />
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="modal-intro">
              {isEditing
                ? 'Módosítsd a járatot, az irányt vagy a megállót.'
                : 'Keresd meg a járatot. A kiválasztás után a hozzá tartozó megállók közül választhatsz.'}
            </p>
            <SearchField
              label="Járat"
              onChange={setRouteQuery}
              onSearch={() => void search(routeQuery)}
              placeholder="Például: 4, M3 vagy 105"
              query={routeQuery}
              searching={searching}
            />
            {routeResults.length > 0 &&
              filterNightRoutes(routeResults, showNightService).length === 0 && (
                <p className="field-help">Az éjszakai járatok rejtve vannak.</p>
              )}
            {filterNightRoutes(routeResults, showNightService).length > 0 && (
              <SearchResultList
                emptyLabel="Nem találtam járatot."
                items={filterNightRoutes(routeResults, showNightService)}
                renderItem={(route) => (
                  <SearchRouteResult
                    isSelected={selectedRoute?.id === route.id}
                    onClick={() => {
                      setSelectedRoute(route)
                      setRouteStops(undefined)
                      setSelectedDirectionId('')
                      setSelectedStop(undefined)
                      setSelectedDestinationStop(undefined)
                      setError('')
                    }}
                    route={route}
                  />
                )}
              />
            )}
            {selectedRoute && (
              <div className="selection-summary">
                <Icon name="check" size={15} />
                {getRouteName(selectedRoute)} kiválasztva
              </div>
            )}

            {selectedRoute && (
              <RouteDirectionSelect
                directions={routeStops?.directions ?? []}
                loading={loadingStops}
                onChange={(value) => {
                  setSelectedDirectionId(value)
                  setSelectedStop(undefined)
                  setSelectedDestinationStop(undefined)
                }}
                selectedValue={selectedDirectionId}
              />
            )}

            {selectedRoute && selectedDirectionId && (
              <RouteStopsSelect
                loading={loadingStops}
                onChange={(value) =>
                  {
                    setSelectedStop(
                      selectedDirectionStops.find(
                        (option) => option.value === value,
                      ),
                    )
                    setSelectedDestinationStop(undefined)
                  }
                }
                options={selectedDirectionStops}
                selectedValue={selectedStop?.value ?? ''}
              />
            )}
            {selectedStop && destinationStopOptions.length > 0 && (
              <RouteStopsSelect
                label="Célmegálló (opcionális)"
                loading={loadingStops}
                onChange={(value) =>
                  setSelectedDestinationStop(
                    destinationStopOptions.find(
                      (option) => option.value === value,
                    ),
                  )
                }
                options={destinationStopOptions}
                placeholder="Nem adok meg célmegállót"
                selectedValue={selectedDestinationStop?.value ?? ''}
              />
            )}
          </>
        )}
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions">
          <button className="secondary-button" onClick={onClose} type="button">
            Mégse
          </button>
          {hasApiKey(apiKey) && (
            <button
              className="primary-button"
              disabled={!selectedRoute || !selectedStop}
              type="submit"
            >
              {isEditing ? 'Mentés' : 'Hozzáadás'}
              <Icon name={isEditing ? 'check' : 'plus'} size={16} />
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}

function SearchField({
  label,
  query,
  placeholder,
  searching,
  onChange,
  onSearch,
}: {
  label: string
  query: string
  placeholder: string
  searching: boolean
  onChange: (value: string) => void
  onSearch: () => void
}) {
  return (
    <label className="search-field">
      <span className="field-label">{label}</span>
      <span className="search-input-wrap">
        <Icon name="search" size={17} />
        <input
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          className="text-input"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              onSearch()
            }
          }}
          placeholder={placeholder}
          spellCheck={false}
          value={query}
        />
        <button
          className="search-submit"
          disabled={!query.trim() || searching}
          onClick={onSearch}
          type="button"
        >
          {searching ? 'Keresés…' : 'Keresés'}
        </button>
      </span>
    </label>
  )
}

function RouteDirectionSelect({
  directions,
  selectedValue,
  loading,
  onChange,
}: {
  directions: RouteStopsResult['directions']
  selectedValue: string
  loading: boolean
  onChange: (value: string) => void
}) {
  return (
    <label className="select-field">
      <span className="field-label">Irány / végállomás</span>
      {loading ? (
        <div className="select-loading">
          <Icon name="refresh" size={16} />
          Irányok betöltése…
        </div>
      ) : directions.length === 0 ? (
        <div className="select-empty">Nincs választható irány.</div>
      ) : (
        <span className="select-wrap">
          <select
            onChange={(event) => onChange(event.target.value)}
            value={selectedValue}
          >
            <option value="">Válassz végállomást…</option>
            {directions.map((direction) => (
              <option key={direction.id} value={direction.id}>
                {direction.label}
              </option>
            ))}
          </select>
          <Icon name="chevron" size={17} />
        </span>
      )}
    </label>
  )
}

function RouteStopsSelect({
  label = 'Megálló',
  options,
  placeholder = 'Válassz megállót…',
  selectedValue,
  loading,
  onChange,
}: {
  label?: string
  options: RouteStopOption[]
  placeholder?: string
  selectedValue: string
  loading: boolean
  onChange: (value: string) => void
}) {
  const groupedOptions = options.reduce<Map<string, RouteStopOption[]>>(
    (groups, option) => {
      const label = option.directionLabel || 'Megállók'
      const current = groups.get(label) ?? []
      current.push(option)
      groups.set(label, current)
      return groups
    },
    new Map(),
  )

  return (
    <label className="select-field">
      <span className="field-label">{label}</span>
      {loading ? (
        <div className="select-loading">
          <Icon name="refresh" size={16} />
          Megállók betöltése…
        </div>
      ) : options.length === 0 ? (
        <div className="select-empty">Nincs választható megálló.</div>
      ) : (
        <span className="select-wrap">
          <select
            onChange={(event) => onChange(event.target.value)}
            value={selectedValue}
          >
            <option value="">{placeholder}</option>
            {Array.from(groupedOptions.entries()).map(([label, stops]) => (
              <optgroup key={label} label={`${label} felé`}>
                {stops.map((option) => (
                  <option key={option.value} value={option.value}>
                    {getStopName(option.stop)}
                    {option.stop.platformCode
                      ? ` · peron ${option.stop.platformCode}`
                      : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Icon name="chevron" size={17} />
        </span>
      )}
    </label>
  )
}

function SearchResultList<T>({
  items,
  emptyLabel,
  renderItem,
}: {
  items: T[]
  emptyLabel: string
  renderItem: (item: T) => ReactNode
}) {
  if (items.length === 0) {
    return <div className="search-empty">{emptyLabel}</div>
  }

  return (
    <div className="search-results">
      {items.map((item, index) => (
        <Fragment key={index}>{renderItem(item)}</Fragment>
      ))}
    </div>
  )
}

function SearchRouteResult({
  route,
  isSelected,
  onClick,
}: {
  route: RouteReference
  isSelected: boolean
  onClick: () => void
}) {
  const color = getModeColor(route.type ?? 'BUS', route.style?.color ?? route.color)
  const routeDescription = (route.description || route.longName)
    ?.split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ↔ ')

  return (
    <button
      className={`search-result ${isSelected ? 'is-selected' : ''}`}
      onClick={onClick}
      type="button"
    >
      <RouteBadge
        color={color}
        name={getRouteName(route)}
        textColor={route.style?.icon?.textColor ?? route.textColor}
        type={route.type ?? 'BUS'}
      />
      <span className="search-result-detail">
        <span>{getModeLabel(route.type ?? 'BUS')}</span>
        {routeDescription && (
          <span className="search-result-route">{routeDescription}</span>
        )}
      </span>
      {isSelected && <Icon name="check" size={17} />}
    </button>
  )
}

function useBodyScrollLock(): void {
  useEffect(() => {
    const scrollY = window.scrollY
    const body = document.body
    const documentElement = document.documentElement

    body.style.setProperty('--modal-scroll-top', `-${scrollY}px`)
    body.classList.add('modal-open')
    documentElement.classList.add('modal-open')

    return () => {
      body.classList.remove('modal-open')
      documentElement.classList.remove('modal-open')
      body.style.removeProperty('--modal-scroll-top')
      window.scrollTo(0, scrollY)
    }
  }, [])
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  useBodyScrollLock()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        aria-modal="true"
        className="modal"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
      >
        <div className="modal-header">
          <h2>{title}</h2>
          <button
            aria-label="Bezárás"
            className="subtle-icon-button"
            onClick={onClose}
            type="button"
          >
            <Icon name="close" size={19} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function requestCurrentPosition(
  maximumAge = 15_000,
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, (positionError) => {
      if (positionError.code === positionError.PERMISSION_DENIED) {
        reject(new Error('A helymeghatározás nincs engedélyezve.'))
        return
      }

      if (positionError.code === positionError.TIMEOUT) {
        reject(new Error('A helymeghatározás túl sokáig tartott.'))
        return
      }

      reject(new Error('A helyzet jelenleg nem érhető el.'))
    }, {
      enableHighAccuracy: true,
      maximumAge,
      timeout: 12_000,
    })
  })
}

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`
  }

  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`
}

function QuickSearchView({
  apiKey,
  arrivalsPerConnection,
  onOpenSettings,
  nightServiceVisibility,
}: {
  apiKey: string
  arrivalsPerConnection: number
  onOpenSettings: () => void
  nightServiceVisibility: NightServiceVisibility
}) {
  const [routeQuery, setRouteQuery] = useState('')
  const [routeResults, setRouteResults] = useState<RouteReference[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [routeStops, setRouteStops] = useState<RouteStopsResult>()
  const [selectedDirectionId, setSelectedDirectionId] = useState('')
  const [selectedRoute, setSelectedRoute] = useState<RouteReference>()
  const [selectedStop, setSelectedStop] = useState<RouteStopOption>()
  const [arrivals, setArrivals] = useState<Arrival[]>([])
  const [searching, setSearching] = useState(false)
  const [loadingStops, setLoadingStops] = useState(false)
  const [loadingArrivals, setLoadingArrivals] = useState(false)
  const [additionalArrivals, setAdditionalArrivals] = useState(0)
  const [nearbyStops, setNearbyStops] = useState<NearbyStop[]>([])
  const [selectedNearbyStop, setSelectedNearbyStop] = useState<NearbyStop>()
  const [selectedNearbyRoute, setSelectedNearbyRoute] =
    useState<RouteReference>()
  const [nearbyArrivals, setNearbyArrivals] = useState<Arrival[]>([])
  const [locatingNearbyStops, setLocatingNearbyStops] = useState(false)
  const [loadingNearbyArrivals, setLoadingNearbyArrivals] = useState(false)
  const [userLocation, setUserLocation] = useState<{
    latitude: number
    longitude: number
  }>()
  const [error, setError] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const routeSearchRequestId = useRef(0)
  const showNightService = isNightServiceVisible(nightServiceVisibility, now)
  const visibleArrivalsLimit = arrivalsPerConnection + additionalArrivals
  const visibleRouteResults = filterNightRoutes(routeResults, showNightService)
  const visibleNearbyStops = filterNightStops(nearbyStops, showNightService)
  const visibleSelectedRoute =
    selectedRoute &&
    (showNightService || !isNightServiceRoute(selectedRoute))
      ? selectedRoute
      : undefined
  const visibleSelectedNearbyStop = visibleNearbyStops.find(
    (stop) => stop.id === selectedNearbyStop?.id,
  )
  const visibleSelectedNearbyRoute =
    selectedNearbyRoute &&
    visibleSelectedNearbyStop &&
    (showNightService || !isNightServiceRoute(selectedNearbyRoute))
      ? selectedNearbyRoute
      : undefined
  const activeArrivals = filterNightArrivals(
    visibleSelectedNearbyStop ? nearbyArrivals : arrivals,
    showNightService,
  ).filter((arrival) =>
    visibleSelectedNearbyRoute
      ? arrival.routeId === visibleSelectedNearbyRoute.id ||
        arrival.routeName === getRouteName(visibleSelectedNearbyRoute)
      : true,
  )
  const visibleArrivals = activeArrivals.slice(0, visibleArrivalsLimit)
  const hasMoreArrivals = activeArrivals.length > visibleArrivalsLimit

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!selectedRoute || !hasApiKey(apiKey)) {
      setRouteStops(undefined)
      setSelectedDirectionId('')
      setSelectedStop(undefined)
      setLoadingStops(false)
      return
    }

    let cancelled = false
    setRouteStops(undefined)
    setSelectedDirectionId('')
    setSelectedStop(undefined)
    setLoadingStops(true)
    setError('')

    void getStopsForRoute(selectedRoute.id, apiKey)
      .then((result) => {
        if (!cancelled) {
          setRouteStops(result)
          if (result.directions.length === 0 || result.stops.length === 0) {
            setError('Ehhez a járathoz nem sikerült megállókat betölteni.')
          }
        }
      })
      .catch((routeError) => {
        if (!cancelled) {
          setError(getErrorMessage(routeError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingStops(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [apiKey, selectedRoute])

  const selectedDirectionStops = useMemo(
    () =>
      routeStops?.stops.filter(
        (option) => option.directionId === selectedDirectionId,
      ) ?? [],
    [routeStops, selectedDirectionId],
  )

  useEffect(() => {
    if (!selectedRoute || !selectedStop || !hasApiKey(apiKey)) {
      setArrivals([])
      setAdditionalArrivals(0)
      setLoadingArrivals(false)
      return
    }

    let cancelled = false
    const connection: SavedConnection = {
      id: `quick-search-${selectedRoute.id}-${selectedStop.stop.id}`,
      routeId: selectedRoute.id,
      routeName: getRouteName(selectedRoute),
      routeType: selectedRoute.type ?? 'BUS',
      routeColor: selectedRoute.style?.color ?? selectedRoute.color,
      routeTextColor:
        selectedRoute.style?.icon?.textColor ?? selectedRoute.textColor,
      stopId: selectedStop.stop.id,
      stopName: getStopName(selectedStop.stop),
      stopDirection:
        selectedStop.directionLabel || selectedStop.stop.direction,
    }

    setArrivals([])
    setAdditionalArrivals(0)
    setLoadingArrivals(true)
    setError('')

    void Promise.all([
      getArrivalsForConnection(connection, apiKey),
      getTripRouteIdsForStop(connection.stopId, apiKey),
    ])
      .then(([response, tripRouteIds]) => {
        if (!cancelled) {
          setArrivals(
            mapArrivalsForConnection(connection, response, tripRouteIds),
          )
        }
      })
      .catch((arrivalError) => {
        if (!cancelled) {
          setError(getErrorMessage(arrivalError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingArrivals(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [apiKey, selectedRoute, selectedStop])

  useEffect(() => {
    if (!selectedNearbyStop || !hasApiKey(apiKey)) {
      setNearbyArrivals([])
      setLoadingNearbyArrivals(false)
      return
    }

    let cancelled = false
    const connection: SavedConnection = {
      id: `nearby-${selectedNearbyStop.id}`,
      routeId: '',
      routeName: '',
      routeType: 'BUS',
      stopId: selectedNearbyStop.id,
      stopName: getStopName(selectedNearbyStop),
    }

    setNearbyArrivals([])
    setAdditionalArrivals(0)
    setLoadingNearbyArrivals(true)
    setError('')

    void Promise.all([
      getArrivalsForConnection(connection, apiKey, { includeRoute: false }),
      getTripRouteIdsForStop(connection.stopId, apiKey),
    ])
      .then(([response, tripRouteIds]) => {
        if (!cancelled) {
          setNearbyArrivals(
            mapArrivalsForConnection(
              connection,
              response,
              tripRouteIds,
              'DEPARTURE',
              false,
            ),
          )
        }
      })
      .catch((arrivalError) => {
        if (!cancelled) {
          setError(getErrorMessage(arrivalError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingNearbyArrivals(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [apiKey, selectedNearbyStop])

  function clearRouteSelection(): void {
    setSelectedRoute(undefined)
    setRouteStops(undefined)
    setSelectedDirectionId('')
    setSelectedStop(undefined)
    setArrivals([])
  }

  function clearRouteResults(): void {
    routeSearchRequestId.current += 1
    clearRouteSelection()
    setRouteResults([])
    setHasSearched(false)
    setSearching(false)
    setAdditionalArrivals(0)
  }

  function clearNearbyStop(): void {
    setSelectedNearbyStop(undefined)
    setSelectedNearbyRoute(undefined)
    setNearbyArrivals([])
    setAdditionalArrivals(0)
  }

  function clearNearbyResults(): void {
    clearNearbyStop()
    setNearbyStops([])
    setUserLocation(undefined)
  }

  function selectNearbyStop(stop: NearbyStop): void {
    if (selectedNearbyStop?.id === stop.id) {
      clearNearbyStop()
      return
    }

    clearRouteSelection()
    setSelectedNearbyRoute(undefined)
    setSelectedNearbyStop(stop)
    setAdditionalArrivals(0)
  }

  function selectNearbyRoute(route: RouteReference, stop: NearbyStop): void {
    clearRouteSelection()
    setAdditionalArrivals(0)

    if (selectedNearbyStop?.id !== stop.id) {
      setSelectedNearbyStop(stop)
      setSelectedNearbyRoute(route)
      return
    }

    setSelectedNearbyRoute((current) =>
      current?.id === route.id ? undefined : route,
    )
  }

  async function findNearbyStops(): Promise<void> {
    if (!hasApiKey(apiKey)) {
      setError('A kereséshez előbb add meg a BKK API-kulcsot a beállításokban.')
      return
    }

    if (!navigator.geolocation) {
      setError('Ez a böngésző nem támogatja a helymeghatározást.')
      return
    }

    clearRouteResults()
    setLocatingNearbyStops(true)
    setError('')

    try {
      const position = await requestCurrentPosition()
      setUserLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      })
      const stops = await getNearbyStops(
        position.coords.latitude,
        position.coords.longitude,
        apiKey,
      )
      setNearbyStops(stops)
      if (stops.length === 0) {
        setError('A közeledben nem találtam megállót.')
      }
    } catch (locationError) {
      setNearbyStops([])
      setUserLocation(undefined)
      setError(
        locationError instanceof Error
          ? locationError.message
          : 'A közeli megállók lekérése nem sikerült.',
      )
    } finally {
      setLocatingNearbyStops(false)
    }
  }

  async function search(query: string): Promise<void> {
    if (!query.trim()) {
      setHasSearched(false)
      setRouteResults([])
      return
    }

    if (!hasApiKey(apiKey)) {
      setError('A kereséshez előbb add meg a BKK API-kulcsot a beállításokban.')
      return
    }

    clearNearbyResults()
    const requestId = ++routeSearchRequestId.current
    setSearching(true)
    setHasSearched(true)
    setError('')
    try {
      const response = await searchTransit(query, apiKey)
      if (requestId !== routeSearchRequestId.current) {
        return
      }
      setRouteResults(
        filterRoutesByQuery(getRoutes(response.data?.references), query),
      )
    } catch (searchError) {
      if (requestId === routeSearchRequestId.current) {
        setError(getErrorMessage(searchError))
      }
    } finally {
      if (requestId === routeSearchRequestId.current) {
        setSearching(false)
      }
    }
  }

  return (
    <section className="settings-view quick-search-view">
      <div className="settings-heading">
        <p className="eyebrow">Gyors elérés</p>
        <h1>Gyors keresés</h1>
        <p>
          Keress egy járatot, vagy listázd a közeli megállókat. A keresés
          eredményeit nem mentjük el csoportként.
        </p>
      </div>

      {!hasApiKey(apiKey) ? (
        <div className="settings-card quick-search-key-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon">
              <Icon name="settings" size={19} />
            </div>
            <div>
              <h2>API-kulcs szükséges</h2>
              <p>A BKK élő adatainak lekéréséhez add meg az API-kulcsot.</p>
            </div>
          </div>
          <button
            className="primary-button"
            onClick={onOpenSettings}
            type="button"
          >
            Beállítások megnyitása
            <Icon name="arrow" size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="settings-card quick-search-form-card">
            <SearchField
              label="Járat keresése"
              onChange={setRouteQuery}
              onSearch={() => void search(routeQuery)}
              placeholder="Például: 4, M3 vagy 105"
              query={routeQuery}
              searching={searching}
            />
            <button
              className="secondary-button nearby-stops-button"
              disabled={locatingNearbyStops}
              onClick={() => void findNearbyStops()}
              type="button"
            >
              <Icon name="location" size={16} />
              {locatingNearbyStops
                ? 'Helyzet keresése…'
                : 'Közeli megállók'}
            </button>
            {nearbyStops.length > 0 && visibleNearbyStops.length === 0 && (
              <p className="field-help">
                A közeli megállók csak éjszakai járatokat szolgálnak ki, ezért
                rejtve vannak.
              </p>
            )}
            {visibleNearbyStops.length > 0 && (
              <>
                <NearbyStopsMap
                  onClear={clearNearbyStop}
                  onSelect={selectNearbyStop}
                  selectedStopId={visibleSelectedNearbyStop?.id}
                  stops={visibleNearbyStops}
                  userLocation={userLocation}
                />
                {visibleSelectedNearbyStop && (
                  <button
                    className="nearby-stops-show-all"
                    onClick={clearNearbyStop}
                    type="button"
                  >
                    Összes megálló
                  </button>
                )}
                <div className="nearby-stop-list">
                {(visibleSelectedNearbyStop
                  ? [visibleSelectedNearbyStop]
                  : visibleNearbyStops
                ).map((stop) => (
                  <div
                    className={`nearby-stop-result ${
                      selectedNearbyStop?.id === stop.id ? 'is-selected' : ''
                    }`}
                    key={stop.id}
                  >
                    <button
                      aria-label={`${getStopName(stop)}, ${formatDistance(stop.distanceMeters)}`}
                      className="nearby-stop-select"
                      onClick={() => selectNearbyStop(stop)}
                      type="button"
                    />
                    <span aria-hidden="true" className="nearby-stop-main">
                      <span className="nearby-stop-copy">
                        <strong>{getStopName(stop)}</strong>
                      </span>
                      <span className="nearby-stop-distance">
                        {formatDistance(stop.distanceMeters)}
                      </span>
                    </span>
                    {stop.routes.length > 0 && (
                      <span
                        className={`nearby-stop-routes ${
                          selectedNearbyStop?.id === stop.id &&
                          visibleSelectedNearbyRoute
                            ? 'is-filtered'
                            : ''
                        }`}
                      >
                        {stop.routes.map((route) => {
                          const isRouteSelected =
                            selectedNearbyStop?.id === stop.id &&
                            visibleSelectedNearbyRoute?.id === route.id

                          return (
                            <button
                              aria-pressed={isRouteSelected}
                              className={`nearby-stop-route-button ${
                                isRouteSelected ? 'is-selected' : ''
                              }`}
                              key={route.id}
                              onClick={() => selectNearbyRoute(route, stop)}
                              type="button"
                            >
                              <RouteBadge
                                color={getModeColor(
                                  route.type ?? 'BUS',
                                  route.style?.color ?? route.color,
                                )}
                                name={getRouteName(route)}
                                textColor={
                                  route.style?.icon?.textColor ??
                                  route.textColor
                                }
                                type={route.type ?? 'BUS'}
                              />
                            </button>
                          )
                        })}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              </>
            )}
            {hasSearched && (
              <SearchResultList
                emptyLabel={
                  routeResults.length > 0
                    ? 'Az éjszakai járatok rejtve vannak.'
                    : 'Nem találtam járatot.'
                }
                items={visibleRouteResults}
                renderItem={(route) => (
                  <SearchRouteResult
                    isSelected={selectedRoute?.id === route.id}
                    onClick={() => {
                      setSelectedNearbyStop(undefined)
                      setNearbyArrivals([])
                      setSelectedRoute(route)
                      setRouteStops(undefined)
                      setSelectedDirectionId('')
                      setSelectedStop(undefined)
                      setArrivals([])
                      setAdditionalArrivals(0)
                      setError('')
                    }}
                    route={route}
                  />
                )}
              />
            )}
            {visibleSelectedRoute && (
              <div className="selection-summary">
                <Icon name="check" size={15} />
                {getRouteName(visibleSelectedRoute)} kiválasztva
              </div>
            )}
            {visibleSelectedRoute && (
              <RouteDirectionSelect
                directions={routeStops?.directions ?? []}
                loading={loadingStops}
                onChange={(value) => {
                  setSelectedDirectionId(value)
                  setSelectedStop(undefined)
                }}
                selectedValue={selectedDirectionId}
              />
            )}
            {visibleSelectedRoute && selectedDirectionId && (
              <RouteStopsSelect
                loading={loadingStops}
                onChange={(value) =>
                  setSelectedStop(
                    selectedDirectionStops.find(
                      (option) => option.value === value,
                    ),
                  )
                }
                options={selectedDirectionStops}
                selectedValue={selectedStop?.value ?? ''}
              />
            )}
          </div>

          {((selectedStop && visibleSelectedRoute) ||
            visibleSelectedNearbyStop) && (
            <div className="settings-card quick-search-results-card">
              <div className="settings-card-heading">
                <div className="settings-card-icon muted">
                  <Icon name="train" size={19} />
                </div>
                <div>
                  <h2>Következő indulások</h2>
                  <p>
                    {visibleSelectedNearbyStop
                      ? visibleSelectedNearbyRoute
                        ? `${getStopName(visibleSelectedNearbyStop)} · ${getRouteName(visibleSelectedNearbyRoute)}`
                        : getStopName(visibleSelectedNearbyStop)
                      : `${getRouteName(visibleSelectedRoute!)} · ${getStopName(selectedStop!.stop)}`}
                  </p>
                </div>
              </div>
              {visibleSelectedNearbyRoute && (
                <button
                  className="nearby-stops-show-all"
                  onClick={() => setSelectedNearbyRoute(undefined)}
                  type="button"
                >
                  Összes járat
                </button>
              )}
              <AllArrivalsView
                arrivals={visibleArrivals}
                emptyMessage={
                  visibleSelectedNearbyStop
                    ? visibleSelectedNearbyRoute
                      ? 'Ehhez a járathoz nincs közelgő indulás ebből a megállóból.'
                      : 'Ebből a megállóból nincs közelgő indulás.'
                    : undefined
                }
                heading="Következő indulások"
                isRefreshing={
                  visibleSelectedNearbyStop
                    ? loadingNearbyArrivals
                    : loadingArrivals
                }
                now={now}
                onSelectArrival={
                  visibleSelectedNearbyStop
                    ? (arrival) => {
                        const route =
                          visibleSelectedNearbyStop.routes.find(
                            (item) =>
                              item.id === arrival.routeId ||
                              getRouteName(item) === arrival.routeName,
                          ) ?? {
                            id: arrival.routeId,
                            shortName: arrival.routeName,
                            type: arrival.routeType,
                            color: arrival.routeColor,
                            textColor: arrival.routeTextColor,
                          }
                        selectNearbyRoute(route, visibleSelectedNearbyStop)
                      }
                    : undefined
                }
              />
              {hasMoreArrivals && (
                <button
                  className="load-more-button"
                  onClick={() =>
                    setAdditionalArrivals(
                      (current) => current + ARRIVALS_LOAD_MORE_STEP,
                    )
                  }
                  type="button"
                >
                  <Icon name="plus" size={17} />
                  További indulások megjelenítése
                </button>
              )}
            </div>
          )}
        </>
      )}

      {error && <p className="form-error">{error}</p>}
    </section>
  )
}

function SettingsView({
  apiKey,
  arrivalsPerConnection,
  groups,
  groupSchedules,
  initialTab,
  refreshInterval,
  nightServiceVisibility,
  showTripHeadsign,
  navPlacements,
  onApiKeyChange,
  onArrivalsPerConnectionChange,
  onRefreshIntervalChange,
  onNightServiceVisibilityChange,
  onShowTripHeadsignChange,
  onGroupSchedulesChange,
  onNavPlacementsChange,
  onExportGroups,
  onImportGroups,
}: {
  apiKey: string
  arrivalsPerConnection: number
  groups: CommuteGroup[]
  groupSchedules: GroupScheduleRule[]
  initialTab: SettingsTab
  refreshInterval: number
  nightServiceVisibility: NightServiceVisibility
  showTripHeadsign: boolean
  navPlacements: NavPlacement[]
  onApiKeyChange: (value: string) => void
  onArrivalsPerConnectionChange: (value: number) => void
  onRefreshIntervalChange: (value: number) => void
  onNightServiceVisibilityChange: (value: NightServiceVisibility) => void
  onShowTripHeadsignChange: (value: boolean) => void
  onGroupSchedulesChange: (rules: GroupScheduleRule[]) => void
  onNavPlacementsChange: (placements: NavPlacement[]) => void
  onExportGroups: () => void
  onImportGroups: (file: File) => Promise<number>
}) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab)
  const [isImporting, setIsImporting] = useState(false)
  const [transferNotice, setTransferNotice] = useState<{
    kind: 'error' | 'success'
    message: string
  } | null>(null)
  const importInputRef = useRef<HTMLInputElement>(null)

  async function handleImportChange(
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const input = event.currentTarget
    const file = input.files?.[0]

    if (!file) {
      return
    }

    setIsImporting(true)
    setTransferNotice(null)

    try {
      const importedCount = await onImportGroups(file)
      setTransferNotice({
        kind: 'success',
        message: `${importedCount} járatcsoport sikeresen importálva.`,
      })
    } catch (error) {
      setTransferNotice({
        kind: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Az importálás nem sikerült.',
      })
    } finally {
      setIsImporting(false)
      input.value = ''
    }
  }

  return (
    <section className="settings-view">
      <div className="settings-heading">
        <p className="eyebrow">Személyre szabás</p>
        <h1>Beállítások</h1>
        <p>
          Az itt megadott beállításokat az alkalmazás csak ezen az eszközön
          menti el.
        </p>
      </div>

      <div className="settings-tabs" role="tablist" aria-label="Beállítások">
        <button
          aria-selected={activeTab === 'behavior'}
          className={activeTab === 'behavior' ? 'is-active' : ''}
          onClick={() => setActiveTab('behavior')}
          role="tab"
          type="button"
        >
          Megjelenítés
        </button>
        <button
          aria-selected={activeTab === 'technical'}
          className={activeTab === 'technical' ? 'is-active' : ''}
          onClick={() => setActiveTab('technical')}
          role="tab"
          type="button"
        >
          Konfiguráció
        </button>
      </div>

      {activeTab === 'technical' ? (
        <>
          <div className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-card-icon">
                <Icon name="spark" size={19} />
              </div>
              <div>
                <h2>BKK FUTÁR kapcsolat</h2>
                <p>Élő érkezési és indulási adatok</p>
              </div>
            </div>
            <label className="field-label" htmlFor="api-key">
              API-kulcs
            </label>
            <input
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              className="text-input"
              id="api-key"
              onChange={(event) => onApiKeyChange(event.target.value)}
              placeholder="Illeszd be a BKK API-kulcsot"
              spellCheck={false}
              type="password"
              value={apiKey}
            />
            <p className="field-help">
              A kulcsot a böngésző localStorage-a tárolja. A GitHub Pages nem
              tudja titkosan kezelni a frontendbe bekerülő kulcsot.
            </p>
          </div>

          <div className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-card-icon muted">
                <Icon name="refresh" size={19} />
              </div>
              <div>
                <h2>Automatikus frissítés</h2>
                <p>Milyen gyakran kérjünk új adatot?</p>
              </div>
            </div>
            <div className="interval-options">
              {REFRESH_INTERVAL_OPTIONS.map((interval) => (
                <button
                  className={refreshInterval === interval ? 'is-active' : ''}
                  key={interval}
                  onClick={() => onRefreshIntervalChange(interval)}
                  type="button"
                >
                  {interval} mp
                </button>
              ))}
            </div>
          </div>
          <div className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-card-icon">
                <Icon name="download" size={19} />
              </div>
              <div>
                <h2>Járatcsoportok átvitele</h2>
                <p>Mentés fájlba vagy beolvasás másik eszközről</p>
              </div>
            </div>
            <div className="transfer-actions">
              <button
                className="secondary-button"
                disabled={groups.length === 0}
                onClick={onExportGroups}
                type="button"
              >
                <Icon name="download" size={17} />
                Járatok exportálása
              </button>
              <button
                className="secondary-button"
                disabled={isImporting}
                onClick={() => importInputRef.current?.click()}
                type="button"
              >
                <Icon name="upload" size={17} />
                Járatok importálása
              </button>
              <input
                ref={importInputRef}
                accept=".json,application/json"
                autoComplete="off"
                className="visually-hidden"
                onChange={(event) => void handleImportChange(event)}
                type="file"
              />
            </div>
            {transferNotice && (
              <p
                aria-live="polite"
                className={`transfer-status is-${transferNotice.kind}`}
                role={transferNotice.kind === 'error' ? 'alert' : 'status'}
              >
                {transferNotice.message}
              </p>
            )}
            <p className="field-help">
              Az exportált JSON csak a csoportokat és a mentett járatokat
              tartalmazza, az API-kulcsot nem.
            </p>
          </div>
        </>
      ) : (
        <>
        <div className="settings-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon muted">
              <Icon name="train" size={19} />
            </div>
            <div>
              <h2>Navigáció</h2>
              <p>Hol jelenjenek meg az indulás, keresés és beállítás gombok</p>
            </div>
          </div>
          <div className="nav-placement-options">
            {(
              [
                ['toolbar', 'Felső sáv'],
                ['bottom', 'Lebegő, alul'],
                ['left', 'Lebegő, bal oldalon'],
                ['right', 'Lebegő, jobb oldalon'],
              ] as const
            ).map(([placement, label]) => {
              const checked = navPlacements.includes(placement)
              const isOnlySelection = checked && navPlacements.length === 1
              return (
                <label className="nav-placement-option" key={placement}>
                  <input
                    checked={checked}
                    disabled={isOnlySelection}
                    onChange={() => {
                      const next = checked
                        ? navPlacements.filter((item) => item !== placement)
                        : [...navPlacements, placement]
                      onNavPlacementsChange(next)
                    }}
                    type="checkbox"
                  />
                  <span>{label}</span>
                </label>
              )
            })}
          </div>
          <p className="field-help">
            Több hely is bejelölhető egyszerre, de legalább egy maradjon
            bejelölve. Ha a felső sáv ki van kapcsolva, a fejléc az
            alkalmazás nevével együtt eltűnik.
          </p>
        </div>
        <div className="settings-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon muted">
              <Icon name="train" size={19} />
            </div>
            <div>
              <h2>Megjelenített indulások</h2>
              <p>Ennyi érkezést mutassunk járatonként</p>
            </div>
          </div>
          <div className="interval-options">
            {ARRIVALS_PER_CONNECTION_OPTIONS.map((count) => (
              <button
                className={
                  arrivalsPerConnection === count ? 'is-active' : ''
                }
                key={count}
                onClick={() => onArrivalsPerConnectionChange(count)}
                type="button"
              >
                {count} db
              </button>
            ))}
          </div>
          <p className="field-help">
            A csoport nézetében a „További érkezések megjelenítése” gombbal
            ennél is több találatot kérhetsz.
          </p>
        </div>
        <div className="settings-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon muted">
              <Icon name="train" size={19} />
            </div>
            <div>
              <h2>Járat végállomása</h2>
              <p>Látszódjon a kártyán, merre megy a járat</p>
            </div>
          </div>
          <div className="interval-options">
            <button
              className={showTripHeadsign ? 'is-active' : ''}
              onClick={() => onShowTripHeadsignChange(true)}
              type="button"
            >
              Mutassa
            </button>
            <button
              className={showTripHeadsign ? '' : 'is-active'}
              onClick={() => onShowTripHeadsignChange(false)}
              type="button"
            >
              Rejtse
            </button>
          </div>
          <p className="field-help">
            Ha van mentett leszállás, a vastag sor az marad. A végállomás
            külön sorban jelenik meg, hogy látszódjon az irány. Ha a kettő
            ugyanaz, nem ismétlődik.
          </p>
        </div>
        <div className="settings-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon muted">
              <Icon name="clock" size={19} />
            </div>
            <div>
              <h2>Éjszakai járatok és megállók</h2>
              <p>A 900-as buszok és a csak ezeket szolgáló megállók</p>
            </div>
          </div>
          <div className="interval-options night-service-options">
            {(
              [
                ['always', 'Mutassa'],
                ['never', 'Rejtse'],
                ['evening', 'Csak este'],
              ] as const
            ).map(([value, label]) => (
              <button
                className={nightServiceVisibility === value ? 'is-active' : ''}
                key={value}
                onClick={() => onNightServiceVisibilityChange(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
          <p className="field-help">
            A „Csak este” 22:00 és 5:00 között mutatja őket, budapesti idő
            szerint: ekkor már járnak, vagy nagyjából egy órán belül indulnak.
            Tervezett indulásnál a kiválasztott időpont számít. Rejtéskor a
            nappali megállók megmaradnak, a mentett éjszakai járatok pedig
            akkor jelennek meg újra, amikor a beállítás engedi.
          </p>
        </div>
        <GroupScheduleSettings
          groups={groups}
          onChange={onGroupSchedulesChange}
          rules={groupSchedules}
        />
        </>
      )}

      <div className="info-card">
        <Icon name="train" size={18} />
        <p>
          A járatok, csoportok és a beállítások nem kerülnek szerverre. Az
          adatokat a BKK FUTÁR API szolgáltatja.
        </p>
      </div>
    </section>
  )
}

function GroupScheduleSettings({
  groups,
  rules,
  onChange,
}: {
  groups: CommuteGroup[]
  rules: GroupScheduleRule[]
  onChange: (rules: GroupScheduleRule[]) => void
}) {
  function updateRule(
    ruleId: string,
    patch: Partial<GroupScheduleRule>,
  ): void {
    onChange(
      rules.map((rule) => (rule.id === ruleId ? { ...rule, ...patch } : rule)),
    )
  }

  function addRule(): void {
    const groupId = groups[0]?.id
    if (!groupId) {
      return
    }

    onChange([
      ...rules,
      {
        id: createId('schedule'),
        groupId,
        days: [1, 2, 3, 4, 5],
        startMinutes: 7 * 60,
        endMinutes: 11 * 60,
      },
    ])
  }

  return (
    <div className="settings-card">
      <div className="settings-card-heading">
        <div className="settings-card-icon muted">
          <Icon name="clock" size={19} />
        </div>
        <div>
          <h2>Alapértelmezett csoport</h2>
          <p>Melyik csoport legyen kiválasztva a hét adott időszakában</p>
        </div>
      </div>
      {groups.length === 0 ? (
        <p className="field-help">Előbb hozz létre egy csoportot.</p>
      ) : (
        <>
          {rules
            .filter((rule) =>
              groups.some((group) => group.id === rule.groupId),
            )
            .map((rule) => (
            <div className="schedule-rule" key={rule.id}>
              <label className="select-field">
                <span className="field-label">Csoport</span>
                <span className="select-wrap">
                  <select
                    onChange={(event) =>
                      updateRule(rule.id, { groupId: event.target.value })
                    }
                    value={rule.groupId}
                  >
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <div className="schedule-days" role="group" aria-label="Napok">
                {WEEKDAY_OPTIONS.map((day) => {
                  const isSelected = rule.days.includes(day.value)
                  return (
                    <button
                      aria-pressed={isSelected}
                      className={isSelected ? 'is-active' : ''}
                      key={day.value}
                      onClick={() => {
                        const days = isSelected
                          ? rule.days.filter((value) => value !== day.value)
                          : [...rule.days, day.value].sort(
                              (left, right) => left - right,
                            )
                        if (days.length === 0) {
                          return
                        }
                        updateRule(rule.id, { days })
                      }}
                      type="button"
                    >
                      {day.label}
                    </button>
                  )
                })}
              </div>
              <div className="schedule-times">
                <label>
                  <span>Ettől</span>
                  <input
                    onChange={(event) => {
                      const startMinutes = timeValueToMinutes(
                        event.target.value,
                      )
                      if (
                        startMinutes === null ||
                        startMinutes >= rule.endMinutes
                      ) {
                        return
                      }
                      updateRule(rule.id, { startMinutes })
                    }}
                    type="time"
                    value={minutesToTimeValue(rule.startMinutes)}
                  />
                </label>
                <label>
                  <span>Eddig</span>
                  <input
                    onChange={(event) => {
                      const endMinutes = timeValueToMinutes(event.target.value)
                      if (
                        endMinutes === null ||
                        endMinutes <= rule.startMinutes
                      ) {
                        return
                      }
                      updateRule(rule.id, { endMinutes })
                    }}
                    type="time"
                    value={minutesToTimeValue(rule.endMinutes)}
                  />
                </label>
                <button
                  aria-label="Időszak törlése"
                  className="subtle-icon-button danger-on-hover"
                  onClick={() =>
                    onChange(rules.filter((item) => item.id !== rule.id))
                  }
                  type="button"
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </div>
          ))}
          <button
            className="secondary-button"
            onClick={addRule}
            type="button"
          >
            <Icon name="plus" size={16} />
            Időszak hozzáadása
          </button>
          <p className="field-help">
            Szabály nélkül mindig a legkorábban rögzített csoport nyílik meg.
            A záró időpont már nem tartozik az időszakhoz, így a 7:00–11:00
            sáv 11:00-kor véget ér. Ha több szabály is illeszkedik, a listában
            előrébb lévő érvényes.
          </p>
        </>
      )}
    </div>
  )
}

function formatDateTimeInput(timestamp: number): string {
  const date = new Date(timestamp)
  const pad = (value: number): string => String(value).padStart(2, '0')

  return [
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  ].join('T')
}

function getOneMonthLater(timestamp: number): number {
  const date = new Date(timestamp)
  date.setMonth(date.getMonth() + 1)
  return date.getTime()
}

function parseDateTimeInput(value: string): number | null {
  if (!value) {
    return null
  }

  const timestamp = new Date(value).getTime()
  return Number.isNaN(timestamp) ? null : Math.floor(timestamp / 1000)
}

function formatPlanningDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat('hu-HU', {
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
  }).format(new Date(timestamp * 1000))
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat('hu-HU', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp * 1000))
}

function getErrorMessage(error: unknown): string {
  if (error instanceof BkkApiError) {
    return error.message
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Ismeretlen hiba történt.'
}

export default App
