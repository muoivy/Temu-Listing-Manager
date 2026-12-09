import { DEFAULT_TIMING } from './config';
import { AppError } from './errors';
import type { TimingSettings } from './types';

const isDelay=(value:unknown,max:number):value is number=>typeof value==='number' && Number.isInteger(value) && value>=1_000 && value<=max;

/** Legacy snapshots get useful defaults; out-of-range stored values are not trusted. */
export function normalizeTiming(value:unknown):TimingSettings {
  const source=value && typeof value==='object'?value as Partial<TimingSettings>:{};
  return {
    stepDelayMs:isDelay(source.stepDelayMs,60_000)?source.stepDelayMs:DEFAULT_TIMING.stepDelayMs,
    itemDelayMs:isDelay(source.itemDelayMs,300_000)?source.itemDelayMs:DEFAULT_TIMING.itemDelayMs
  };
}

export function validateTiming(value:unknown):TimingSettings {
  if(!value || typeof value!=='object') throw new AppError('TIMING_INVALID','Enter both delay values in seconds.');
  const source=value as Partial<TimingSettings>;
  if(!isDelay(source.stepDelayMs,60_000) || !isDelay(source.itemDelayMs,300_000)) {
    throw new AppError('TIMING_INVALID','Step delay must be 1–60 seconds; item delay must be 1–300 seconds.');
  }
  return {stepDelayMs:source.stepDelayMs,itemDelayMs:source.itemDelayMs};
}
