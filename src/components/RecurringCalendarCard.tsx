import { useMemo, useState } from 'react';
import { unsanitizeDisplay } from '../security/sanitize';
import {
  buildCashflowForecast,
  exportRecurringToIcs,
  type ForecastHorizonDays,
} from '../services/cashflowInsights';
import type { RecurringItem } from '../types/finance';
import { formatCurrency } from '../utils/calculations';
import '../styles/wealth.css';

export interface RecurringCalendarCardProps {
  openingBalanceSgd: number;
  recurring: RecurringItem[];
  referenceDate?: string;
}

const HORIZONS: ForecastHorizonDays[] = [30, 60, 90];
const VIEW_W = 640;
const VIEW_H = 180;
const PAD = 16;

function triggerDownload(ics: string, referenceDate: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = href;
  anchor.download = `meridian-bills-${referenceDate}.ics`;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  // Defer revoke: revoking synchronously after click() can cancel the download
  // in some engines, and this PWA targets mobile Safari. Matches the existing
  // hardened helpers in BankImportModal and financeStore.
  setTimeout(() => {
    URL.revokeObjectURL(href);
  }, 1000);
}

export function RecurringCalendarCard({
  openingBalanceSgd,
  recurring,
  referenceDate,
}: RecurringCalendarCardProps) {
  const [horizonDays, setHorizonDays] = useState<ForecastHorizonDays>(30);
  const [thresholdInput, setThresholdInput] = useState('0');
  const parsedThreshold = Number(thresholdInput.trim());
  const thresholdSgd =
    thresholdInput.trim() !== '' && Number.isFinite(parsedThreshold)
      ? parsedThreshold
      : 0;

  const forecast = useMemo(
    () =>
      buildCashflowForecast({
        openingBalanceSgd,
        recurring,
        referenceDate,
        horizonDays,
        thresholdSgd,
      }),
    [openingBalanceSgd, recurring, referenceDate, horizonDays, thresholdSgd],
  );

  // Scale the Y axis to the actual balance range (plus a little headroom)
  // rather than anchoring to zero: a healthy balance dwarfs the day-to-day
  // swing, and including 0 flattened the runway into a featureless line.
  const chart = useMemo(() => {
    if (forecast.days.length === 0) {
      return { points: '', thresholdY: null as number | null };
    }
    const balances = [
      forecast.openingBalanceSgd,
      ...forecast.days.map((d) => d.balanceSgd),
    ];
    const rawMin = Math.min(...balances);
    const rawMax = Math.max(...balances);
    const headroom = Math.max((rawMax - rawMin) * 0.15, 1);
    const min = rawMin - headroom;
    const max = rawMax + headroom;
    const span = max - min || 1;
    const innerW = VIEW_W - PAD * 2;
    const innerH = VIEW_H - PAD * 2;

    const points = forecast.days
      .map((day, index) => {
        const x = PAD + (innerW * index) / Math.max(1, forecast.days.length - 1);
        const y = PAD + innerH - ((day.balanceSgd - min) / span) * innerH;
        return `${x.toFixed(2)},${y.toFixed(2)}`;
      })
      .join(' ');

    const thresholdInView =
      (thresholdSgd >= min && thresholdSgd <= max) ||
      forecast.firstBreachDate !== null;
    const rawThresholdY =
      PAD + innerH - ((thresholdSgd - min) / span) * innerH;
    const thresholdY = thresholdInView
      ? Math.max(PAD, Math.min(VIEW_H - PAD, rawThresholdY))
      : null;

    return { points, thresholdY };
  }, [forecast, thresholdSgd]);

  const upcoming = forecast.days.filter((d) => d.outflowSgd > 0 || d.inflowSgd > 0);

  const handleExport = () => {
    const ics = exportRecurringToIcs({
      recurring,
      referenceDate: referenceDate ?? forecast.days[0]?.date,
      horizonDays,
    });
    triggerDownload(ics, forecast.days[0]?.date ?? 'today');
  };

  return (
    <section
      id="card-recurring-calendar"
      className="card forecast-card"
      aria-label="30/60/90-Day Bill Calendar"
    >
      <div className="forecast-header">
        <h2 className="section-heading">Bill Calendar</h2>
        <div className="forecast-horizons" role="group" aria-label="Forecast horizon">
          {HORIZONS.map((h) => (
            <button
              key={h}
              type="button"
              className={`pill${horizonDays === h ? ' is-active' : ''}`}
              aria-pressed={horizonDays === h}
              onClick={() => setHorizonDays(h)}
            >
              {h}d
            </button>
          ))}
        </div>
      </div>

      <label className="forecast-threshold">
        <span>Alert below</span>
        <input
          id="input-forecast-threshold"
          className="field-input"
          type="number"
          value={thresholdInput}
          onChange={(e) => setThresholdInput(e.target.value)}
        />
      </label>

      <svg
        id="forecast-balance-svg"
        className="forecast-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        role="img"
        aria-label={`Projected balance over ${horizonDays} days`}
        preserveAspectRatio="none"
      >
        {chart.thresholdY !== null ? (
          <line
            className="forecast-threshold-line"
            x1={PAD}
            x2={VIEW_W - PAD}
            y1={chart.thresholdY}
            y2={chart.thresholdY}
          />
        ) : null}
        <polyline className="forecast-line" points={chart.points} />
      </svg>

      <div className="forecast-stats">
        <span className="stealth-value">
          Low {formatCurrency(forecast.minBalanceSgd)}
        </span>
        <span className="stealth-value">
          Now {formatCurrency(forecast.openingBalanceSgd)}
        </span>
      </div>

      {forecast.firstBreachDate ? (
        <p className="forecast-breach">
          Balance drops below{' '}
          <span className="stealth-value">{formatCurrency(thresholdSgd)}</span> on{' '}
          {forecast.firstBreachDate}.
        </p>
      ) : null}

      {upcoming.length === 0 ? (
        <p className="forecast-empty">
          No active recurring items scheduled in the next {horizonDays} days.
        </p>
      ) : (
        <ul className="forecast-timeline">
          {upcoming.map((day) => {
            const eventNames = day.events
              .map((evt) => unsanitizeDisplay(evt.name))
              .join(', ');
            return (
              <li key={day.date}>
                <div className="forecast-day-left">
                  <span className="forecast-date">{day.date}</span>
                  {eventNames ? (
                    <span className="forecast-event-names" title={eventNames}>
                      {eventNames}
                    </span>
                  ) : null}
                </div>
                <div className="forecast-day-amounts">
                  {day.outflowSgd > 0 ? (
                    <span className="stealth-value text-neg">
                      -{formatCurrency(day.outflowSgd)}
                    </span>
                  ) : null}
                  {day.inflowSgd > 0 ? (
                    <span className="stealth-value text-pos">
                      +{formatCurrency(day.inflowSgd)}
                    </span>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <button
        id="btn-export-recurring-ics"
        type="button"
        className="btn btn-secondary btn-full"
        onClick={handleExport}
      >
        Export .ics
      </button>
    </section>
  );
}
