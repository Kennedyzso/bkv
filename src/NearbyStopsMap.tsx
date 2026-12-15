import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { getStopName } from './lib/bkkApi'
import type { NearbyStop } from './types'

export function NearbyStopsMap({
  stops,
  userLocation,
  selectedStopId,
  onSelect,
  onClear,
}: {
  stops: NearbyStop[]
  userLocation?: { latitude: number; longitude: number }
  selectedStopId?: string
  onSelect: (stop: NearbyStop) => void
  onClear: () => void
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markersRef = useRef<L.LayerGroup | null>(null)
  const onSelectRef = useRef(onSelect)
  const onClearRef = useRef(onClear)
  const fittedStopsRef = useRef('')
  const ignoreNextMapClickRef = useRef(false)

  useEffect(() => {
    onSelectRef.current = onSelect
    onClearRef.current = onClear
  }, [onClear, onSelect])

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }

    if (!mapRef.current) {
      const initialCenter: L.LatLngExpression = userLocation
        ? [userLocation.latitude, userLocation.longitude]
        : [47.4979, 19.0402]
      const map = L.map(container, {
        zoomControl: true,
        scrollWheelZoom: false,
      }).setView(initialCenter, 15)
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map)
      mapRef.current = map
      markersRef.current = L.layerGroup().addTo(map)
      map.on('click', () => {
        if (ignoreNextMapClickRef.current) {
          ignoreNextMapClickRef.current = false
          return
        }
        onClearRef.current()
      })
    }

    const map = mapRef.current
    const markers = markersRef.current
    if (!markers) {
      return
    }

    markers.clearLayers()
    const points: L.LatLngExpression[] = []

    if (userLocation) {
      points.push([userLocation.latitude, userLocation.longitude])
      L.circleMarker([userLocation.latitude, userLocation.longitude], {
        radius: 8,
        color: '#ffffff',
        fillColor: '#312783',
        fillOpacity: 1,
        weight: 3,
      })
        .bindTooltip('Itt vagy', { direction: 'top' })
        .addTo(markers)
    }

    stops.forEach((stop) => {
      if (stop.lat === undefined || stop.lon === undefined) {
        return
      }

      const selected = stop.id === selectedStopId
      const point: L.LatLngExpression = [stop.lat, stop.lon]
      points.push(point)
      L.circleMarker(point, {
        radius: selected ? 10 : 7,
        color: '#ffffff',
        fillColor: selected ? '#241c68' : '#009fe3',
        fillOpacity: 1,
        weight: 2,
        interactive: false,
      }).addTo(markers)
      L.circleMarker(point, {
        radius: 22,
        className: 'nearby-marker-hit',
        stroke: false,
        fillColor: '#009fe3',
        fillOpacity: 0,
      })
        .bindTooltip(getStopName(stop), { direction: 'top' })
        .on('click', (event) => {
          L.DomEvent.stopPropagation(event)
          ignoreNextMapClickRef.current = true
          if (stop.id === selectedStopId) {
            onClearRef.current()
            return
          }
          onSelectRef.current(stop)
        })
        .addTo(markers)
    })

    const stopKey = stops.map((stop) => stop.id).join('|')
    const isNewSearch = fittedStopsRef.current !== stopKey
    if (points.length > 0 && isNewSearch) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 16 })
      fittedStopsRef.current = stopKey
    } else if (selectedStopId) {
      const selectedStop = stops.find((stop) => stop.id === selectedStopId)
      if (selectedStop?.lat !== undefined && selectedStop.lon !== undefined) {
        map.panTo([selectedStop.lat, selectedStop.lon])
      }
    } else if (points.length > 0) {
      map.fitBounds(L.latLngBounds(points), { padding: [28, 28], maxZoom: 16 })
    }

    const frame = window.requestAnimationFrame(() => map.invalidateSize())
    return () => window.cancelAnimationFrame(frame)
  }, [selectedStopId, stops, userLocation])

  useEffect(() => {
    return () => {
      mapRef.current?.remove()
      mapRef.current = null
      markersRef.current = null
    }
  }, [])

  return <div className="nearby-stop-map" ref={containerRef} />
}
