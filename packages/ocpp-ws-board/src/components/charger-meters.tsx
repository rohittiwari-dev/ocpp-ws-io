import {
  IconAlertOctagon,
  IconAlertTriangle,
  IconBolt,
  IconCircleCheck,
} from "@tabler/icons-react";
import { EnergyHeatmap } from "@/components/energy-heatmap";
import { PowerChart } from "@/components/power-chart";
import { useResource } from "@/hooks/use-resource";
import { time } from "@/lib/export";
import {
  connectorLabel,
  kw,
  kwh,
  orderConnectors,
  type StatusTone,
  seriesSlots,
  statusTone,
  whole,
} from "@/lib/meters";
import type { ChargerMeters, ChargingSession, ConnectorMeter } from "@/types";

/** Meter readings change every few seconds to minutes; this keeps the tab current without heavy polling. */
const REFRESH_MS = 15_000;
const MINUTE_MS = 60_000;

const TONE_ICON: Record<StatusTone, typeof IconBolt> = {
  good: IconCircleCheck,
  active: IconBolt,
  warning: IconAlertTriangle,
  critical: IconAlertOctagon,
};

function StatusLabel({ meter }: { meter: ConnectorMeter }) {
  if (!meter.status)
    return <span className="meters-status">No status yet</span>;
  const tone = statusTone(meter.status);
  const Icon = TONE_ICON[tone];
  return (
    <span className={`meters-status is-${tone}`}>
      <Icon size={13} aria-hidden="true" />
      {meter.status}
      {meter.errorCode ? `, ${meter.errorCode}` : ""}
    </span>
  );
}

