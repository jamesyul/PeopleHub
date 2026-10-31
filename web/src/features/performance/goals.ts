export interface GoalDraft {
  id: number | null
  title: string
  description: string
  weight: string
  rating: number | null
}

/** Sum of the goal weights (non-numbers count as 0). */
export const weightTotal = (goals: readonly { weight: string }[]) =>
  goals.reduce((sum, g) => sum + (Number(g.weight) || 0), 0)

/** True when the weights do not add up to exactly 100 (required to submit). */
export const weightsError = (goals: readonly { weight: string }[]) => weightTotal(goals) !== 100
