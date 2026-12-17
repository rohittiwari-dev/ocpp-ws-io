import {
  IconActivity,
  IconAlertTriangle,
  IconPlug,
  IconRoute,
  IconServer,
  IconTerminal2,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Empty,
  Export,
  Feedback,
  PageHeading,
  Refresh,
  Search,
  Status,
} from "@/components/workspace";
import { useResource } from "@/hooks/use-resource";
import { useCanOperate } from "@/lib/auth";
import { layoutClusterGraph } from "@/lib/cluster-graph";
import { time } from "@/lib/export";
import { plural } from "@/lib/utils";
import type { ClusterGraph, ClusterGraphCharger } from "@/types";

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return reduced;
}

function truncateText(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function chargerTrafficLabel(charger: ClusterGraphCharger): string {
  const { recentMessages, totalMessages, errors } = charger.activity;
  const base =
    recentMessages > 0
      ? `${recentMessages} msg/60s`
      : totalMessages > 0
        ? `${totalMessages} total`
        : "Idle";
  return errors > 0 ? `${base} · ${errors} err` : base;
}

export default function ClusterPage() {
  const resource = useResource<ClusterGraph>("/cluster", 5000);
  const navigate = useNavigate();
  const canOperate = useCanOperate();
  const reducedMotion = useReducedMotion();

  const [selectedNode, setSelectedNode] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);

  const data = resource.data;

  const filteredGraph = useMemo<ClusterGraph | null>(() => {
    if (!data) return null;
    const query = search.trim().toLowerCase();
    const visibleNodes = data.nodes
      .filter((node) => selectedNode === "all" || node.node === selectedNode)
      .map((node) => {
        const chargers = node.chargers.filter((charger) => {
          if (activeOnly && charger.activity.recentMessages === 0) return false;
          if (!query) return true;
          return (
            charger.identity.toLowerCase().includes(query) ||
            charger.protocol.toLowerCase().includes(query) ||
            node.node.toLowerCase().includes(query)
          );
        });
        return { ...node, chargers };
      });
    const visibleSet = new Set(visibleNodes.map((n) => n.node));
    const rosterLinks = data.rosterLinks.filter(
      (link) => visibleSet.has(link.from) && visibleSet.has(link.to),
    );
    return { ...data, nodes: visibleNodes, rosterLinks };
  }, [data, selectedNode, search, activeOnly]);

  const layout = useMemo(
    () => (filteredGraph ? layoutClusterGraph(filteredGraph) : null),
    [filteredGraph],
  );

  const localNode = data?.nodes.find((node) => node.local);
  const totalOnline =
    data?.nodes.reduce((sum, node) => sum + node.chargers.length, 0) ?? 0;
  const totalRecentTraffic =
    data?.nodes.reduce((sum, node) => sum + node.recentMessages, 0) ?? 0;
  const totalRosterTraffic =
    data?.rosterLinks.reduce((sum, link) => sum + link.recentMessages, 0) ?? 0;

  const flatChargers = useMemo(() => {
    if (!filteredGraph) return [];
    return filteredGraph.nodes.flatMap((node) =>
      node.chargers.map((charger) => ({
        node: node.node,
        local: node.local,
        charger,
      })),
    );
  }, [filteredGraph]);

  return (
    <>
      <PageHeading
        title="Cluster graph"
        description="Nodes, connected chargers, and message traffic across the cluster."
      >
        <Refresh onClick={resource.refresh} />
        <Export name="cluster-graph" data={data} />
      </PageHeading>

      <Feedback {...resource} retry={resource.refresh} />

      {localNode?.duplicateNodeName && (
        <div className="error-banner" role="alert">
          <span>
            Another board uses the node name &ldquo;{localNode.node}&rdquo;, so
            these boards do not list each other&apos;s chargers. Give each board
            its own cluster.nodeName.
          </span>
        </div>
      )}

      {data?.clustered && localNode && !localNode.listening && (
        <div className="action-banner info" role="status">
          Waiting for the server&apos;s cluster adapter. Connect an adapter to
          discover peer nodes and roster traffic.
        </div>
      )}

      {data && !data.clustered && (
        <div className="action-banner info" role="status">
          Single-node mode. Pass <code>cluster</code> to{" "}
          <code>createBoard()</code> to connect multiple nodes and see roster
          channel traffic.
        </div>
      )}

      {data && (
        <>
          <div className="cluster-kpi-grid">
            <div className="overview-kpi-card">
              <div className="overview-kpi-card-header">
                <div className="overview-kpi-card-title">
                  <IconServer size={16} />
                  <span>Active nodes</span>
                </div>
                <Status tone={data.clustered ? "mint" : "neutral"}>
                  {data.clustered ? "Clustered" : "Single node"}
                </Status>
              </div>
              <div className="overview-kpi-card-body">
                <span className="overview-kpi-card-value">
                  {data.nodes.length}
                </span>
                <span className="overview-kpi-card-unit">
                  {data.nodes.length === 1 ? "board" : "boards"}
                </span>
              </div>
              <div className="overview-kpi-card-footer">
                <span>This board: {data.localNode}</span>
              </div>
            </div>

            <div className="overview-kpi-card">
              <div className="overview-kpi-card-header">
                <div className="overview-kpi-card-title">
                  <IconPlug size={16} />
                  <span>Connected chargers</span>
                </div>
              </div>
              <div className="overview-kpi-card-body">
                <span className="overview-kpi-card-value">{totalOnline}</span>
                <span className="overview-kpi-card-unit">online</span>
              </div>
              <div className="overview-kpi-card-footer">
                <span>
                  {data.offlineChargers > 0
                    ? `${plural(data.offlineChargers, "offline charger")} in local store`
                    : "All known chargers online"}
                </span>
              </div>
            </div>

            <div className="overview-kpi-card">
              <div className="overview-kpi-card-header">
                <div className="overview-kpi-card-title">
                  <IconActivity size={16} />
                  <span>Charger traffic</span>
                </div>
                <span className="telemetry-kpi-tag">60s window</span>
              </div>
              <div className="overview-kpi-card-body">
                <span className="overview-kpi-card-value">
                  {totalRecentTraffic}
                </span>
                <span className="overview-kpi-card-unit">messages</span>
              </div>
              <div className="overview-kpi-card-footer">
                <span>Between chargers and owning nodes</span>
              </div>
            </div>

            <div className="overview-kpi-card">
              <div className="overview-kpi-card-header">
                <div className="overview-kpi-card-title">
                  <IconRoute size={16} />
                  <span>Roster channel</span>
                </div>
                <span className="telemetry-kpi-tag">
                  {data.rosterLinks.length}{" "}
                  {data.rosterLinks.length === 1 ? "link" : "links"}
                </span>
              </div>
              <div className="overview-kpi-card-body">
                <span className="overview-kpi-card-value">
                  {data.clustered ? totalRosterTraffic : "—"}
                </span>
                <span className="overview-kpi-card-unit">
                  {data.clustered ? "messages" : "disabled"}
                </span>
              </div>
              <div className="overview-kpi-card-footer">
                <span>ocpp-ws-board:roster announcements</span>
              </div>
            </div>
          </div>

          <div className="cluster-toolbar">
            <div className="segmented" role="group" aria-label="Filter by node">
              <button
                type="button"
                aria-pressed={selectedNode === "all"}
                onClick={() => setSelectedNode("all")}
              >
                All nodes ({data.nodes.length})
              </button>
              {data.nodes.map((node) => (
                <button
                  key={node.node}
                  type="button"
                  aria-pressed={selectedNode === node.node}
                  onClick={() =>
                    setSelectedNode((prev) =>
                      prev === node.node ? "all" : node.node,
                    )
                  }
                >
                  {node.node} ({node.chargers.length})
                </button>
              ))}
            </div>

            <div className="cluster-toolbar-right">
              <Search
                value={search}
                onChange={setSearch}
                placeholder="Search chargers or nodes..."
              />
              <label className="cluster-active-toggle">
                <input
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(event) => setActiveOnly(event.target.checked)}
                />
                <span>Active traffic only</span>
              </label>
            </div>
          </div>

          {layout && filteredGraph && (
            <section className="cluster-graph-card">
              <div className="cluster-graph-header">
                <div>
                  <h2>Topology &amp; live traffic</h2>
                  <p className="muted">
                    Click a node to focus it, or select a charger to open its
                    detail view.
                  </p>
                </div>
                <div className="cluster-legend" aria-label="Graph legend">
                  <span className="cluster-legend-item">
                    <span className="cluster-legend-swatch is-traffic" />
                    Charger traffic
                  </span>
                  <span className="cluster-legend-item">
                    <span className="cluster-legend-swatch is-error" />
                    Error frames
                  </span>
                  {data.clustered && (
                    <span className="cluster-legend-item">
                      <span className="cluster-legend-swatch is-roster" />
                      Roster channel
                    </span>
                  )}
                  <span className="cluster-legend-item">
                    <span className="cluster-legend-swatch is-idle" />
                    Idle link
                  </span>
                  {reducedMotion && (
                    <span className="telemetry-kpi-tag">
                      Static lines (reduced motion)
                    </span>
                  )}
                </div>
              </div>

              <div className="cluster-graph-scroll">
                <svg
                  className="cluster-graph-svg"
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  role="img"
                  aria-label="Cluster topology graph showing server nodes, connected chargers, and traffic beams"
                  data-motion={reducedMotion ? "reduced" : "animated"}
                >
                  {/* Roster links between boards */}
                  {layout.rosterEdges.map((edge) => {
                    const active = edge.beamDurationSec !== null;
                    return (
                      <g
                        key={`roster-${edge.link.from}-${edge.link.to}`}
                        data-roster-edge={`${edge.link.from}->${edge.link.to}`}
                      >
                        <path
                          d={edge.path}
                          className="cluster-edge-base is-roster"
                        />
                        {active && (
                          <path
                            d={edge.path}
                            className={`cluster-beam is-roster ${reducedMotion ? "is-static" : ""}`}
                            data-beam={reducedMotion ? "static" : "active"}
                            style={
                              reducedMotion
                                ? undefined
                                : {
                                    animationDuration: `${edge.beamDurationSec}s`,
                                  }
                            }
                          />
                        )}
                        <g
                          transform={`translate(${edge.labelX}, ${edge.labelY})`}
                        >
                          <rect
                            x={-56}
                            y={-11}
                            width={112}
                            height={22}
                            rx={11}
                            className="cluster-roster-pill"
                          />
                          <text
                            textAnchor="middle"
                            dominantBaseline="central"
                            className="cluster-roster-pill-text"
                          >
                            {edge.link.recentMessages > 0
                              ? `roster · ${edge.link.recentMessages}/60s`
                              : "roster · idle"}
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {/* Charger-to-node links */}
                  {layout.chargers.map((item) => {
                    const active = item.beamDurationSec !== null;
                    const beamTone = item.hasErrors ? "is-error" : "is-traffic";
                    return (
                      <g
                        key={`edge-${item.nodeName}-${item.data.identity}`}
                        data-charger-edge={item.data.identity}
                        data-node={item.nodeName}
                      >
                        <path d={item.edgePath} className="cluster-edge-base" />
                        {active && (
                          <path
                            d={item.edgePath}
                            className={`cluster-beam ${beamTone} ${reducedMotion ? "is-static" : ""}`}
                            data-beam={reducedMotion ? "static" : "active"}
                            style={
                              reducedMotion
                                ? undefined
                                : {
                                    animationDuration: `${item.beamDurationSec}s`,
                                  }
                            }
                          />
                        )}
                      </g>
                    );
                  })}

                  {/* Node cards */}
                  {layout.nodes.map((node) => {
                    const selected = selectedNode === node.data.node;
                    return (
                      <g
                        key={`node-${node.data.node}`}
                        className="cluster-svg-node-group"
                        data-cluster-node={node.data.node}
                        role="button"
                        tabIndex={0}
                        aria-label={`Node ${node.data.node}, ${plural(node.data.chargers.length, "charger")}, ${node.data.recentMessages} messages in 60s`}
                        onClick={() =>
                          setSelectedNode((prev) =>
                            prev === node.data.node ? "all" : node.data.node,
                          )
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelectedNode((prev) =>
                              prev === node.data.node ? "all" : node.data.node,
                            );
                          }
                        }}
                      >
                        <rect
                          x={node.x}
                          y={node.y}
                          width={node.width}
                          height={node.height}
                          rx={12}
                          className={`cluster-node-rect ${node.data.local ? "is-local" : ""} ${selected ? "is-selected" : ""}`}
                        />
                        <circle
                          cx={node.x + 18}
                          cy={node.y + 24}
                          r={4.5}
                          className={
                            node.data.duplicateNodeName
                              ? "cluster-dot is-error"
                              : node.data.listening || !data.clustered
                                ? "cluster-dot is-online"
                                : "cluster-dot is-idle"
                          }
                        />
                        <text
                          x={node.x + 30}
                          y={node.y + 24}
                          dominantBaseline="central"
                          className="cluster-node-title"
                        >
                          {truncateText(node.data.node, 18)}
                        </text>
                        {node.data.local && (
                          <g
                            transform={`translate(${node.x + node.width - 74}, ${node.y + 13})`}
                          >
                            <rect
                              width={62}
                              height={20}
                              rx={6}
                              className="cluster-local-tag"
                            />
                            <text
                              x={31}
                              y={10}
                              textAnchor="middle"
                              dominantBaseline="central"
                              className="cluster-local-tag-text"
                            >
                              This board
                            </text>
                          </g>
                        )}
                        <text
                          x={node.x + 18}
                          y={node.y + 49}
                          dominantBaseline="central"
                          className="cluster-node-sub"
                        >
                          {plural(node.data.chargers.length, "charger")} ·{" "}
                          {node.data.recentMessages} msg/60s
                        </text>
                      </g>
                    );
                  })}

                  {/* Charger cards */}
                  {layout.chargers.map((item) => {
                    const active = item.beamDurationSec !== null;
                    return (
                      <g
                        key={`charger-${item.nodeName}-${item.data.identity}`}
                        className="cluster-svg-charger-group"
                        data-cluster-charger={item.data.identity}
                        role="link"
                        tabIndex={0}
                        aria-label={`Charger ${item.data.identity} on ${item.nodeName}, ${item.data.protocol}, ${chargerTrafficLabel(item.data)}`}
                        onClick={() =>
                          navigate(
                            `/connection/view/${encodeURIComponent(item.data.identity)}`,
                          )
                        }
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            navigate(
                              `/connection/view/${encodeURIComponent(item.data.identity)}`,
                            );
                          }
                        }}
                      >
                        <rect
                          x={item.x}
                          y={item.y}
                          width={item.width}
                          height={item.height}
                          rx={9}
                          className={`cluster-charger-rect ${active ? "is-active" : ""} ${item.hasErrors ? "is-error" : ""}`}
                        />
                        <circle
                          cx={item.x + 14}
                          cy={item.y + 18}
                          r={3.5}
                          className={
                            item.hasErrors
                              ? "cluster-dot is-error"
                              : active
                                ? "cluster-dot is-active"
                                : "cluster-dot is-online"
                          }
                        />
                        <text
                          x={item.x + 24}
                          y={item.y + 18}
                          dominantBaseline="central"
                          className="cluster-charger-title"
                        >
                          {truncateText(item.data.identity, 18)}
                        </text>
                        <text
                          x={item.x + 14}
                          y={item.y + 37}
                          dominantBaseline="central"
                          className="cluster-charger-sub"
                        >
                          {item.data.protocol || "unknown"} ·{" "}
                          {chargerTrafficLabel(item.data)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Overflow pills when a node has >24 chargers */}
                  {layout.overflows.map((badge) => (
                    <g key={`overflow-${badge.nodeName}`}>
                      <rect
                        x={badge.x}
                        y={badge.y}
                        width={badge.width}
                        height={24}
                        rx={12}
                        className="cluster-roster-pill"
                      />
                      <text
                        x={badge.x + badge.width / 2}
                        y={badge.y + 12}
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="cluster-roster-pill-text"
                      >
                        +{badge.hiddenCount} more in table below
                      </text>
                    </g>
                  ))}
                </svg>
              </div>
            </section>
          )}

          {/* Roster channel links summary */}
          {filteredGraph && filteredGraph.rosterLinks.length > 0 && (
            <section className="cluster-section">
              <div className="section-heading">
                <h2>Roster channel links</h2>
                <span className="text-xs text-muted-foreground">
                  Board-to-board presence and history traffic on{" "}
                  <code>ocpp-ws-board:roster</code>
                </span>
              </div>
              <div className="table-panel">
                <div className="table-scroll">
                  <table aria-label="Roster channel links">
                    <thead>
                      <tr>
                        <th>From</th>
                        <th>Peer node</th>
                        <th>Recent (60s)</th>
                        <th>Received total</th>
                        <th>Sent total</th>
                        <th>Last message</th>
                        <th>Last heard</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredGraph.rosterLinks.map((link) => (
                        <tr key={`${link.from}-${link.to}`}>
                          <td className="font-mono">{link.from}</td>
                          <td className="font-mono">{link.to}</td>
                          <td>{link.recentMessages}</td>
                          <td>{link.receivedTotal}</td>
                          <td>{link.sentTotal}</td>
                          <td className="font-mono">{link.lastType ?? "—"}</td>
                          <td>{time(link.lastSeen)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* Connected chargers breakdown */}
          <section className="cluster-section">
            <div className="section-heading">
              <h2>Connected chargers by node</h2>
              <span className="text-xs text-muted-foreground">
                {plural(flatChargers.length, "online charger")} shown
              </span>
            </div>

            {flatChargers.length === 0 ? (
              <Empty title="No matching chargers">
                {activeOnly || search || selectedNode !== "all"
                  ? "No online chargers match the current filter."
                  : "Chargers appear here once they connect to a node."}
              </Empty>
            ) : (
              <div className="table-panel">
                <div className="table-scroll">
                  <table aria-label="Connected chargers by node">
                    <thead>
                      <tr>
                        <th>Charger</th>
                        <th>Node</th>
                        <th>Protocol</th>
                        <th>60s traffic</th>
                        <th>In / Out</th>
                        <th>Errors (60s)</th>
                        <th>Total seen</th>
                        <th>Last frame</th>
                        {canOperate && (
                          <th className="actions-cell">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {flatChargers.map(({ node, local, charger }) => (
                        <tr key={`${node}-${charger.identity}`}>
                          <td>
                            <Link
                              to={`/connection/view/${encodeURIComponent(charger.identity)}`}
                              className="font-mono font-semibold hover:underline"
                            >
                              {charger.identity}
                            </Link>
                          </td>
                          <td>
                            <span className="node-label">
                              {node}
                              {local ? " (this board)" : ""}
                            </span>
                          </td>
                          <td className="protocol-label">
                            {charger.protocol || "—"}
                          </td>
                          <td>{charger.activity.recentMessages}</td>
                          <td>
                            {charger.activity.inbound} /{" "}
                            {charger.activity.outbound}
                          </td>
                          <td
                            className={
                              charger.activity.errors > 0
                                ? "text-rose"
                                : "muted"
                            }
                          >
                            {charger.activity.errors > 0 ? (
                              <span className="inline-flex items-center gap-1">
                                <IconAlertTriangle size={14} />
                                {charger.activity.errors}
                              </span>
                            ) : (
                              0
                            )}
                          </td>
                          <td>{charger.activity.totalMessages}</td>
                          <td>
                            {charger.activity.lastMessageAt
                              ? time(charger.activity.lastMessageAt)
                              : "—"}
                          </td>
                          {canOperate && (
                            <td className="actions-cell">
                              <Link
                                className="action-btn"
                                title={`Send command to ${charger.identity}`}
                                aria-label={`Send command to ${charger.identity}`}
                                to={`/commands?identity=${encodeURIComponent(charger.identity)}`}
                              >
                                <IconTerminal2 size={16} />
                              </Link>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}
