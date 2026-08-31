import { useState, useEffect } from 'react';
import { X, User, Phone, Car, MapPin, Briefcase, CreditCard, AlertTriangle, ExternalLink, ChevronDown, ChevronUp, Star } from 'lucide-react';
import { fetchNodeDetails, fetchNodeEvidence, fetchBulkEdgeEvidence } from '../api';

const TYPE_ICONS = { PERSON: User, PHONE: Phone, VEHICLE: Car, LOCATION: MapPin, CASE: Briefcase, ACCOUNT: CreditCard };
const TYPE_BADGE = { PERSON: 'badge-person', PHONE: 'badge-phone', VEHICLE: 'badge-vehicle', LOCATION: 'badge-location', CASE: 'badge-case', ACCOUNT: 'badge-account' };

export default function Sidebar({ selectedNode, selectedEdge, onClose, onShowEvidence }) {
  const [nodeDetails, setNodeDetails] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [edgeEvidence, setEdgeEvidence] = useState(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (selectedNode) {
      setLoading(true);
      setEdgeEvidence(null);
      Promise.all([
        fetchNodeDetails(selectedNode.id),
        fetchNodeEvidence(selectedNode.id),
      ]).then(([detRes, evRes]) => {
        setNodeDetails(detRes.data);
        setEvidence(evRes.data);
      }).catch(() => {}).finally(() => setLoading(false));
    } else {
      setNodeDetails(null);
      setEvidence(null);
    }
  }, [selectedNode]);

  useEffect(() => {
    if (selectedEdge && selectedEdge.relationship_ids?.length) {
      fetchBulkEdgeEvidence(selectedEdge.relationship_ids)
        .then(r => setEdgeEvidence(r.data))
        .catch(() => {});
    } else {
      setEdgeEvidence(null);
    }
  }, [selectedEdge]);

  if (!selectedNode && !selectedEdge) return null;

  const Icon = selectedNode ? (TYPE_ICONS[selectedNode.entity_type] || User) : ExternalLink;
  const badgeClass = selectedNode ? (TYPE_BADGE[selectedNode.entity_type] || 'badge-person') : '';

  return (
    <div className="w-96 glass border-l border-indigo-500/20 overflow-y-auto">
      {/* Header */}
      <div className="sticky top-0 glass p-4 border-b border-indigo-500/10 z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Icon className="w-5 h-5 text-indigo-400" />
            <h2 className="font-semibold text-sm">
              {selectedNode ? 'Entity Inspector' : 'Edge Evidence'}
            </h2>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-aiio-700 rounded">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Node details */}
        {selectedNode && (
          <>
            {/* Identity */}
            <div className="glass-card p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${badgeClass}`}>
                  {selectedNode.entity_type}
                </span>
                {selectedNode.is_bridge && (
                  <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-orange-500/20 text-orange-400 border border-orange-500/30 bridge-pulse">
                    ⚡ Bridge Node
                  </span>
                )}
              </div>
              <p className="text-lg font-bold text-white">{selectedNode.value}</p>
              {selectedNode.merged_aliases?.length > 0 && (
                <p className="text-xs text-amber-400 mt-1">
                  Also known as: {selectedNode.merged_aliases.join(', ')}
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 mt-3 text-xs">
                <div className="bg-aiio-800 rounded-lg p-2 text-center">
                  <p className="text-aiio-400">Connections</p>
                  <p className="text-lg font-bold text-white">{selectedNode.degree}</p>
                </div>
                <div className="bg-aiio-800 rounded-lg p-2 text-center">
                  <p className="text-aiio-400">Betweenness</p>
                  <p className="text-lg font-bold text-cyan-400">{selectedNode.betweenness}</p>
                </div>
              </div>
            </div>

            {/* Priority Score */}
            {selectedNode.priority_score !== undefined && (
              <div className="glass-card p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-aiio-400 flex items-center gap-1">
                    <Star className="w-3 h-3" /> Investigation Priority Score
                  </h3>
                  <span className="text-xs text-aiio-500 italic">Not a guilt score</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <div className="w-full h-2 bg-aiio-800 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${selectedNode.priority_score * 100}%`,
                          background: selectedNode.priority_score > 0.5
                            ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
                            : selectedNode.priority_score > 0.25
                            ? 'linear-gradient(90deg, #10b981, #f59e0b)'
                            : 'linear-gradient(90deg, #06b6d4, #10b981)',
                        }}
                      />
                    </div>
                  </div>
                  <span className="text-xl font-bold text-white">
                    {(selectedNode.priority_score * 100).toFixed(0)}
                  </span>
                </div>

                {/* Why? Breakdown */}
                <button
                  onClick={() => setShowBreakdown(!showBreakdown)}
                  className="flex items-center gap-1 mt-2 text-xs text-indigo-400 hover:text-indigo-300"
                >
                  {showBreakdown ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  Why this score?
                </button>

                {showBreakdown && selectedNode.priority_breakdown && (
                  <div className="mt-2 space-y-2">
                    {selectedNode.priority_breakdown.map((item, i) => (
                      <div key={i} className="bg-aiio-800 rounded-lg p-2">
                        <div className="flex justify-between items-center">
                          <span className="text-xs font-medium text-aiio-200">{item.component}</span>
                          <span className="text-xs text-indigo-400">{(item.contribution * 100).toFixed(1)}%</span>
                        </div>
                        <p className="text-[10px] text-aiio-400 mt-0.5">{item.explanation}</p>
                        <div className="w-full h-1 bg-aiio-700 rounded-full mt-1">
                          <div className="h-full bg-indigo-500 rounded-full" style={{ width: `${item.contribution / 0.3 * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Connections list */}
            {nodeDetails?.neighbors && (
              <div className="glass-card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-aiio-400 mb-2">
                  Direct Connections ({nodeDetails.neighbors.length})
                </h3>
                <div className="space-y-1 max-h-48 overflow-y-auto">
                  {nodeDetails.neighbors.map((n, i) => {
                    const NIcon = TYPE_ICONS[n.entity_type] || User;
                    return (
                      <div key={i} className="flex items-center gap-2 p-2 rounded-lg hover:bg-aiio-800 text-xs">
                        <NIcon className="w-3.5 h-3.5 text-aiio-400" />
                        <span className="flex-1 text-aiio-200 truncate">{n.value}</span>
                        <span className="text-[10px] text-aiio-500">{n.relationship_types.join(', ')}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Evidence Trace */}
            {evidence?.source_records && (
              <div className="glass-card p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-aiio-400 mb-2">
                  📎 Evidence Trace ({evidence.source_records.length} sources)
                </h3>
                <div className="space-y-2">
                  {evidence.source_records.map((sr, i) => (
                    <button
                      key={i}
                      onClick={() => onShowEvidence(sr)}
                      className="w-full text-left evidence-highlight hover:bg-indigo-500/10 transition-colors"
                    >
                      <p className="text-xs font-medium text-indigo-300">{sr.source_file}</p>
                      <p className="text-[10px] text-aiio-400">
                        {sr.source_type} · Line {sr.record_index}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {/* Edge evidence */}
        {selectedEdge && edgeEvidence && (
          <div className="glass-card p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-aiio-400 mb-2">
              Edge Evidence ({edgeEvidence.length} records)
            </h3>
            <div className="space-y-2">
              {edgeEvidence.map((ev, i) => (
                <button
                  key={i}
                  onClick={() => onShowEvidence(ev.source_record)}
                  className="w-full text-left evidence-highlight hover:bg-indigo-500/10"
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-xs text-indigo-300">{ev.entity_a?.value}</span>
                    <span className="text-[10px] text-aiio-500">→ {ev.relationship?.relationship_type} →</span>
                    <span className="text-xs text-indigo-300">{ev.entity_b?.value}</span>
                  </div>
                  <p className="text-[10px] text-aiio-400">
                    {ev.source_record?.source_file} · Line {ev.source_record?.record_index}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
