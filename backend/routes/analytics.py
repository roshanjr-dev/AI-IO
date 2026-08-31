"""
AI-IO — Analytics Blueprint
Hidden bridges, cross-case paths, investigation gaps, financial anomalies.
"""
from flask import Blueprint, jsonify
from models import Entity, Relationship, AliasMatch, SourceRecord
from extensions import db

from graph_engine import (
    build_graph, compute_centrality, find_hidden_bridges,
    find_cross_case_paths, find_investigation_gaps, detect_financial_anomalies,
)
import csv, os

analytics_bp = Blueprint('analytics', __name__)


def _load_graph():
    entities = [e.to_dict() for e in Entity.query.all()]
    relationships = [r.to_dict() for r in Relationship.query.all()]
    alias_matches = [a.to_dict() for a in AliasMatch.query.filter_by(status='CONFIRMED').all()]
    G, merge_map = build_graph(entities, relationships, alias_matches)
    return G, merge_map, entities, relationships


@analytics_bp.route('/bridges', methods=['GET'])
def hidden_bridges():
    G, _, _, _ = _load_graph()
    betweenness, _ = compute_centrality(G)
    bridges = find_hidden_bridges(G, betweenness, top_n=10)
    return jsonify({'bridges': bridges})


@analytics_bp.route('/cross-case', methods=['GET'])
def cross_case():
    G, _, _, _ = _load_graph()
    paths = find_cross_case_paths(G, max_hops=3)
    return jsonify({'cross_case_connections': paths})


@analytics_bp.route('/gaps', methods=['GET'])
def investigation_gaps():
    G, _, entities, _ = _load_graph()
    entities_by_type = {}
    for e in entities:
        t = e['entity_type']
        if t not in entities_by_type:
            entities_by_type[t] = []
        entities_by_type[t].append(e)
    gaps = find_investigation_gaps(G, entities_by_type)
    return jsonify({'gaps': gaps})


@analytics_bp.route('/financial', methods=['GET'])
def financial_anomalies():
    """Detect financial anomalies from transaction source records."""
    txn_records = SourceRecord.query.filter_by(source_type='TRANSACTION').all()
    transactions = []
    for sr in txn_records:
        parts = {}
        for item in sr.raw_content.split(', '):
            if ': ' in item:
                k, v = item.split(': ', 1)
                parts[k.strip()] = v.strip()
        transactions.append(parts)
    
    G, _, _, _ = _load_graph()
    anomalies = detect_financial_anomalies(transactions, G)
    return jsonify({'anomalies': anomalies})


@analytics_bp.route('/summary', methods=['GET'])
def summary():
    """Dashboard summary statistics."""
    G, _, entities, relationships = _load_graph()
    betweenness, degree_cent = compute_centrality(G)
    bridges = find_hidden_bridges(G, betweenness, top_n=5)
    gaps = find_investigation_gaps(G, {})
    pending_aliases = AliasMatch.query.filter_by(status='PENDING').count()
    
    return jsonify({
        'total_entities': len(entities),
        'total_relationships': len(relationships),
        'graph_nodes': len(G.nodes()),
        'graph_edges': len(G.edges()),
        'hidden_bridges': len(bridges),
        'investigation_gaps': len(gaps),
        'pending_aliases': pending_aliases,
        'entity_breakdown': {},
    })