function ConnectorTile({
  meter,
  unit,
  slot,
}: {
  meter: ConnectorMeter;
  unit: ChargerMeters["unit"];
  slot: number | undefined;
}) {
  const figures = [
    meter.energyKwh === null ? null : ["Energy register", kwh(meter.energyKwh)],
    meter.currentA === null ? null : ["Current", whole(meter.currentA, "A")],
    meter.voltageV === null ? null : ["Voltage", whole(meter.voltageV, "V")],
    meter.socPercent === null
      ? null
      : ["EV charge", whole(meter.socPercent, "%")],
    meter.activeTransaction === null
      ? null
      : ["Transaction", meter.activeTransaction],
  ].filter((figure): figure is string[] => figure !== null);
  return (
    <article
      className="meters-tile"
      aria-label={connectorLabel(meter.id, unit)}
    >
      <header>
        <h4>
          {slot !== undefined && (
            <span
              className="meters-line-key"
              style={{ background: `var(--series-${slot})` }}
              aria-hidden="true"
            />
          )}
          {connectorLabel(meter.id, unit)}
        </h4>
        <StatusLabel meter={meter} />
      </header>
      {meter.powerKw === null ? (
        <p className="meters-note">
          {meter.readAt ? "No reading in the last hour." : "No meter readings."}
        </p>
      ) : (
        <p className="meters-hero">{kw(meter.powerKw)}</p>
      )}
      {meter.powerSource === "derived" && (
        <p className="meters-note">Worked out from the energy register.</p>
      )}
      {figures.length > 0 && (
        <dl>
          {figures.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {meter.readAt && <p className="meters-note">Read {time(meter.readAt)}</p>}
    </article>
  );
}

function ended(session: ChargingSession): string {
  if (session.endedAt) return time(session.endedAt);
  return session.startedAt ? "Charging" : "Not stored";
}

function minutesBetween(from: string, to: string) {
  return Math.round((Date.parse(to) - Date.parse(from)) / MINUTE_MS);
}

/** The Meters tab of a charger: what its stored messages say about power and energy. */
export function ChargerMeters({ identity }: { identity: string }) {
  const offset = -new Date().getTimezoneOffset();
  const meters = useResource<ChargerMeters>(
    `/connections/${encodeURIComponent(identity)}/meters?offset=${offset}`,
    REFRESH_MS,
  );
  if (meters.error && !meters.data)
    return (
      <p className="meters-empty">Could not read the meters: {meters.error}</p>
    );
  const data = meters.data;
  if (!data)
    return <p className="meters-empty">Reading the stored messages...</p>;
  if (data.connectors.length === 0 && !data.station)
    return (
      <p className="meters-empty">
        No meter data yet.{" "}
        {data.node ? `The board of node ${data.node}` : "The board"} fills this
        tab from the MeterValues, StatusNotification, transaction and
        BootNotification messages it still holds for this charger.
      </p>
    );

  const slots = seriesSlots(data.connectors.map((meter) => meter.id));
  const charted = new Set(data.power.map((series) => series.connector));
  const derived = data.connectors.some(
    (meter) => meter.powerSource === "derived",
  );
  const { station, coverage } = data;

  return (
    <div className="meters">
      <section className="meters-panel">
        <div className="meters-panel-head">
          <h3>Charger</h3>
          {coverage.from && coverage.to && (
            <p className="meters-note">
              From {coverage.readings} meter readings in {coverage.messages}{" "}
              stored messages, {time(coverage.from)} to {time(coverage.to)}.
              Older messages have left the board's store.
            </p>
          )}
          {data.node && (
            <p className="meters-note">
              Built by the board of node <strong>{data.node}</strong>, where
              this charger is connected.
            </p>
          )}
        </div>
        {station ? (
          <dl className="meters-station">
            <div>
              <dt>Vendor</dt>
              <dd>{station.vendor ?? "Not sent"}</dd>
            </div>
            <div>
              <dt>Model</dt>
              <dd>{station.model ?? "Not sent"}</dd>
            </div>
            <div>
              <dt>Firmware</dt>
              <dd>{station.firmwareVersion ?? "Not sent"}</dd>
            </div>
            <div>
              <dt>Serial number</dt>
              <dd>{station.serialNumber ?? "Not sent"}</dd>
            </div>
          </dl>
        ) : (
          <p className="meters-note">
            No BootNotification among the stored messages.
          </p>
        )}
        <div className="meters-tiles">
          {orderConnectors(data.connectors.map((meter) => meter.id))
            .flatMap((id) => {
              const meter = data.connectors.find((item) => item.id === id);
              return meter ? [meter] : [];
            })
            .map((meter) => (
              <ConnectorTile
                key={meter.id}
                meter={meter}
                unit={data.unit}
                slot={charted.has(meter.id) ? slots.get(meter.id) : undefined}
              />
            ))}
        </div>
      </section>

      <section className="meters-panel">
        <div className="meters-panel-head">
          <h3>Power, last 24 hours</h3>
          <p className="meters-note">
            Average per 5 minutes.
            {derived
              ? " Where a charger sends only its energy register, power is worked out from the change between readings."
              : ""}
          </p>
        </div>
        {data.power.length > 0 ? (
          <PowerChart
            power={data.power}
            slots={slots}
            unit={data.unit}
            hours={data.heatmap.hours}
          />
        ) : (
          <p className="meters-note">
            No power or energy readings in the last 24 hours.
          </p>
        )}
      </section>

      <section className="meters-panel">
        <div className="meters-panel-head">
          <h3>Energy per hour, last 24 hours</h3>
          <p className="meters-note">
            From the energy register. Energy between two readings is spread
            evenly over the time between them.
          </p>
        </div>
        {data.heatmap.rows.length > 0 ? (
          <EnergyHeatmap heatmap={data.heatmap} unit={data.unit} />
        ) : (
          <p className="meters-note">No energy register readings yet.</p>
        )}
      </section>

      <section className="meters-panel">
        <div className="meters-panel-head">
          <h3>Charging sessions</h3>
        </div>
        {data.sessions.length > 0 ? (
          <div className="meters-table-scroll">
            <table className="meters-sessions">
              <thead>
                <tr>
                  <th scope="col">Transaction</th>
                  <th scope="col">
                    {data.unit === "evse" ? "EVSE" : "Connector"}
                  </th>
                  <th scope="col">Started</th>
                  <th scope="col">Ended</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Energy</th>
                  <th scope="col">Stop reason</th>
                  <th scope="col">ID tag</th>
                </tr>
              </thead>
              <tbody>
                {data.sessions.map((session) => (
                  <tr key={session.transactionId}>
                    <td>
                      <code>{session.transactionId}</code>
                    </td>
                    <td>{session.connector ?? "Unknown"}</td>
                    <td>
                      {session.startedAt
                        ? time(session.startedAt)
                        : "Not stored"}
                    </td>
                    <td>{ended(session)}</td>
                    <td>
                      {session.startedAt && session.endedAt
                        ? `${minutesBetween(session.startedAt, session.endedAt)} min`
                        : ""}
                    </td>
                    <td>
                      {session.energyKwh === null ? "" : kwh(session.energyKwh)}
                    </td>
                    <td>{session.stopReason ?? ""}</td>
                    <td>{session.idTag ? <code>{session.idTag}</code> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="meters-note">
            No transactions among the stored messages.
          </p>
        )}
      </section>
    </div>
  );
}
