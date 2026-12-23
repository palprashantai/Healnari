import {
  computeFertilityPrediction,
  computeQuickEstimate,
} from './fertility-prediction.util';

describe('cycle prediction calculations', () => {
  it('uses actual starts and rounds a fractional mean to the nearest prediction date', () => {
    const result = computeFertilityPrediction(
      [
        { log_date: '2026-01-01', flow: 'Medium' },
        { log_date: '2026-01-02', flow: 'Medium' },
        { log_date: '2026-01-29', flow: 'Medium' },
        { log_date: '2026-01-30', flow: 'Medium' },
        { log_date: '2026-02-28', flow: 'Medium' },
      ],
      false,
    );

    expect(result.cycleStats.meanLength).toBe(29);
    expect(result.nextPeriodEstimate).toBe('2026-03-29');
  });

  it('does not return a prediction from a single actual period start', () => {
    const result = computeFertilityPrediction(
      [
        { log_date: '2026-05-01', flow: 'Light' },
        { log_date: '2026-05-02', flow: 'Light' },
      ],
      false,
    );

    expect(result.classification).toBe('insufficient_data');
    expect(result.nextPeriodEstimate).toBeNull();
  });

  it('counts elapsed bleeding days when one flow log is missing inside a period', () => {
    const result = computeFertilityPrediction(
      [
        { log_date: '2026-01-01', flow: 'Medium' },
        { log_date: '2026-01-02', flow: 'Medium' },
        { log_date: '2026-01-04', flow: 'Light' },
        { log_date: '2026-01-29', flow: 'Medium' },
        { log_date: '2026-01-30', flow: 'Medium' },
        { log_date: '2026-01-31', flow: 'Light' },
      ],
      false,
    );

    expect(result.periodDurationDays).toBe(4);
  });

  it('keeps manual baseline calculations marked as estimates', () => {
    const result = computeQuickEstimate('2026-01-01', 5, 30, false);

    expect(result.source).toBe('manual');
    expect(result.nextPeriodEstimate).toBe('2026-01-31');
    expect(result.estimatedOvulationDate).toBe('2026-01-17');
    expect(result.fertileWindow).toEqual(['2026-01-12', '2026-01-17']);
  });

  it('handles leap-day period dates without local-time drift', () => {
    const result = computeQuickEstimate('2024-02-29', 5, 28, false);
    expect(result.nextPeriodEstimate).toBe('2024-03-28');
  });

  it('does not classify PCOS or long/short manual cycles as regular and warns against contraception use', () => {
    const pcosManual = computeQuickEstimate('2026-01-01', 5, 28, true);
    expect(pcosManual.classification).toBe('irregular');
    expect(pcosManual.confidenceScore).toBe(0.35);
    expect(pcosManual.message.toLowerCase()).toContain('prevent pregnancy');

    const longManual = computeQuickEstimate('2026-01-01', 5, 45, false);
    expect(longManual.classification).toBe('irregular');
    expect(longManual.confidenceScore).toBe(0.35);
  });
});
