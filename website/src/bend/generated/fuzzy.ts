// Generated from BrowseCore/FuzzyMatch.swift by npm run search:generate.
export const searchRules = {limit:128, size:2048, threshold:12, first:18, boundary:14, camel:12};
export function matchUnits(wanted: string[], target: string[], bonuses: number[], breaks: boolean[], linked: boolean[], positions: boolean) {
  let next = 0
  for (const character of target) if (character === wanted[next]) {
      next += 1
      if (next === wanted.length) { break }
  }
  if (!(next === wanted.length)) { return null }
  let impossible = Number.MIN_SAFE_INTEGER / 4
  let previous = new Array<number>(target.length).fill(impossible)
  let parents = positions ? new Array<number>(wanted.length * target.length).fill(-1) : []
  for (let row = 0; row < wanted.length; row++) {
      let current = new Array<number>(target.length).fill(impossible)
      let bestGap = impossible
      let bestGapIndex = -1
      for (let column = 0; column < target.length; column++) {
          if (column > 0 && linked[row] && breaks[column - 1]) {
              bestGap = impossible
          } else if (column >= 2 && previous[column - 2] + column - 2 > bestGap) {
              bestGap = previous[column - 2] + column - 2
              bestGapIndex = column - 2
          }
          if (!(target[column] === wanted[row])) { continue }
          let base = 10 + bonuses[column]
          if (row === 0) {
              current[column] = base - Math.min(column, 30)
          } else {
              let contiguous = column > 0 ? previous[column - 1] + 18 : impossible
              let gap = bestGap - column - 7
              current[column] = Math.max(contiguous, gap) + base
              if (positions) { parents[row * target.length + column] = contiguous >= gap ? column - 1 : bestGapIndex }
          }
      }
      previous = current
  }
  // Prefer a complete suffix over the same alignment with trailing text
  // (for example, /jit over /jit-lat). Apply it before recovering highlights.
  if (previous.length) { previous[previous.length - 1] += 4 }
  if (!previous.length) return null; const score = Math.max(...previous);
  if (!(score > impossible / 2)) { return null }
  let ranges: number[] = []
  if (positions) { let column = previous.indexOf(score);
      for (let row = wanted.length - 1; row >= 0; row--) {
          ranges.push(column)
          if (row > 0) { column = parents[row * target.length + column] }
      }
  }
  return {score, indices:ranges.reverse()}
}
