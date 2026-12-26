export interface LimitBounds {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const NEW_LIMIT_BOUNDS: LimitBounds = { min: 0, max: 100, step: 5 };
export const REVIEW_LIMIT_BOUNDS: LimitBounds = { min: 0, max: 500, step: 25 };

export type StepDirection = 1 | -1;

export const stepLimit = (value: number, direction: StepDirection, bounds: LimitBounds): number => {
  if (!Number.isFinite(value)) {
    return bounds.min;
  }

  const next =
    direction === 1
      ? Math.floor(value / bounds.step) * bounds.step + bounds.step
      : Math.ceil(value / bounds.step) * bounds.step - bounds.step;

  return Math.min(Math.max(next, bounds.min), bounds.max);
};

export const isAtMin = (value: number, bounds: LimitBounds): boolean =>
  !Number.isFinite(value) || value <= bounds.min;

export const isAtMax = (value: number, bounds: LimitBounds): boolean => value >= bounds.max;
