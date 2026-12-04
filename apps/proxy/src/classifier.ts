export type PriorityTier = "CRITICAL" | "STANDARD" | "BACKGROUND";

export interface TierDecision {
    tier: PriorityTier;
    reservationRatio: number;
    tierLimit: number;
}

const RESERVATION_RATIOS: Record<PriorityTier, number> = {
    CRITICAL: 1.0,
    STANDARD: 0.85,
    BACKGROUND: 0.65,
};

export function classifyRequest(
    path: string,
    priorityHeader?: string
): PriorityTier {
    const normalized = priorityHeader?.toUpperCase();
    if (
        normalized === "CRITICAL" ||
        normalized === "STANDARD" ||
        normalized === "BACKGROUND"
    ) {
        return normalized;
    }

    if (path.startsWith("/api/checkout") || path.startsWith("/api/pay")) {
        return "CRITICAL";
    }
    if (
        path.startsWith("/api/analytics") ||
        path.startsWith("/api/recommendations")
    ) {
        return "BACKGROUND";
    }
    return "STANDARD";
}

export function getTierLimit(
    tier: PriorityTier,
    aimdLimit: number
): TierDecision {
    const reservationRatio = RESERVATION_RATIOS[tier];
    const tierLimit = Math.max(1, Math.floor(aimdLimit * reservationRatio));
    return { tier, reservationRatio, tierLimit };
}