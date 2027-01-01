import { vi } from 'vitest';

// The command leaves the year out of this year's dates, and the tests' dates are of 2026.
vi.useFakeTimers({ now: new Date('2026-12-15T12:00:00Z'), toFake: ['Date'] });
