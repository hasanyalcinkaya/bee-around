/**
 * The landing page's background globe: a large, faint orthographic globe
 * rising from the bottom edge and turning slowly, behind everything else.
 *
 * Paths are updated straight on the DOM from requestAnimationFrame (no React
 * render per frame), at most ~30 times a second. With reduced motion it
 * stands still; the browser pauses it in background tabs.
 */
import { useEffect, useRef } from 'react'
import { geoGraticule10, geoOrthographic, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { Feature, FeatureCollection, Geometry } from 'geojson'
import type { Topology } from 'topojson-specification'
import landTopo from 'world-atlas/land-110m.json'

const TOPO = landTopo as unknown as Topology
const LAND = feature(TOPO, TOPO.objects.land) as Feature<Geometry> | FeatureCollection<Geometry>
const GRATICULE = geoGraticule10()

const SIZE = 1000
/** Degrees per second: one turn in two minutes. */
const SPEED = 3
/** Tilted towards the viewer's north, so the visible top shows land. */
const TILT = -18
/** Longitude in view first: Europe, Africa and Asia. */
const START_LON = 30
const FRAME_MS = 1000 / 30

export default function LandingGlobe() {
  const landRef = useRef<SVGPathElement>(null)
  const gridRef = useRef<SVGPathElement>(null)

  useEffect(() => {
    const projection = geoOrthographic()
      .scale(SIZE / 2 - 2)
      .translate([SIZE / 2, SIZE / 2])
      .clipAngle(90)
    const path = geoPath(projection)
    const draw = (lon: number) => {
      projection.rotate([lon, TILT])
      landRef.current?.setAttribute('d', path(LAND) ?? '')
      gridRef.current?.setAttribute('d', path(GRATICULE) ?? '')
    }

    draw(-START_LON)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let frame = 0
    let last = 0
    const start = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < FRAME_MS) return
      last = now
      draw(-START_LON + ((now - start) / 1000) * SPEED)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div className="landing-globe" aria-hidden="true">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`}>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 2} className="landing-globe__sphere" />
        <path ref={gridRef} className="landing-globe__grid" />
        <path ref={landRef} className="landing-globe__land" />
      </svg>
    </div>
  )
}
