import { zodResolver } from '@hookform/resolvers/zod'
import { createFileRoute } from '@tanstack/react-router'
import { PencilLine, Plus, Route as RouteIcon, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import type { UseFormRegisterReturn } from 'react-hook-form'
import { z } from 'zod'

import { ConfirmDialog } from '@/components/confirm-dialog'
import type { Period } from '@/components/month-picker'
import { MonthPicker } from '@/components/month-picker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/features/auth/auth-context'
import { useCrews } from '@/features/crews/crews-context'
import { useEmployees } from '@/features/employees/employees-context'
import type { TransportDayChanges } from '@/features/transport-days/transport-days-context'
import { useTransportDays } from '@/features/transport-days/transport-days-context'
import { getErrorMessage } from '@/lib/api-error'
import {
  dayClosedReason,
  isCrewLedBy,
  isDayOpen,
  isSameId,
  legLabels,
  transportModeLabels,
  transportModes,
} from '@/lib/domain-types'
import type {
  Crew,
  Leg,
  TaxiFareDraft,
  TransportMode,
} from '@/lib/domain-types'
import {
  formatCurrency,
  formatDayLabel,
  formatKm,
  formatMonthLabel,
  getMonthYear,
} from '@/lib/format'
import { useCapability } from '@/lib/use-capability'
import { cn } from '@/lib/utils'

export const Route = createFileRoute('/transport-days')({
  component: TransportDaysPage,
})

// A leg travelled by taxi has to say what it cost, otherwise the ride can never be
// reimbursed — the backend rejects a taxi leg without its fare, so the form asks for it
// here rather than sending the user to a second screen afterwards.
const taxiFareSchema = z.object({
  amount: z.coerce.number(),
})

const legFields = [
  {
    leg: 'Morning' as Leg,
    mode: 'morningMode' as const,
    fare: 'morningTaxi' as const,
  },
  {
    leg: 'Afternoon' as Leg,
    mode: 'afternoonMode' as const,
    fare: 'afternoonTaxi' as const,
  },
]

const dayFormSchema = z
  .object({
    crewId: z.string().min(1, 'Select a crew.'),
    date: z.string().min(1, 'Select a date.'),
    dateTo: z.string(),
    skipWeekends: z.boolean(),
    morningMode: z.enum(transportModes),
    afternoonMode: z.enum(transportModes),
    extraBusinessKm: z.coerce
      .number()
      .nonnegative('Extra km cannot be negative.'),
    notes: z.string(),
    morningTaxi: taxiFareSchema,
    afternoonTaxi: taxiFareSchema,
  })
  .superRefine((values, context) => {
    if (values.dateTo && values.dateTo < values.date) {
      context.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'The end date must not be before the start date.',
      })
    }

    if (values.extraBusinessKm > 0 && !values.notes.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['notes'],
        message: 'Say where the extra business km were driven.',
      })
    }

    for (const leg of legFields) {
      if (values[leg.mode] !== 'Taxi') {
        continue
      }

      if (!(values[leg.fare].amount > 0)) {
        context.addIssue({
          code: 'custom',
          path: [leg.fare, 'amount'],
          message: 'Enter the fare for this taxi ride.',
        })
      }
    }
  })

type DayFormInput = z.input<typeof dayFormSchema>
type DayFormValues = z.output<typeof dayFormSchema>

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10)
}

// A crew is led either by a driver, who takes it in their own car, or by a crew lead
// who has no car to drive — so a crew without a driver lead goes by taxi unless the
// person logging the day says otherwise.
function usualModeOf(crew: Crew | undefined): TransportMode {
  return crew && crew.driverLeadId === null ? 'Taxi' : 'Driven'
}

function defaultValues(
  crewId = '',
  mode: TransportMode = 'Driven',
): DayFormInput {
  return {
    crewId,
    date: todayIsoDate(),
    dateTo: '',
    skipWeekends: true,
    morningMode: mode,
    afternoonMode: mode,
    extraBusinessKm: 0,
    notes: '',
    morningTaxi: { amount: 0 },
    afternoonTaxi: { amount: 0 },
  }
}

