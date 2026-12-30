import { Trash2 } from 'lucide-react'

import { hasTravel, startsNewMonth } from './monthly-report'
import type { MonthlyReport, ReportDay } from './monthly-report'
import { formatCurrency, formatKm, monthName } from '@/lib/format'

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * The month exactly as the printed report shows it: one cell is one day, marked with
 * what the crew's own driving was worth that day and the taxi fare it cost. Both read
 * the same `MonthlyReport`, so the screen can never disagree with the PDF.
 *
 * A crew on a tariff earns by the leg, so its cells count legs; every other crew is
 * priced by distance and shows kilometres.
 *
 * A month on balance also shows, under each travelled day, the crew's balance once that
 * day is taken off it.
 *
 * The grid spans the period actually settled, which can run from one month into the next,
 * so the 1st of a month is labelled with its name to keep the day numbers unambiguous.
 */
function cellLabel(day: ReportDay) {
  return startsNewMonth(day)
    ? `1 ${monthName(Number(day.date.slice(5, 7))).slice(0, 3)}`
    : String(day.dayOfMonth)
}

function DeleteDayButton({
  transportDayId,
  date,
  disabled,
  onDelete,
}: {
  transportDayId: number
  date: string
  disabled: boolean
  onDelete: (transportDayId: number, date: string) => void
}) {
  return (
    <button
      type="button"
      aria-label={`Delete the transport day of ${date}`}
      title="Delete this day"
      disabled={disabled}
      onClick={() => onDelete(transportDayId, date)}
      className="absolute top-1 right-1 rounded-md p-1 text-faint-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-40 [@media(hover:none)]:opacity-100"
    >
      <Trash2 className="size-3.5" />
    </button>
  )
}

interface MonthGridProps {
  report: MonthlyReport
  /**
   * Given only where the logged days may still be removed (a draft sheet, and a role
   * allowed to delete transport days); without it the grid stays read-only.
   */
  onDeleteDay?: (transportDayId: number, date: string) => void
  isDeleteDisabled?: boolean
}

export function MonthGrid({
  report,
  onDeleteDay,
  isDeleteDisabled = false,
}: MonthGridProps) {
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[640px] grid-cols-7 gap-1">
        {weekdays.map((weekday) => (
          <div
            key={weekday}
            className="px-2 py-1 text-center text-xs font-semibold uppercase tracking-wide text-faint-foreground"
          >
            {weekday}
          </div>
        ))}

        {report.weeks.flat().map((day, index) =>
          day === null ? (
            <div key={`blank-${index}`} />
          ) : (
            <div
              key={day.date}
              className={
                hasTravel(day)
                  ? 'group relative min-h-16 rounded-xl border border-border-strong bg-muted px-2 py-1.5'
                  : 'group relative min-h-16 rounded-xl border border-border px-2 py-1.5'
              }
            >
              {/* Shown on hover to keep the grid quiet, but always on touch screens,
                  which have no hover to reveal it. */}
              {onDeleteDay && day.transportDayId !== null && (
                <DeleteDayButton
                  transportDayId={day.transportDayId}
                  date={day.date}
                  disabled={isDeleteDisabled}
                  onDelete={onDeleteDay}
                />
              )}

              <span
                className={
                  hasTravel(day)
                    ? 'text-xs font-semibold text-foreground'
                    : 'text-xs text-faint-foreground'
                }
              >
                {cellLabel(day)}
              </span>

              {report.isPricedByTariff ? (
                day.drivenLegCount > 0 && (
                  <>
                    <p className="mt-0.5 text-xs font-medium text-soft-foreground">
                      {day.drivenLegCount === 2 ? '2 legs' : '1 leg'}
                    </p>
                    <p className="text-xs text-accent-foreground">
                      {formatCurrency(day.drivenLegCount * report.tariffPerLeg)}
                    </p>
                  </>
                )
              ) : (
                <>
                  {day.drivenKm > 0 && (
                    <p className="mt-0.5 text-xs font-medium text-soft-foreground">
                      {formatKm(day.drivenKm)}
                    </p>
                  )}
                  {day.extraBusinessKm > 0 && (
                    <p className="text-xs text-muted-foreground">
                      +{formatKm(day.extraBusinessKm)}
                    </p>
                  )}
                </>
              )}
              {day.taxiAmount > 0 && (
                <p className="mt-0.5 text-xs font-medium text-warning">
                  {formatCurrency(day.taxiAmount)}
                </p>
              )}
              {day.balance !== null && (
                <p
                  className={
                    day.balance < 0
                      ? 'mt-0.5 text-xs font-semibold text-destructive'
                      : 'mt-0.5 text-xs font-semibold text-success'
                  }
                >
                  {formatCurrency(day.balance)}
                </p>
              )}
            </div>
          ),
        )}
      </div>
    </div>
  )
}
