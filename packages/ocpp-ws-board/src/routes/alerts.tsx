import { IconBell, IconSend } from "@tabler/icons-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Empty,
  Feedback,
  PageHeading,
  Refresh,
  Status,
} from "@/components/workspace";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api";
import { useCanOperate } from "@/lib/auth";
import { time } from "@/lib/export";
import { plural } from "@/lib/utils";
import type { AlertRecord, AlertRule } from "@/types";
import type { AlertsInfo, WebhookTestResult } from "@/types/operations";

const REFRESH_MS = 10_000;
const SECOND_MS = 1000;
const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;

const RULE_LABELS: Record<AlertRule, string> = {
  offline: "Charger offline",
  errorRate: "Error rate",
  authFailures: "Authentication failures",
};

const SETUP = `createBoard({
  alerts: {
    offline: { afterMs: 5 * 60_000 },
    errorRate: { percent: 20 },
    authFailures: { count: 10 },
    webhooks: [{ url: process.env.ALERT_WEBHOOK_URL, secret: process.env.ALERT_WEBHOOK_SECRET }],
  },
});`;

function duration(ms: number) {
  if (ms >= HOUR_MS)
    return `${Math.floor(ms / HOUR_MS)} h ${Math.floor((ms % HOUR_MS) / MINUTE_MS)} min`;
  if (ms >= MINUTE_MS) return `${Math.floor(ms / MINUTE_MS)} min`;
  return `${Math.floor(ms / SECOND_MS)} s`;
}

const FORMATS: Record<AlertRecord["unit"], (value: number) => string> = {
  ms: duration,
  percent: (value) => `${value}%`,
  count: (value) => String(value),
};

function Subject({ alert }: { alert: AlertRecord }) {
  if (alert.rule === "authFailures") return <span>This node</span>;
  return (
    <Link to={`/connection/view/${encodeURIComponent(alert.subject)}`}>
      {alert.subject}
    </Link>
  );
}

function AlertTable({
  alerts,
  resolved,
}: {
  alerts: AlertRecord[];
  resolved: boolean;
}) {
  return (
    <div className="table-panel">
      <div className="table-scroll">
        <table className="telemetry-sample-table">
          <thead>
            <tr>
              <th>Rule</th>
              <th>Charger</th>
              <th>{resolved ? "Last value" : "Now"}</th>
              <th>Threshold</th>
              <th>Fired</th>
              {resolved && <th>Resolved</th>}
              <th>Message</th>
            </tr>
          </thead>
          <tbody>
            {alerts.map((alert) => (
              <tr key={alert.id}>
                <td>
                  <span
                    className={
                      alert.severity === "critical" && !resolved
                        ? "text-rose"
                        : undefined
                    }
                  >
                    {RULE_LABELS[alert.rule]}
                  </span>
                </td>
                <td>
                  <Subject alert={alert} />
                </td>
                <td>{FORMATS[alert.unit](alert.value)}</td>
                <td>{FORMATS[alert.unit](alert.threshold)}</td>
                <td>{time(alert.firedAt)}</td>
                {resolved && (
                  <td>{alert.resolvedAt ? time(alert.resolvedAt) : ""}</td>
                )}
                <td>{alert.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AlertsPage() {
  const resource = useResource<AlertsInfo>("/alerts", REFRESH_MS);
  const canOperate = useCanOperate();
  const [testing, setTesting] = useState(false);
  const [results, setResults] = useState<WebhookTestResult[] | null>(null);
  const [testError, setTestError] = useState("");
  const info = resource.data;
  const openCount = info?.open.length ?? 0;

  const sendTest = async () => {
    setTesting(true);
    setTestError("");
    try {
      const answer = await api.post<{ results: WebhookTestResult[] }>(
        "/alerts/webhooks/test",
      );
      setResults(answer.results);
    } catch (failure) {
      setTestError(
        failure instanceof Error ? failure.message : "The test failed",
      );
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <PageHeading
        title="Alerts"
        description="Rules the server checks on a timer, whether or not anyone has the board open. Webhooks get each alert that fires or resolves."
      >
        {info?.configured && (
          <Status tone={openCount > 0 ? "rose" : "mint"}>
            {openCount > 0
              ? `${plural(openCount, "open alert")}`
              : "No open alerts"}
          </Status>
        )}
        <Refresh onClick={resource.refresh} />
        {canOperate && info?.configured && info.webhooks.length > 0 && (
          <button
            type="button"
            className="button"
            disabled={testing}
            onClick={() => void sendTest()}
          >
            <IconSend size={16} />
            Send test webhook
          </button>
        )}
      </PageHeading>

      <Feedback {...resource} retry={resource.refresh} />

      {testError && (
        <p className="text-rose" role="alert">
          {testError}
        </p>
      )}
      {results && (
        <ul className="alert-test-results" aria-label="Webhook test results">
          {results.map((result) => (
            <li
              key={result.origin}
              className={result.ok ? undefined : "text-rose"}
            >
              {result.origin}:{" "}
              {result.ok ? `answered ${result.status}` : result.error}
            </li>
          ))}
        </ul>
      )}

      {info && !info.configured && (
        <Empty title="No alert rules">
          Alerts are set in the board's options and checked on the server.
          <code className="alert-setup">{SETUP}</code>
        </Empty>
      )}

      {info?.configured && (
        <>
          <section className="settings-section" aria-label="Rules">
            <div className="alert-rules">
              {info.rules.map((rule) => (
                <div className="workspace-env-card" key={rule.rule}>
                  <span className="env-label">{RULE_LABELS[rule.rule]}</span>
                  <strong className="env-val">
                    {FORMATS[rule.unit](rule.threshold)}
                  </strong>
                  <span className="env-sub text-muted-foreground">
                    {rule.windowMs
                      ? `Within ${duration(rule.windowMs)}`
                      : "Since the charger left"}
                    {rule.minAnswers
                      ? `, once a charger has ${rule.minAnswers} answers`
                      : ""}
                  </span>
                </div>
              ))}
              <div className="workspace-env-card">
                <span className="env-label">Webhooks</span>
                <strong className="env-val">
                  {plural(info.webhooks.length, "webhook")}
                </strong>
                <span className="env-sub text-muted-foreground">
                  {info.webhooks.map((hook) => hook.origin).join(", ") ||
                    "None configured"}
                </span>
              </div>
            </div>
          </section>

          <h2 className="alert-heading">
            <IconBell size={18} /> Open
          </h2>
          {info.open.length ? (
            <AlertTable alerts={info.open} resolved={false} />
          ) : (
            <Empty title="No open alerts">
              Checked every {duration(info.evaluateEveryMs ?? REFRESH_MS)}.
            </Empty>
          )}

          <h2 className="alert-heading">Resolved</h2>
          {info.resolved.length ? (
            <AlertTable alerts={info.resolved} resolved />
          ) : (
            <Empty title="Nothing resolved yet">
              Resolved alerts are kept here, the newest 200.
            </Empty>
          )}
        </>
      )}
    </>
  );
}
