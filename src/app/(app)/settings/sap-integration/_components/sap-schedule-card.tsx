"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { saveSapScheduleAction, type SapScheduleCardData } from "@/features/sap/actions/sap-schedule.actions";
import {
  DAILY_SLOT_GRACE_MINUTES,
  MAX_DAILY_TIMES,
  MAX_INTERVAL_MINUTES,
  MIN_INTERVAL_MINUTES,
  SAP_RUN_STATUS_LABELS,
  SAP_SCHEDULE_JOB_DESCRIPTIONS,
  SAP_SCHEDULE_JOB_LABELS,
  SAP_SCHEDULE_MODE_LABELS,
  SAP_SCHEDULE_MODES,
  describeSchedule,
  formatIntervalMinutes,
  formatScheduleDateTime,
  normalizeDailyTimes,
  sapRunStatusClassName,
  type SapScheduleSettings,
} from "@/features/sap/lib/sap-schedule";
import { minutesToTimeValue, timeValueToMinutes } from "@/features/orders/utils/order-window";

type IntervalUnit = "minutes" | "hours";

/** Show whole hours as hours, anything else as minutes. */
function splitInterval(minutes: number): { amount: string; unit: IntervalUnit } {
  return minutes >= 60 && minutes % 60 === 0
    ? { amount: String(minutes / 60), unit: "hours" }
    : { amount: String(minutes), unit: "minutes" };
}

function intervalMinutes(amount: string, unit: IntervalUnit): number | null {
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) return null;
  const minutes = unit === "hours" ? value * 60 : value;
  return Number.isInteger(minutes) ? minutes : null;
}

export function SapScheduleCard({ jobs, canEdit }: { jobs: SapScheduleCardData[]; canEdit: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scheduled checks</CardTitle>
        <CardDescription>
          ISMS runs Check SAP on its own on these schedules, in Philippine time (Asia/Manila). The Check
          SAP buttons still work any time. When a check brings something in or finds a problem, the
          people who handle that module get a notification.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 lg:grid-cols-2">
        {jobs.map((job) => (
          <SapScheduleJobForm key={job.job} job={job} canEdit={canEdit} />
        ))}
      </CardContent>
    </Card>
  );
}