function isRange(date: string, dateTo: string) {
  return dateTo !== '' && dateTo !== date
}

function toChanges(values: DayFormValues): TransportDayChanges {
  const taxiFares: TaxiFareDraft[] = legFields
    .filter((leg) => values[leg.mode] === 'Taxi')
    .map((leg) => ({
      leg: leg.leg,
      amount: values[leg.fare].amount,
    }))

  return {
    morningMode: values.morningMode,
    afternoonMode: values.afternoonMode,
    extraBusinessKm: values.extraBusinessKm,
    notes: values.notes,
    taxiFares,
  }
}

const modeBadgeVariant: Record<
  TransportMode,
  'success' | 'warning' | 'secondary'
> = {
  Driven: 'success',
  Taxi: 'warning',
  None: 'secondary',
}

function TransportDaysPage() {
  const { session } = useAuth()
  const { crews, getCrewName } = useCrews()
  const { getEmployeeDisplayName } = useEmployees()
  const {
    transportDays,
    isLoading,
    addTransportDay,
    addTransportDayRange,
    updateTransportDay,
    deleteTransportDay,
  } = useTransportDays()

  const [period, setPeriod] = useState<Period>(() =>
    getMonthYear(todayIsoDate()),
  )
  const [crewFilter, setCrewFilter] = useState('')
  const [editingDayId, setEditingDayId] = useState<number | null>(null)
  const [formError, setFormError] = useState('')
  const [deletingDayId, setDeletingDayId] = useState<number | null>(null)

  const canCreateTransportDay = useCapability('createTransportDay')
  const canUpdateTransportDay = useCapability('updateTransportDay')
  const canDeleteTransportDay = useCapability('deleteTransportDay')

  // The Actions column exists only for a role that has an action in it. Creating is done
  // in the form beside the table, not in a row, so it does not earn the column — and the
  // header, the row cell and the empty-state colSpan all read this one answer, or the
  // table ends up one cell wider than its own header.
  const showRowActions = canUpdateTransportDay || canDeleteTransportDay

  const ledCrewId = useMemo(() => {
    const ledCrew = crews.find((crew) => isCrewLedBy(crew, session?.id))

    return ledCrew ? String(ledCrew.id) : ''
  }, [crews, session?.id])

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<DayFormInput, any, DayFormValues>({
    resolver: zodResolver(dayFormSchema),
    defaultValues: defaultValues(ledCrewId, usualModeFor(ledCrewId)),
  })

  function usualModeFor(crewId: string) {
    return usualModeOf(crews.find((crew) => isSameId(crew.id, crewId)))
  }

  function setModes(mode: TransportMode) {
    setValue('morningMode', mode)
    setValue('afternoonMode', mode)
  }

  // Crews load after the form, so a lead's own crew and the way it travels arrive late.
  useEffect(() => {
    if (ledCrewId && !getValues('crewId')) {
      setValue('crewId', ledCrewId)
      setModes(usualModeFor(ledCrewId))
    }
  }, [ledCrewId])

  const crewField = register('crewId')

  // Business trips are the exception, so their fields stay folded away until asked for
  // — or until the day being edited already has one.
  const [businessTripOpened, setBusinessTripOpened] = useState(false)
  const formExtraKm = watch('extraBusinessKm')
  const formNotes = watch('notes')
  const hasBusinessTrip =
    businessTripOpened ||
    Number(formExtraKm) > 0 ||
    formNotes.trim() !== '' ||
    !!errors.extraBusinessKm ||
    !!errors.notes

  function openBusinessTrip() {
    setBusinessTripOpened(true)
    requestAnimationFrame(() =>
      document.getElementById('extraBusinessKm')?.focus(),
    )
  }

  function removeBusinessTrip() {
    setBusinessTripOpened(false)
    setValue('extraBusinessKm', 0)
    setValue('notes', '')
  }

  const editingDay = editingDayId
    ? (transportDays.find((day) => day.id === editingDayId) ?? null)
    : null

  const formDate = watch('date')
  const formDateTo = watch('dateTo')
  const morningMode = watch('morningMode')
  const afternoonMode = watch('afternoonMode')
  const isRangeSelected = !editingDay && isRange(formDate, formDateTo)

  // Picking Taxi opens a fare block that can land below the fold, so the form scrolls
  // to it and puts the cursor in the fare. Only a click on Taxi does this: choosing a
  // crew or loading a day to edit also switches modes to Taxi, and that must not move
  // the page.
  const taxiLegToReveal = useRef<Leg | null>(null)

  function pickMode(
    leg: Leg,
    current: TransportMode,
    onChange: (mode: TransportMode) => void,
  ) {
    return (mode: TransportMode) => {
      if (mode === 'Taxi' && current !== 'Taxi') {
        taxiLegToReveal.current = leg
      }
      onChange(mode)
    }
  }

  useEffect(() => {
    const leg = taxiLegToReveal.current
    if (!leg) return
    taxiLegToReveal.current = null

    document
      .getElementById(`${leg}-taxi-fare`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    document
      .getElementById(`${leg}-taxi-amount`)
      ?.focus({ preventScroll: true })
  }, [morningMode, afternoonMode])

  const visibleDays = useMemo(() => {
    return transportDays
      .filter((day) => {
        const inPeriod =
          getMonthYear(day.date).year === period.year &&
          getMonthYear(day.date).month === period.month
        const inCrew = !crewFilter || isSameId(day.crewId, crewFilter)
        return inPeriod && inCrew
      })
      .sort((first, second) => second.date.localeCompare(first.date))
  }, [transportDays, period, crewFilter])

  // Paying a day's fare closes the day, so the backend refuses to save it. Drop out of
  // edit mode rather than leaving the form pointed at a record that can't be saved.
  const isEditingDayOpen = editingDay === null || isDayOpen(editingDay)

  useEffect(() => {
    if (!isEditingDayOpen) {
      resetForm()
    }
  }, [isEditingDayOpen])

  function resetForm() {
    setEditingDayId(null)
    setFormError('')
    setBusinessTripOpened(false)
    reset(defaultValues(ledCrewId, usualModeFor(ledCrewId)))
  }

  function startEdit(dayId: number) {
    const day = transportDays.find((candidate) => candidate.id === dayId)

    if (!day) {
      return
    }

    const fareFor = (leg: Leg) => {
      const fare = day.taxiFares.find((candidate) => candidate.leg === leg)

      return { amount: fare?.amount ?? 0 }
    }

    setEditingDayId(dayId)
    setFormError('')
    setBusinessTripOpened(false)
    reset({
      crewId: String(day.crewId),
      date: day.date,
      dateTo: '',
      skipWeekends: true,
      morningMode: day.morningMode,
      afternoonMode: day.afternoonMode ?? 'None',
      extraBusinessKm: day.extraBusinessKm,
      notes: day.notes ?? '',
      morningTaxi: fareFor('Morning'),
      afternoonTaxi: fareFor('Afternoon'),
    })
  }

  const onSubmit = handleSubmit(async (values: DayFormValues) => {
    setFormError('')

    try {
      if (editingDayId) {
        await updateTransportDay(editingDayId, toChanges(values))
      } else if (isRange(values.date, values.dateTo)) {
        await addTransportDayRange({
          crewId: Number(values.crewId),
          dateFrom: values.date,
          dateTo: values.dateTo,
          skipWeekends: values.skipWeekends,
          ...toChanges(values),
        })
      } else {
        await addTransportDay({
          crewId: Number(values.crewId),
          date: values.date,
          ...toChanges(values),
        })
      }

      resetForm()
    } catch (error) {
      setFormError(getErrorMessage(error, 'Could not save this transport day.'))
    }
  })

  async function removeDay(dayId: number) {
    if (editingDayId === dayId) {
      resetForm()
    }

    try {
      await deleteTransportDay(dayId)
    } catch (error) {
      setFormError(getErrorMessage(error, 'Could not remove this day.'))
    }
  }

  function driverName(driverId: number | null) {
    return driverId ? getEmployeeDisplayName(driverId) : '—'
  }

  // Someone who may neither log a new day nor amend an existing one has no use for the
  // form, so the page collapses to the list rather than showing inputs that cannot save.
  const canLogDay = canCreateTransportDay || canUpdateTransportDay

  return (
    <section
      className={
        canLogDay
          ? 'grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[380px_minmax(0,1fr)]'
          : 'grid gap-6'
      }
    >
      {canLogDay && (
        <Card className="flex flex-col">
          <CardHeader className="flex-row items-start justify-between gap-4">
            <div>
              <CardTitle>
                {editingDay ? 'Edit Transport Day' : 'Log Transport Day'}
              </CardTitle>
            </div>

            <div className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
              <RouteIcon className="size-5" />
            </div>
          </CardHeader>

          <form
            className="mt-2 flex flex-1 flex-col space-y-5"
            onSubmit={onSubmit}
          >
            <Field label="Crew" htmlFor="crewId" error={errors.crewId?.message}>
              <Select
                id="crewId"
                disabled={!!editingDay}
                {...crewField}
                onChange={(event) => {
                  void crewField.onChange(event)
                  setModes(usualModeFor(event.target.value))
                }}
              >
                <option value="">Select crew…</option>
                {crews.map((crew) => (
                  <option key={crew.id} value={crew.id}>
                    {crew.name}
                  </option>
                ))}
              </Select>
            </Field>

            {editingDay ? (
              <Field label="Date" htmlFor="date" error={errors.date?.message}>
                <Input id="date" type="date" disabled {...register('date')} />
              </Field>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <Field label="From" htmlFor="date" error={errors.date?.message}>
                  <Input id="date" type="date" {...register('date')} />
                </Field>

                <Field
                  label="To"
                  htmlFor="dateTo"
                  error={errors.dateTo?.message}
                >
                  <Input
                    id="dateTo"
                    type="date"
                    min={formDate}
                    {...register('dateTo')}
                  />
                </Field>
              </div>
            )}

            {isRangeSelected && (
              <label
                className="flex items-center gap-3 text-sm font-medium text-soft-foreground"
                htmlFor="skipWeekends"
              >
                <Controller
                  name="skipWeekends"
                  control={control}
                  render={({ field }) => (
                    <Checkbox
                      id="skipWeekends"
                      checked={field.value}
                      onCheckedChange={(checked) =>
                        field.onChange(checked === true)
                      }
                    />
                  )}
                />
                Skip weekends
              </label>
            )}

            {legFields.map(({ leg, mode }) => (
              <Controller
                key={leg}
                name={mode}
                control={control}
                render={({ field }) => (
                  <ModePicker
                    leg={leg}
                    value={field.value}
                    onChange={pickMode(leg, field.value, field.onChange)}
                  />
                )}
              />
            ))}

            {morningMode === 'Taxi' && (
              <TaxiFareFields
                leg="Morning"
                amountField={register('morningTaxi.amount')}
                amountError={errors.morningTaxi?.amount?.message}
              />
            )}

            {afternoonMode === 'Taxi' && (
              <TaxiFareFields
                leg="Afternoon"
                amountField={register('afternoonTaxi.amount')}
                amountError={errors.afternoonTaxi?.amount?.message}
              />
            )}

            {!hasBusinessTrip ? (
              <Button
                type="button"
                variant="link"
                className="h-auto self-start px-0 text-sm"
                onClick={openBusinessTrip}
              >
                <Plus className="size-4" />
                Business trip
              </Button>
            ) : (
              <div className="space-y-4 rounded-2xl border border-border p-4">
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs font-semibold tracking-wide text-soft-foreground uppercase">
                    Business trip
                  </p>
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-0 text-xs text-muted-foreground"
                    onClick={removeBusinessTrip}
                  >
                    Remove
                  </Button>
                </div>

                <Field
                  label="Extra Business Km"
                  htmlFor="extraBusinessKm"
                  error={errors.extraBusinessKm?.message}
                >
                  <Input
                    id="extraBusinessKm"
                    type="number"
                    min="0"
                    step="0.1"
                    {...register('extraBusinessKm')}
                  />
                </Field>

                <Field
                  label="Notes"
                  htmlFor="notes"
                  error={errors.notes?.message}
                >
                  <Textarea
                    id="notes"
                    rows={3}
                    placeholder="Where the extra business km were driven — required when there are any"
                    {...register('notes')}
                  />
                </Field>
              </div>
            )}

            {formError && (
              <p className="text-xs font-medium text-destructive">
                {formError}
              </p>
            )}

            {/* Taxi fare blocks push the buttons below the fold, so they stick to the
                bottom of the screen while the form is in view. The negative margins
                stretch the bar over the card's padding so the fields scroll under an
                opaque strip, and the rounding matches the card's bottom corners.
                mt-auto keeps the bar at the card's bottom when the grid stretches the
                card to the height of the list next to it. */}
            <div className="sticky bottom-0 z-10 -mx-4 mt-auto -mb-4 flex flex-wrap gap-3 rounded-b-3xl border-t border-border bg-card px-4 py-4 sm:-mx-6 sm:-mb-6 sm:rounded-b-[28px] sm:px-6">
              <Button
                type="submit"
                className="h-11 rounded-2xl px-5"
                disabled={isSubmitting}
              >
                {editingDay ? (
                  <PencilLine className="size-4" />
                ) : (
                  <Plus className="size-4" />
                )}
                {editingDay
                  ? 'Save Changes'
                  : isRangeSelected
                    ? 'Log Days'
                    : 'Log Day'}
              </Button>

              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-2xl border-border px-5 text-soft-foreground"
                onClick={resetForm}
              >
                Clear Form
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <CardHeader className="flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle>{formatMonthLabel(period.year, period.month)}</CardTitle>
            <CardDescription className="mt-2">
              {isLoading ? 'Loading…' : `${visibleDays.length} day(s) shown.`}
            </CardDescription>
          </div>

          <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
            <Select
              value={crewFilter}
              onChange={(event) => setCrewFilter(event.target.value)}
              className="w-full sm:w-48"
            >
              <option value="">All crews</option>
              {crews.map((crew) => (
                <option key={crew.id} value={crew.id}>
                  {crew.name}
                </option>
              ))}
            </Select>
            <MonthPicker value={period} onChange={setPeriod} />
          </div>
        </CardHeader>

        <div className="mt-4">
          <Table className="min-w-[860px]">
            <TableHeader>
              <TableRow>
                <TableHead>Day</TableHead>
                <TableHead>Crew</TableHead>
                <TableHead>Travel</TableHead>
                <TableHead>Lead</TableHead>
                <TableHead className="text-right">Driven km</TableHead>
                <TableHead className="text-right">Extra km</TableHead>
                <TableHead>Taxi fare</TableHead>
                {showRowActions && (
                  <TableHead className="text-right">Actions</TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleDays.map((day) => {
                const closedReason = dayClosedReason(day)
                const isOpen = closedReason === null

                return (
                  <TableRow key={day.id}>
                    <TableCell className="font-medium text-foreground">
                      {formatDayLabel(day.date)}
                    </TableCell>
                    <TableCell>{getCrewName(day.crewId)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Badge variant={modeBadgeVariant[day.morningMode]}>
                          {transportModeLabels[day.morningMode]}
                        </Badge>
                        {day.afternoonMode && (
                          <Badge variant={modeBadgeVariant[day.afternoonMode]}>
                            {transportModeLabels[day.afternoonMode]}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{driverName(day.driverId)}</TableCell>
                    <TableCell className="text-right">
                      {day.drivenKm > 0 ? (
                        formatKm(day.drivenKm)
                      ) : (
                        <span className="text-faint-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {day.extraBusinessKm > 0 ? (
                        formatKm(day.extraBusinessKm)
                      ) : (
                        <span className="text-faint-foreground">—</span>
                      )}
                      {day.notes && (
                        <p
                          className="ml-auto mt-0.5 max-w-48 truncate text-xs text-muted-foreground"
                          title={day.notes}
                        >
                          {day.notes}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      {day.taxiFares.length === 0 ? (
                        <span className="text-faint-foreground">—</span>
                      ) : (
                        <div className="space-y-1">
                          {day.taxiFares.map((fare) => (
                            <div
                              key={fare.id}
                              className="flex items-center gap-2 whitespace-nowrap"
                            >
                              <span className="text-muted-foreground">
                                {legLabels[fare.leg]}
                              </span>
                              <span className="font-medium text-soft-foreground">
                                {formatCurrency(fare.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    {showRowActions && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {canUpdateTransportDay && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              className="rounded-full border-border text-accent-foreground"
                              disabled={!isOpen}
                              title={closedReason ?? 'Edit'}
                              onClick={() => startEdit(day.id)}
                            >
                              <PencilLine className="size-3.5" />
                            </Button>
                          )}
                          {canDeleteTransportDay && (
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon-sm"
                              className="rounded-full"
                              disabled={!isOpen}
                              title={closedReason ?? 'Delete'}
                              onClick={() => setDeletingDayId(day.id)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}

              {!isLoading && visibleDays.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={showRowActions ? 8 : 7}
                    className="py-10 text-center text-faint-foreground"
                  >
                    No transport days logged for this period.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <ConfirmDialog
        open={deletingDayId !== null}
        onOpenChange={(open) => !open && setDeletingDayId(null)}
        title="Delete this transport day?"
        description="Its taxi expenses go with it. This action cannot be undone."
        onConfirm={() => {
          if (deletingDayId !== null) {
            removeDay(deletingDayId)
          }
        }}
      />
    </section>
  )
}

// The same colours as the mode badges in the list, so a leg reads the same way in both.
const modeActiveClass: Record<TransportMode, string> = {
  Driven: 'bg-success/15 text-success',
  Taxi: 'bg-warning/15 text-warning',
  None: 'bg-secondary text-secondary-foreground',
}

interface ModePickerProps {
  leg: Leg
  value: TransportMode
  onChange: (mode: TransportMode) => void
}

// Three buttons instead of a select: every choice is in sight and takes one click.
function ModePicker({ leg, value, onChange }: ModePickerProps) {
  const labelId = `${leg}-mode-label`

  return (
    <div className="space-y-2">
      <p id={labelId} className="text-sm font-medium text-soft-foreground">
        {legLabels[leg]}
      </p>
      <div
        role="group"
        aria-labelledby={labelId}
        className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-muted/60 p-1"
      >
        {transportModes.map((mode) => (
          <button
            key={mode}
            type="button"
            aria-pressed={value === mode}
            onClick={() => onChange(mode)}
            className={cn(
              'h-9 rounded-xl text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
              value === mode
                ? modeActiveClass[mode]
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {transportModeLabels[mode]}
          </button>
        ))}
      </div>
    </div>
  )
}

interface TaxiFareFieldsProps {
  leg: Leg
  amountField: UseFormRegisterReturn
  amountError?: string
}

function TaxiFareFields({
  leg,
  amountField,
  amountError,
}: TaxiFareFieldsProps) {
  return (
    // The scroll margins keep the block clear of the sticky header above and the
    // sticky Log Day bar below when the form scrolls it into view.
    <div
      id={`${leg}-taxi-fare`}
      className="scroll-mt-32 scroll-mb-28 space-y-4 rounded-2xl border border-warning/30 bg-warning/10 p-4"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-warning">
        {legLabels[leg]} taxi fare
      </p>

      <Field
        label="Fare (TJS)"
        htmlFor={`${leg}-taxi-amount`}
        error={amountError}
      >
        <Input
          id={`${leg}-taxi-amount`}
          type="number"
          min="0"
          step="1"
          {...amountField}
        />
      </Field>
    </div>
  )
}

interface FieldProps {
  label: string
  htmlFor: string
  error?: string
  children: React.ReactNode
}

function Field({ label, htmlFor, error, children }: FieldProps) {
  return (
    <div className="space-y-2">
      <label
        className="text-sm font-medium text-soft-foreground"
        htmlFor={htmlFor}
      >
        {label}
      </label>
      {children}
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  )
}
