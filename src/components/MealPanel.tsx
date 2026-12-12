import { Check, Flame, Pencil, Plus, Utensils } from 'lucide-react'
import { useMemo, useState } from 'react'
import { todayKey } from '../lib/time'
import type { MealTemplate } from '../lib/types'
import { cn } from '../lib/utils'
import { useStore } from '../store/store'
import { MealEditor } from './MealEditor'
import { Button, EmptyHint, IconButton, Meter, Panel, PanelHeader } from './ui'

export function MealPanel() {
  const templates = useStore((state) => state.mealTemplates)
  const logs = useStore((state) => state.mealLogs)
  const toggleMeal = useStore((state) => state.toggleMeal)
  const [editing, setEditing] = useState<MealTemplate | 'new' | null>(null)
  const today = todayKey()

  const { doneIds, protein, calories, totalProtein, totalCalories } =
    useMemo(() => {
      const done = new Set(
        logs
          .filter((log) => log.date === today)
          .map((log) => log.templateId),
      )
      const eaten = templates.filter((template) => done.has(template.id))
      return {
        doneIds: done,
        protein: eaten.reduce((sum, meal) => sum + meal.protein, 0),
        calories: eaten.reduce((sum, meal) => sum + meal.calories, 0),
        totalProtein: templates.reduce((sum, meal) => sum + meal.protein, 0),
        totalCalories: templates.reduce((sum, meal) => sum + meal.calories, 0),
      }
    }, [logs, templates, today])

  return (
    <Panel className="shrink-0">
      <PanelHeader
        title="Fuel"
        icon={<Utensils className="size-3.5" />}
        right={
          <div className="flex items-center gap-1">
            <span className="font-mono text-[10px] text-muted">
              <span className="text-ice">{protein}</span>
              <span className="text-faint"> / {totalProtein}g</span>
            </span>
            <IconButton
              onClick={() => setEditing('new')}
              aria-label="Add meal"
              title="Add meal"
            >
              <Plus className="size-3.5" />
            </IconButton>
          </div>
        }
      />

      <div className="px-4 pt-3">
        <Meter value={totalProtein ? protein / totalProtein : 0} />
        <div className="mt-1.5 flex items-center justify-between text-[9.5px] text-faint">
          <span>
            {doneIds.size} of {templates.length} meals logged
          </span>
          <span className="flex items-center gap-1">
            <Flame className="size-3 text-[#fb923c]" />
            {calories} / {totalCalories} kcal
          </span>
        </div>
      </div>

      <div className="space-y-0.5 px-2 py-2">
        {templates.length === 0 ? (
          <div>
            <EmptyHint>
              Nothing on the menu yet. Add your first meal and it becomes a
              daily calendar block.
            </EmptyHint>
            <div className="flex justify-center pb-2">
              <Button
                size="sm"
                variant="subtle"
                onClick={() => setEditing('new')}
              >
                <Plus className="size-3.5" />
                Add your first meal
              </Button>
            </div>
          </div>
        ) : (
          templates.map((meal) => {
            const done = doneIds.has(meal.id)
            return (
              <div
                key={meal.id}
                className={cn(
                  'group flex items-center gap-1 rounded-lg border border-transparent pr-1 transition-colors',
                  done
                    ? 'border-ice/15 bg-ice/[0.04]'
                    : 'hover:border-edge hover:bg-navy-elevated/60',
                )}
              >
                <button
                  type="button"
                  onClick={() => toggleMeal(meal.id, today)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-2 text-left"
                >
                  <span
                    className={cn(
                      'grid size-4 shrink-0 place-items-center rounded-full border transition-colors',
                      done
                        ? 'border-ice/70 bg-ice/20 text-ice'
                        : 'border-edge text-transparent',
                    )}
                  >
                    <Check className="size-3" strokeWidth={3} />
                  </span>

                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block text-[12.5px] leading-tight',
                        done ? 'text-muted' : 'text-ink/95',
                      )}
                    >
                      {meal.name}
                    </span>
                    <span className="mt-0.5 block truncate text-[9.5px] text-faint">
                      {meal.items || 'No items listed'}
                    </span>
                  </span>

                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-[10px] text-muted">
                      {meal.time}
                    </span>
                    <span className="block text-[9px] text-faint">
                      {meal.protein}g · {meal.calories}
                    </span>
                  </span>
                </button>
                <IconButton
                  onClick={() => setEditing(meal)}
                  aria-label={`Edit ${meal.name}`}
                  title="Edit meal"
                  className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                >
                  <Pencil className="size-3" />
                </IconButton>
              </div>
            )
          })
        )}
      </div>

      <p className="border-t border-edge/60 px-4 py-2 text-[9.5px] text-faint">
        Tap to log. Pencil to edit. Macros roll up automatically.
      </p>

      {editing ? (
        <MealEditor
          initial={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Panel>
  )
}
