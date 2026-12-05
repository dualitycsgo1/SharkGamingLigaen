const expired=(now,receivedAt,limit)=>!Number.isFinite(now)||!Number.isFinite(receivedAt)||receivedAt<=0||now<receivedAt||now-receivedAt>limit;

// Metadata describes the production; only local telemetry can make in-game
// values stale. Keep the two signals separate even during a VPS outage.
export function hudFreshness({now=Date.now(),telemetryAt=0,metadataAt=0}={}){
 return {localStale:expired(now,telemetryAt,5000),metadataStale:expired(now,metadataAt,15000)};
}