function SapScheduleJobForm({ job, canEdit }: { job: SapScheduleCardData; canEdit: boolean }) {
  const router = useRouter();
  const id = useId();
  const label = SAP_SCHEDULE_JOB_LABELS[job.job];
  const initialInterval = splitInterval(job.intervalMinutes);

  const [enabled, setEnabled] = useState(job.enabled);
  const [mode, setMode] = useState(job.mode);
  const [amount, setAmount] = useState(initialInterval.amount);
  const [unit, setUnit] = useState<IntervalUnit>(initialInterval.unit);
  const [times, setTimes] = useState<string[]>(job.dailyTimes.map(minutesToTimeValue));
  const [pending, startTransition] = useTransition();

  const minutes = intervalMinutes(amount, unit);
  const parsedTimes = times.map(timeValueToMinutes);
  const dailyTimes = normalizeDailyTimes(parsedTimes.filter((t): t is number => t !== null));
  const draft: SapScheduleSettings = {
    enabled,
    mode,
    intervalMinutes: minutes ?? job.intervalMinutes,
    dailyTimes,
  };

  const intervalError =
    mode !== "INTERVAL"
      ? null
      : minutes === null
        ? "Enter a whole number of minutes or hours."
        : minutes < MIN_INTERVAL_MINUTES
          ? `Run at most every ${formatIntervalMinutes(MIN_INTERVAL_MINUTES)}.`
          : minutes > MAX_INTERVAL_MINUTES
            ? `Run at least once every ${formatIntervalMinutes(MAX_INTERVAL_MINUTES)}.`
            : null;
  const timesError =
    mode !== "DAILY_TIMES"
      ? null
      : parsedTimes.some((t) => t === null)
        ? "Fill in or remove the empty time."
        : dailyTimes.length === 0
          ? "Add at least one time."
          : null;
  const error = intervalError ?? timesError;

  const dirty =
    enabled !== job.enabled ||
    mode !== job.mode ||
    draft.intervalMinutes !== job.intervalMinutes ||
    dailyTimes.join(",") !== job.dailyTimes.join(",");
  const disabled = !canEdit || pending;

  function save() {
    if (error) {
      toast.error(error);
      return;
    }
    startTransition(async () => {
      const result = await saveSapScheduleAction({ job: job.job, ...draft });
      if ("error" in result) {
        toast.error(`Could not save the ${label.toLowerCase()} schedule`, { description: result.error });
        return;
      }
      toast.success(`${label} schedule saved`, { description: describeSchedule(draft) });
      router.refresh();
    });
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-4 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 id={`${id}-title`} className="text-sm font-semibold">
            {label}
          </h3>
          <p className="text-sm text-muted-foreground">{SAP_SCHEDULE_JOB_DESCRIPTIONS[job.job]}</p>
        </div>
        <label className="flex shrink-0 items-center gap-2 text-sm">
          <Switch
            checked={enabled}
            onCheckedChange={setEnabled}
            disabled={disabled}
            aria-label={`Check ${label.toLowerCase()} on a schedule`}
          />
          {enabled ? "On" : "Off"}
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <div className="space-y-2">
          <Label htmlFor={`${id}-mode`}>Run</Label>
          <Select value={mode} onValueChange={(value) => setMode(value as typeof mode)} disabled={disabled}>
            <SelectTrigger id={`${id}-mode`} className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SAP_SCHEDULE_MODES.map((value) => (
                <SelectItem key={value} value={value}>
                  {SAP_SCHEDULE_MODE_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {mode === "INTERVAL" ? (
          <div className="space-y-2">
            <Label htmlFor={`${id}-amount`}>Interval</Label>
            <div className="flex gap-2">
              <Input
                id={`${id}-amount`}
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                disabled={disabled}
                aria-invalid={intervalError ? true : undefined}
                aria-describedby={intervalError ? `${id}-error` : undefined}
                className="w-24"
              />
              <Select value={unit} onValueChange={(value) => setUnit(value as IntervalUnit)} disabled={disabled}>
                <SelectTrigger className="w-32" aria-label="Interval unit">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="minutes">minutes</SelectItem>
                  <SelectItem value="hours">hours</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : (
          <fieldset className="space-y-2" disabled={disabled}>
            <legend className="text-sm font-medium leading-none">Times</legend>
            <ul className="flex flex-wrap gap-2">
              {times.map((time, index) => (
                <li key={index} className="flex items-center gap-1">
                  <Input
                    type="time"
                    value={time}
                    onChange={(e) => setTimes((prev) => prev.map((t, i) => (i === index ? e.target.value : t)))}
                    aria-label={`Time ${index + 1}`}
                    aria-invalid={timesError && parsedTimes[index] === null ? true : undefined}
                    className="w-32"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setTimes((prev) => prev.filter((_, i) => i !== index))}
                    aria-label={`Remove time ${index + 1}`}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
            {times.length < MAX_DAILY_TIMES ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setTimes((prev) => [...prev, ""])}>
                Add time
              </Button>
            ) : null}
          </fieldset>
        )}
      </div>

      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {describeSchedule(draft)}
          {enabled && mode === "DAILY_TIMES"
            ? `. A time missed by more than ${DAILY_SLOT_GRACE_MINUTES} minutes (for example during a restart) is skipped.`
            : null}
        </p>
      )}

      <dl className="grid gap-x-4 gap-y-2 border-t pt-4 text-sm sm:grid-cols-[6rem_1fr]">
        <dt className="text-muted-foreground">Last run</dt>
        <dd className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span>{formatScheduleDateTime(job.lastFinishedAt ?? job.lastStartedAt)}</span>
            {job.lastStatus ? (
              <Badge variant="outline" className={sapRunStatusClassName(job.lastStatus)}>
                {SAP_RUN_STATUS_LABELS[job.lastStatus]}
              </Badge>
            ) : null}
          </div>
          {job.lastSummary ? <p className="text-muted-foreground">{job.lastSummary}</p> : null}
        </dd>
        <dt className="text-muted-foreground">Next run</dt>
        <dd>
          {!job.enabled
            ? "Off"
            : job.continuing
              ? "Carrying on now"
              : formatScheduleDateTime(job.nextRunAt)}
        </dd>
      </dl>

      {canEdit ? (
        <div className="flex justify-end">
          <Button type="button" onClick={save} disabled={pending || !dirty}>
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
