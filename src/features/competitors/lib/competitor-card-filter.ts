import type { CompetitorObservationDto } from "@/features/competitors/services/competitor.service";

export const COMPETITOR_CARD_FILTERS = ["this-month", "competitors", "priced"] as const;

export type CompetitorCardFilter = (typeof COMPETITOR_CARD_FILTERS)[number];

/**
 * Rows behind each Market Survey card. `observations` must be newest first, so the
 * competitors card keeps the latest observation of each competitor.
 */
export function filterCompetitorObservations(
  observations: CompetitorObservationDto[],
  filter: CompetitorCardFilter | undefined,
  now: Date = new Date(),
): CompetitorObservationDto[] {
  switch (filter) {
    case undefined:
      return observations;
    case "this-month": {
      // Same month start the card count uses.
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      return observations.filter((row) => new Date(row.observedAt).getTime() >= monthStart);
    }
    case "competitors": {
      const seen = new Set<string>();
      return observations.filter((row) => {
        if (seen.has(row.competitorId)) return false;
        seen.add(row.competitorId);
        return true;
      });
    }
    case "priced":
      return observations.filter((row) => row.price != null);
    default: {
      const exhaustive: never = filter;
      return exhaustive;
    }
  }
}
