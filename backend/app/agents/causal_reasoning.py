"""Agent 4: Causal Reasoning Agent.

Reconstructs the temporal incident timeline from actual timestamps, constructs
a NetworkX causal dependency graph strictly from retrieved topology & evidence,
distinguishes proven causation from correlation, identifies the earliest supported
root trigger vs downstream impact, and builds the Evidence Provenance Graph.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Set

import networkx as nx

from app.agents.state import InvestigationState


def _extract_component(ev: Dict[str, Any]) -> str:
    raw = ev.get("raw_excerpt", {})
    if isinstance(raw, dict):
        for key in ("service", "component", "entity", "dataset", "principal"):
            if raw.get(key):
                return str(raw[key])
    return str(ev.get("source_system", "platform"))


def _is_noop_config(ev: Dict[str, Any]) -> bool:
    """Detect configuration records where old_value equals new_value (no effective change)."""
    if ev.get("source_type") != "configs":
        return False
    raw = ev.get("raw_excerpt", {})
    if not isinstance(raw, dict):
        return False
    if "old_value" not in raw or "new_value" not in raw:
        return False
    old_v = raw.get("old_value")
    new_v = raw.get("new_value")
    if old_v == new_v:
        return True
    if old_v is not None and new_v is not None:
        return str(old_v).strip().lower() == str(new_v).strip().lower()
    return False


def _classify_event_type(ev: Dict[str, Any]) -> str:
    stype = ev.get("source_type", "")
    raw = ev.get("raw_excerpt", {})
    level = str(raw.get("level", "")).upper() if isinstance(raw, dict) else ""
    if stype == "configs" and _is_noop_config(ev):
        return "no_op"
    if stype in {"schemas", "configs", "commits"}:
        return "change"
    if stype == "auth_audit":
        outcome = str(raw.get("outcome", "")).upper() if isinstance(raw, dict) else ""
        return "error" if "DEN" in outcome or "FAIL" in outcome else "change"
    if stype == "metrics":
        return "anomaly"
    if stype == "data_quality":
        return "propagation"
    if stype == "logs":
        if level in {"ERROR", "CRITICAL"}:
            return "error"
        if level in {"WARN", "WARNING"}:
            return "anomaly"
        return "alert"
    if stype == "tickets":
        return "alert"
    return "observation"


def _parse_ts_sort_key(ts: str) -> str:
    return ts or "9999-99-99T99:99:99Z"


def run_causal_reasoning(state: InvestigationState) -> Dict[str, Any]:
    """Execute Agent 4: Timeline reconstruction, NetworkX causal DAG, and provenance graph."""
    evidence_items = state.get("evidence_items", [])
    hypotheses = state.get("hypotheses", [])
    winner_id = state.get("winning_hypothesis_id")
    events = list(state.get("events", []))
    seq_event = state.get("next_event_seq", 1)

    winner = next((h for h in hypotheses if h["hypothesis_id"] == winner_id), hypotheses[0] if hypotheses else None)
    winning_ev_ids: Set[str] = set(winner.get("supporting_evidence_ids", [])) if winner else set()
    winning_category = winner.get("category", "unknown") if winner else "unknown"

    # 1. Reconstruct chronological timeline strictly from actual evidence timestamps
    timeline_candidates = [e for e in evidence_items if e.get("source_type") != "topology" and e.get("timestamp")]
    timeline_candidates.sort(key=lambda e: _parse_ts_sort_key(e.get("timestamp", "")))

    timeline: List[Dict[str, Any]] = []
    origin_ev_id: str | None = None
    origin_component: str | None = None

    # Find earliest supporting change or direct failure event
    for ev in timeline_candidates:
        if ev["evidence_id"] in winning_ev_ids and _classify_event_type(ev) in {"change", "error", "propagation"}:
            origin_ev_id = ev["evidence_id"]
            origin_component = _extract_component(ev)
            break

    if not origin_ev_id:
        for ev in timeline_candidates:
            if ev["evidence_id"] in winning_ev_ids:
                origin_ev_id = ev["evidence_id"]
                origin_component = _extract_component(ev)
                break

    for idx, ev in enumerate(timeline_candidates, start=1):
        ev_type = _classify_event_type(ev)
        comp = _extract_component(ev)
        is_noop = ev_type == "no_op"
        is_origin = (not is_noop) and ev["evidence_id"] == origin_ev_id
        if is_noop:
            causal_role = "irrelevant_change"
        elif is_origin and winning_category != "false_positive_alert":
            causal_role = "root_trigger"
        elif winning_category == "false_positive_alert":
            causal_role = "baseline_noise"
        elif ev["evidence_id"] in winning_ev_ids and ev_type in {"error", "propagation"}:
            causal_role = "intermediate_effect" if idx < len(timeline_candidates) else "downstream_impact"
        elif ev_type in {"anomaly", "alert"}:
            causal_role = "alert_symptom"
        elif ev_type == "change":
            causal_role = "correlated_change"
        else:
            causal_role = "downstream_impact" if ev_type in {"error", "propagation"} else "observation"

        title = ev.get("title", "")
        description = ev.get("summary", "")
        if is_noop:
            title = f"[NO-OP] {title}"
            description = f"{description} (Ignored as causal trigger: old_value equals new_value.)"

        timeline.append(
            {
                "event_id": f"TL-{idx:03d}",
                "timestamp": ev.get("timestamp", ""),
                "component": comp,
                "event_type": ev_type,
                "title": title,
                "description": description,
                "evidence_ids": [ev["evidence_id"]],
                "is_origin_candidate": is_origin and winning_category != "false_positive_alert",
                "causal_role": causal_role,
            }
        )

    # 2. Build NetworkX Causal Dependency Graph strictly from retrieved topology & evidence
    topo_ev = next((e for e in evidence_items if e.get("source_type") == "topology"), None)
    topo_data = topo_ev.get("raw_excerpt", {}) if topo_ev else {}
    topo_nodes = topo_data.get("nodes", [])
    topo_edges = topo_data.get("edges", [])

    nx_graph = nx.DiGraph()
    node_meta_map: Dict[str, Dict[str, Any]] = {}

    for n in topo_nodes:
        nid = str(n["id"])
        nx_graph.add_node(nid, label=n.get("label", nid), node_type=n.get("type", "service"))
        node_meta_map[nid] = dict(n)

    for e in topo_edges:
        src = str(e["source"])
        tgt = str(e["target"])
        if src not in nx_graph:
            nx_graph.add_node(src, label=src, node_type="service")
            node_meta_map[src] = {"id": src, "label": src, "type": "service"}
        if tgt not in nx_graph:
            nx_graph.add_node(tgt, label=tgt, node_type="service")
            node_meta_map[tgt] = {"id": tgt, "label": tgt, "type": "service"}
        nx_graph.add_edge(src, tgt, relation=e.get("relation", "depends_on"))

    # Collect evidence per component
    comp_evidence: Dict[str, List[str]] = {}
    comp_has_issue: Set[str] = set()
    for ev in evidence_items:
        if ev.get("source_type") in {"topology", "tickets"}:
            continue
        comp = _extract_component(ev)
        # Match loosely to topology node IDs if exact match missing
        matched_node = comp
        if comp not in nx_graph:
            for nid in nx_graph.nodes:
                if nid.lower() in comp.lower() or comp.lower() in nid.lower():
                    matched_node = nid
                    break
        if _is_noop_config(ev):
            comp_evidence.setdefault(matched_node, []).append(ev["evidence_id"])
            continue
        comp_evidence.setdefault(matched_node, []).append(ev["evidence_id"])
        if ev["evidence_id"] in winning_ev_ids and winning_category != "false_positive_alert":
            comp_has_issue.add(matched_node)
        elif ev.get("source_type") == "logs" and str(ev.get("raw_excerpt", {}).get("level", "")).upper() in {"ERROR", "CRITICAL"}:
            comp_has_issue.add(matched_node)

    # Identify matched origin node inside topology
    matched_origin: str | None = None
    if origin_component and winning_category != "false_positive_alert":
        if origin_component in nx_graph:
            matched_origin = origin_component
        else:
            for nid in nx_graph.nodes:
                if nid.lower() in origin_component.lower() or origin_component.lower() in nid.lower():
                    matched_origin = nid
                    break
        if matched_origin is None and comp_has_issue:
            matched_origin = next(iter(comp_has_issue))

    # Trace causal ancestors/descendants using NetworkX
    downstream_impact: Set[str] = set()
    if matched_origin and matched_origin in nx_graph:
        # If any upstream ancestor also shows winning evidence, prefer earliest upstream ancestor
        ancestors = nx.ancestors(nx_graph, matched_origin)
        evidence_backed_ancestors = [a for a in ancestors if a in comp_has_issue]
        if evidence_backed_ancestors:
            # Choose ancestor with minimal in-degree / earliest topological rank
            topo_order = list(nx.topological_sort(nx_graph)) if nx.is_directed_acyclic_graph(nx_graph) else list(nx_graph.nodes)
            rank = {n: i for i, n in enumerate(topo_order)}
            matched_origin = min(evidence_backed_ancestors, key=lambda n: rank.get(n, 999))
        downstream_impact = nx.descendants(nx_graph, matched_origin)

    affected_components: List[str] = []
    if winning_category != "false_positive_alert":
        if matched_origin:
            affected_components.append(matched_origin)
        for node in sorted(downstream_impact | comp_has_issue):
            if node not in affected_components and node in nx_graph:
                affected_components.append(node)
        if not affected_components:
            affected_components = sorted(comp_evidence.keys())[:3]

    # Build serialized causal graph payload for React Flow
    causal_nodes: List[Dict[str, Any]] = []
    for nid in nx_graph.nodes:
        meta = node_meta_map.get(nid, {})
        if winning_category == "false_positive_alert":
            status = "healthy"
        elif nid == matched_origin:
            status = "origin"
        elif nid in downstream_impact and nid in comp_has_issue:
            status = "affected"
        elif nid in downstream_impact:
            status = "degraded"
        elif nid in comp_has_issue:
            status = "affected"
        else:
            status = "healthy"

        causal_nodes.append(
            {
                "id": nid,
                "label": meta.get("label", nid),
                "node_type": meta.get("type", "service"),
                "status": status,
                "metadata": {
                    "tier": meta.get("tier", "core"),
                    "evidence_ids": comp_evidence.get(nid, []),
                    "is_origin": nid == matched_origin and winning_category != "false_positive_alert",
                },
            }
        )

    causal_edges: List[Dict[str, Any]] = []
    for idx, (src, tgt, attrs) in enumerate(nx_graph.edges(data=True), start=1):
        in_propagation_path = (
            winning_category != "false_positive_alert"
            and matched_origin is not None
            and (src == matched_origin or src in downstream_impact)
            and tgt in downstream_impact
        )
        edge_ev = list(dict.fromkeys(comp_evidence.get(src, []) + comp_evidence.get(tgt, [])))
        causal_edges.append(
            {
                "id": f"CE-{idx:03d}",
                "source": src,
                "target": tgt,
                "label": "propagates failure" if in_propagation_path else attrs.get("relation", "depends_on"),
                "edge_type": "propagates_to" if in_propagation_path else "depends_on",
                "proven": bool(in_propagation_path and edge_ev) or bool(topo_ev),
                "evidence_ids": edge_ev[:6],
                "weight": 2.0 if in_propagation_path else 1.0,
            }
        )

    causal_graph = {
        "nodes": causal_nodes,
        "edges": causal_edges,
        "summary": {
            "total_services": len(causal_nodes),
            "total_dependencies": len(causal_edges),
            "root_origin": matched_origin if winning_category != "false_positive_alert" else None,
            "downstream_count": len(downstream_impact) if winning_category != "false_positive_alert" else 0,
            "is_dag": nx.is_directed_acyclic_graph(nx_graph) if len(nx_graph) > 0 else True,
            "causation_vs_correlation": (
                "No causal failure propagation detected; metrics and logs reflect baseline healthy behavior."
                if winning_category == "false_positive_alert"
                else (
                    f"Earliest supported trigger traced to '{matched_origin}' with temporal precedence "
                    f"over {len(downstream_impact)} downstream dependent service(s)."
                    if matched_origin
                    else "Topology insufficient to prove single origin; showing evidence-backed correlations."
                )
            ),
        },
    }

    # 3. Build Evidence Provenance Graph (Evidence -> Hypothesis -> Diagnosis Claim)
    prov_nodes: List[Dict[str, Any]] = []
    prov_edges: List[Dict[str, Any]] = []
    added_nodes: Set[str] = set()

    def add_pnode(nid: str, label: str, ntype: str, status: str, meta: Dict[str, Any]) -> None:
        if nid not in added_nodes:
            added_nodes.add(nid)
            prov_nodes.append({"id": nid, "label": label, "node_type": ntype, "status": status, "metadata": meta})

    ev_map = {e["evidence_id"]: e for e in evidence_items}
    root_claim_id = "CLAIM-ROOT"
    add_pnode(
        root_claim_id,
        winner["title"] if winner else "Undetermined",
        "claim",
        "healthy" if winning_category == "false_positive_alert" else "origin",
        {"category": winning_category, "score": winner["score"] if winner else 0.0},
    )

    edge_idx = 1
    for h in hypotheses[:4]:
        hid = h["hypothesis_id"]
        h_status = "origin" if winner and hid == winner["hypothesis_id"] else ("degraded" if h["status"] == "weak_alternative" else "healthy")
        add_pnode(
            hid,
            f"{h['title']} ({h['score']:.2f})",
            "hypothesis",
            h_status,
            {"status": h["status"], "category": h["category"], "score": h["score"]},
        )
        edge_label = (
            "selected"
            if (winner and hid == winner["hypothesis_id"])
            else ("unresolved alt" if h["status"] == "unresolved" else ("weak alt" if h["status"] == "weak_alternative" else "rejected (contradicted)"))
        )
        prov_edges.append(
            {
                "id": f"PE-{edge_idx:03d}",
                "source": hid,
                "target": root_claim_id,
                "label": edge_label,
                "edge_type": "verifies" if (winner and hid == winner["hypothesis_id"]) else "correlated_with",
                "proven": bool(winner and hid == winner["hypothesis_id"]),
                "evidence_ids": h.get("supporting_evidence_ids", [])[:5],
                "weight": 2.0 if (winner and hid == winner["hypothesis_id"]) else 1.0,
            }
        )
        edge_idx += 1

        for eid in h.get("supporting_evidence_ids", [])[:5]:
            ev = ev_map.get(eid)
            if not ev:
                continue
            add_pnode(
                eid,
                f"{eid}: {ev['source_type']}",
                "evidence",
                "affected",
                {"title": ev["title"], "reliability": ev["reliability_score"], "timestamp": ev["timestamp"]},
            )
            prov_edges.append(
                {
                    "id": f"PE-{edge_idx:03d}",
                    "source": eid,
                    "target": hid,
                    "label": "supports",
                    "edge_type": "supports",
                    "proven": True,
                    "evidence_ids": [eid],
                    "weight": 1.5,
                }
            )
            edge_idx += 1

        for eid in h.get("contradicting_evidence_ids", [])[:3]:
            ev = ev_map.get(eid)
            if not ev:
                continue
            add_pnode(
                eid,
                f"{eid}: {ev['source_type']}",
                "evidence",
                "degraded",
                {"title": ev["title"], "reliability": ev["reliability_score"], "timestamp": ev["timestamp"]},
            )
            prov_edges.append(
                {
                    "id": f"PE-{edge_idx:03d}",
                    "source": eid,
                    "target": hid,
                    "label": "contradicts",
                    "edge_type": "contradicts",
                    "proven": True,
                    "evidence_ids": [eid],
                    "weight": 1.2,
                }
            )
            edge_idx += 1

    provenance_graph = {
        "nodes": prov_nodes,
        "edges": prov_edges,
        "summary": {
            "evidence_nodes": sum(1 for n in prov_nodes if n["node_type"] == "evidence"),
            "hypothesis_nodes": sum(1 for n in prov_nodes if n["node_type"] == "hypothesis"),
            "provenance_links": len(prov_edges),
        },
    }

    summary_msg = causal_graph["summary"]["causation_vs_correlation"] + (
        f" Reconstructed timeline with {len(timeline)} timestamped event(s) and "
        f"{provenance_graph['summary']['provenance_links']} evidence provenance link(s)."
    )

    events.append(
        {
            "seq": seq_event,
            "agent_name": "Causal Reasoning Agent",
            "phase": "causal_analysis",
            "action": "Timeline reconstruction & NetworkX causal graph analysis",
            "summary": summary_msg,
            "status": "completed",
            "tool_calls": [],
            "evidence_ids": list(winning_ev_ids)[:8],
            "metadata": {
                "root_origin": matched_origin,
                "affected_components": affected_components,
                "timeline_events": len(timeline),
                "provenance_links": provenance_graph["summary"]["provenance_links"],
            },
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
    )

    return {
        "timeline": timeline,
        "causal_graph": causal_graph,
        "provenance_graph": provenance_graph,
        "affected_components": affected_components,
        "root_origin_component": matched_origin,
        "events": events,
        "next_event_seq": seq_event + 1,
    }
