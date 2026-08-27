import type { DashboardAttempt, DashboardEvent, DashboardSummary } from '@hooksmith/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';

const apiUrl = String(import.meta.env.VITE_API_URL ?? 'http://localhost:3001');

interface EventResponse {
  events: DashboardEvent[];
  summary: DashboardSummary;
}

const emptySummary: DashboardSummary = { delivered: 0, events: 0, failed: 0, queued: 0 };

const shortId = (value: string) => value.replace(/^evt_/, '').slice(0, 12);

const timeAgo = (timestamp: string) => {
  const elapsed = Date.now() - new Date(timestamp).getTime();
  if (elapsed < 5_000) return 'just now';
  if (elapsed < 60_000) return `${Math.floor(elapsed / 1_000)}s ago`;
  if (elapsed < 3_600_000) return `${Math.floor(elapsed / 60_000)}m ago`;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(timestamp));
};

const StatusPip = ({ status }: { status: DashboardEvent['status'] }) => (
  <span className={`status status--${status}`}>
    <span className="status__pip" />
    {status}
  </span>
);

export const App = () => {
  const [data, setData] = useState<EventResponse>({ events: [], summary: emptySummary });
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [expandedDelivery, setExpandedDelivery] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<Record<string, DashboardAttempt[]>>({});

  const loadEvents = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    try {
      const response = await fetch(`${apiUrl}/v1/events`);
      if (!response.ok) throw new Error(`Operations API returned ${response.status}.`);
      setData((await response.json()) as EventResponse);
      setError(null);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : 'Unable to reach the operations API.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadEvents();
    const timer = window.setInterval(() => void loadEvents(true), 2_000);
    return () => window.clearInterval(timer);
  }, [loadEvents]);

  const successRate = useMemo(() => {
    const settled = data.summary.delivered + data.summary.failed;
    return settled === 0 ? '—' : `${Math.round((data.summary.delivered / settled) * 100)}%`;
  }, [data.summary]);

  const sendDemoEvent = async () => {
    setPendingAction('demo');
    try {
      const response = await fetch(`${apiUrl}/v1/demo/events`, { method: 'POST' });
      if (!response.ok) throw new Error(`Demo event was rejected with ${response.status}.`);
      await loadEvents(true);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Demo event failed.');
    } finally {
      setPendingAction(null);
    }
  };

  const replay = async (deliveryId: string) => {
    setPendingAction(deliveryId);
    try {
      const response = await fetch(`${apiUrl}/v1/deliveries/${deliveryId}/replay`, {
        method: 'POST',
      });
      if (!response.ok) throw new Error(`Replay was rejected with ${response.status}.`);
      await loadEvents(true);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Replay failed.');
    } finally {
      setPendingAction(null);
    }
  };

  const toggleTrace = async (deliveryId: string) => {
    if (expandedDelivery === deliveryId) {
      setExpandedDelivery(null);
      return;
    }

    setExpandedDelivery(deliveryId);
    try {
      const response = await fetch(`${apiUrl}/v1/deliveries/${deliveryId}/attempts`);
      if (!response.ok) throw new Error(`Attempt trace returned ${response.status}.`);
      const result = (await response.json()) as { attempts: DashboardAttempt[] };
      setAttempts((current) => ({ ...current, [deliveryId]: result.attempts }));
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Attempt trace failed.');
    }
  };

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Hooksmith home">
          <span className="brand__mark" aria-hidden="true">
            H/
          </span>
          <span>HOOKSMITH</span>
        </a>
        <div className="system-state">
          <span className="system-state__pulse" />
          delivery systems online
        </div>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero__copy">
            <p className="eyebrow">SIRBRIANS_FORGE // SYSTEM 01</p>
            <h1>
              Webhooks fail.
              <br />
              <span>Hooksmith remembers.</span>
            </h1>
            <p className="hero__lede">
              Signed ingestion, durable idempotency, queued delivery, exponential retries, and
              operator-controlled replay in one observable pipeline.
            </p>
            <div className="hero__actions">
              <button
                className="button button--primary"
                onClick={() => void sendDemoEvent()}
                disabled={pendingAction === 'demo'}
              >
                {pendingAction === 'demo' ? 'Forging event…' : 'Forge demo event'}
                <span aria-hidden="true">↗</span>
              </button>
              <a className="button button--secondary" href="#event-ledger">
                Inspect ledger
              </a>
            </div>
          </div>

          <div className="pipeline" aria-label="Delivery pipeline">
            <div className="pipeline__header">
              <span>DELIVERY_PIPELINE</span>
              <span className="pipeline__clock">LIVE</span>
            </div>
            {[
              ['01', 'verify signature', 'HMAC SHA-256'],
              ['02', 'deduplicate', 'POSTGRES UNIQUE'],
              ['03', 'queue delivery', 'REDIS + BULLMQ'],
              ['04', 'retry + replay', 'EXPONENTIAL'],
            ].map(([index, title, detail]) => (
              <div className="pipeline__row" key={index}>
                <span className="pipeline__index">{index}</span>
                <strong>{title}</strong>
                <span>{detail}</span>
              </div>
            ))}
            <div className="pipeline__trace" aria-hidden="true" />
          </div>
        </section>

        <section className="metrics" aria-label="Delivery summary">
          {[
            ['EVENTS INGESTED', data.summary.events],
            ['DELIVERED', data.summary.delivered],
            ['IN FLIGHT', data.summary.queued],
            ['SUCCESS RATE', successRate],
          ].map(([label, value]) => (
            <div className="metric" key={label}>
              <span>{label}</span>
              <strong>{isLoading ? '···' : value}</strong>
            </div>
          ))}
        </section>

        <section className="ledger" id="event-ledger">
          <div className="section-heading">
            <div>
              <p className="eyebrow">POSTGRES // SOURCE OF TRUTH</p>
              <h2>Event ledger</h2>
            </div>
            <p>
              Refreshes every two seconds. Replays create a new delivery attempt without duplicating
              the original event.
            </p>
          </div>

          {error ? (
            <div className="notice notice--error">
              <strong>Connection interrupted.</strong>
              <span>{error}</span>
              <button onClick={() => void loadEvents()}>Retry</button>
            </div>
          ) : null}

          <div className="event-list">
            <div className="event-list__head" aria-hidden="true">
              <span>EVENT</span>
              <span>PROVIDER</span>
              <span>STATUS</span>
              <span>ATTEMPTS</span>
              <span>RECEIVED</span>
              <span>ACTION</span>
            </div>

            {!isLoading && data.events.length === 0 ? (
              <div className="empty-state">
                <span>NO EVENTS RECORDED</span>
                <p>Forge a signed demo event to watch the complete delivery path run.</p>
              </div>
            ) : null}

            {data.events.map((event) => (
              <article className="event-row" key={event.id}>
                <div className="event-row__identity" data-label="EVENT">
                  <strong>{event.eventType}</strong>
                  <code>{shortId(event.externalId)}</code>
                </div>
                <span data-label="PROVIDER">{event.provider}</span>
                <div data-label="STATUS">
                  <StatusPip status={event.status} />
                </div>
                <span data-label="ATTEMPTS">{event.delivery?.attemptCount ?? 0}</span>
                <span data-label="RECEIVED">{timeAgo(event.receivedAt)}</span>
                <div className="event-row__actions" data-label="ACTION">
                  {event.delivery ? (
                    <>
                      <button
                        className="replay"
                        onClick={() => void toggleTrace(event.delivery!.id)}
                      >
                        {expandedDelivery === event.delivery.id ? 'CLOSE' : 'TRACE'}
                      </button>
                      <button
                        className="replay"
                        disabled={
                          pendingAction === event.delivery.id ||
                          ['queued', 'processing'].includes(event.delivery.status)
                        }
                        onClick={() => void replay(event.delivery!.id)}
                      >
                        {pendingAction === event.delivery.id ? 'QUEUING…' : 'REPLAY ↻'}
                      </button>
                    </>
                  ) : (
                    '—'
                  )}
                </div>
                {event.delivery?.lastError ? (
                  <p className="event-row__error">{event.delivery.lastError}</p>
                ) : null}
                {event.delivery && expandedDelivery === event.delivery.id ? (
                  <div className="attempt-trace">
                    <p>ATTEMPT_TRACE // {shortId(event.delivery.id)}</p>
                    {(attempts[event.delivery.id] ?? []).length === 0 ? (
                      <span>No delivery attempts recorded yet.</span>
                    ) : (
                      (attempts[event.delivery.id] ?? []).map((attempt) => (
                        <div className="attempt" key={attempt.id}>
                          <strong>#{attempt.attemptNumber}</strong>
                          <span>{attempt.statusCode ?? 'ERR'}</span>
                          <span>{attempt.durationMs}ms</span>
                          <span>{timeAgo(attempt.createdAt)}</span>
                          <code>{attempt.error ?? attempt.responseBody ?? 'No response body'}</code>
                        </div>
                      ))
                    )}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </section>

        <section className="principles">
          <div>
            <p className="eyebrow">DESIGN PRINCIPLES</p>
            <h2>Failure is part of the interface.</h2>
          </div>
          <div className="principles__grid">
            <article>
              <span>01</span>
              <h3>Verify before trust</h3>
              <p>
                Signatures are checked against the exact request bytes using constant-time
                comparison.
              </p>
            </article>
            <article>
              <span>02</span>
              <h3>Persist before queue</h3>
              <p>
                The event ledger commits before asynchronous work begins, preserving recoverability.
              </p>
            </article>
            <article>
              <span>03</span>
              <h3>Operate the failure</h3>
              <p>Every attempt leaves evidence. Failed deliveries remain visible and replayable.</p>
            </article>
          </div>
        </section>
      </main>

      <footer>
        <span>HOOKSMITH / 2026</span>
        <span>BUILT IN QUEENS, NY</span>
        <span>AT-LEAST-ONCE DELIVERY</span>
      </footer>
    </div>
  );
};
