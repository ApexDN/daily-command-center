import type { Block } from './types'

export interface PositionedBlock {
  block: Block
  /** Zero-based column within the overlap cluster. */
  lane: number
  /** Total columns in the overlap cluster. */
  lanes: number
}

/**
 * Assign side-by-side lanes to blocks that overlap in time.
 * Blocks are clustered, then packed greedily into the first free lane.
 */
export function positionBlocks(blocks: Block[]): PositionedBlock[] {
  const sorted = [...blocks].sort(
    (a, b) =>
      new Date(a.start).getTime() - new Date(b.start).getTime() ||
      new Date(b.end).getTime() - new Date(a.end).getTime(),
  )

  const result: PositionedBlock[] = []
  let cluster: Block[] = []
  let clusterEnd = -Infinity

  const flush = () => {
    if (cluster.length === 0) return
    const laneEnds: number[] = []
    const assigned = cluster.map((block) => {
      const start = new Date(block.start).getTime()
      const end = new Date(block.end).getTime()
      let lane = laneEnds.findIndex((laneEnd) => laneEnd <= start)
      if (lane === -1) {
        lane = laneEnds.length
        laneEnds.push(end)
      } else {
        laneEnds[lane] = end
      }
      return { block, lane }
    })
    for (const item of assigned) {
      result.push({ ...item, lanes: laneEnds.length })
    }
    cluster = []
    clusterEnd = -Infinity
  }

  for (const block of sorted) {
    const start = new Date(block.start).getTime()
    if (start >= clusterEnd) flush()
    cluster.push(block)
    clusterEnd = Math.max(clusterEnd, new Date(block.end).getTime())
  }
  flush()

  return result
}
