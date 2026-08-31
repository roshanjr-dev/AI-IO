import { useState, useEffect } from 'react';
import { Users, Check, X, RefreshCw, Sparkles, ShieldAlert, ArrowRight, RotateCcw, History } from 'lucide-react';
import { fetchPendingAliases, fetchAllAliases, confirmAlias, rejectAlias, reverseAlias, evaluateAliases } from '../api';

export default function AliasPanel({ onUpdate }) {
  const [pendingMatches, setPendingMatches] = useState([]);
  const [allMatches, setAllMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [evaluating, setEvaluating] = useState(false);
  const [activeTab, setActiveTab] = useState('pending');
  const [selectedAuditHistory, setSelectedAuditHistory] = useState(null);

  useEffect(() => {
    loadAliases();
  }, []);

  const loadAliases = async () => {
    setLoading(true);
    try {
      const [pRes, aRes] = await Promise.all([
        fetchPendingAliases(),
        fetchAllAliases(),
      ]);
      setPendingMatches(pRes.data);
      setAllMatches(aRes.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (id) => {
    try {
      await confirmAlias(id, 'Inspector R. Sharma');
      loadAliases();
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleReject = async (id) => {
    try {
      await rejectAlias(id, 'Inspector R. Sharma');
      loadAliases();
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleReverse = async (id) => {
    try {
      await reverseAlias(id, 'Inspector R. Sharma');
      loadAliases();
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
    }
  };

  const handleRunEvaluation = async () => {
    setEvaluating(true);
    try {
      await evaluateAliases();
      loadAliases();
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error(err);
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-400" /> Reversible Alias Resolution & Audit Logging
          </h2>
          <p className="text-xs text-aiio-400 mt-1">
            Entities matched using name similarity + corroborated identifiers. All confirm, reject, and reverse decisions are audited.
          </p>
        </div>

        <button
          onClick={handleRunEvaluation}
          disabled={evaluating}
          className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 shadow-lg shadow-indigo-600/30 transition-all"
        >
          <Sparkles className={`w-4 h-4 ${evaluating ? 'animate-spin' : ''}`} />
          {evaluating ? 'Evaluating...' : 'Run Alias Discovery Engine'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-aiio-700 gap-4 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('pending')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'pending'
              ? 'text-indigo-400 border-b-2 border-indigo-500'
              : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          Pending Review ({pendingMatches.length})
        </button>
        <button
          onClick={() => setActiveTab('all')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'all'
              ? 'text-indigo-400 border-b-2 border-indigo-500'
              : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          All Evaluated Matches ({allMatches.length})
        </button>
      </div>

      {/* Content */}
      <div className="space-y-4">
        {loading ? (
          <div className="text-center py-12 text-aiio-500 flex items-center justify-center gap-2 text-xs">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" /> Loading alias candidates...
          </div>
        ) : (activeTab === 'pending' ? pendingMatches : allMatches).length === 0 ? (
          <div className="text-center py-12 glass-card">
            <ShieldAlert className="w-8 h-8 text-aiio-500 mx-auto mb-2" />
            <p className="text-sm font-semibold text-aiio-300">No alias candidates found</p>
            <p className="text-xs text-aiio-500 mt-1">
              Run the discovery engine above to search for matching person entities.
            </p>
          </div>
        ) : (
          (activeTab === 'pending' ? pendingMatches : allMatches).map((m) => (
            <div
              key={m.id}
              className="glass-card p-5 border border-indigo-500/20 flex flex-col space-y-3"
            >
              <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                {/* Pair view */}
                <div className="flex items-center gap-4 flex-1">
                  <div className="bg-aiio-800/80 p-3 rounded-lg border border-aiio-700 flex-1">
                    <span className="text-[10px] text-aiio-500 block uppercase font-mono">Entity A (ID #{m.entity_a_id})</span>
                    <span className="text-sm font-bold text-white">{m.entity_a?.value || 'Unknown'}</span>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className="px-2 py-1 bg-indigo-500/20 text-indigo-300 rounded text-xs font-mono font-bold">
                      {(m.similarity_score * 100).toFixed(0)}% Name Sim
                    </div>
                    <ArrowRight className="w-4 h-4 text-aiio-500 my-1" />
                  </div>

                  <div className="bg-aiio-800/80 p-3 rounded-lg border border-aiio-700 flex-1">
                    <span className="text-[10px] text-aiio-500 block uppercase font-mono">Entity B (ID #{m.entity_b_id})</span>
                    <span className="text-sm font-bold text-white">{m.entity_b?.value || 'Unknown'}</span>
                  </div>
                </div>

                {/* Corroboration info */}
                <div className="text-xs bg-aiio-900/60 p-3 rounded-lg border border-aiio-800 min-w-[220px]">
                  <span className="text-[10px] text-aiio-400 uppercase font-semibold block mb-1">
                    Corroborating Evidence
                  </span>
                  <span className="text-amber-300 font-mono block truncate">
                    {m.shared_identifier || 'None recorded'}
                  </span>
                </div>

                {/* Actions */}
                {m.status === 'PENDING' ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleConfirm(m.id)}
                      className="px-3 py-2 bg-emerald-600/80 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-emerald-600/20"
                    >
                      <Check className="w-4 h-4" /> Confirm & Merge
                    </button>
                    <button
                      onClick={() => handleReject(m.id)}
                      className="px-3 py-2 bg-red-600/80 hover:bg-red-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-md shadow-red-600/20"
                    >
                      <X className="w-4 h-4" /> Reject
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider ${
                        m.status === 'CONFIRMED'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-red-500/20 text-red-300 border border-red-500/30'
                      }`}
                    >
                      {m.status}
                    </span>
                    <button
                      onClick={() => handleReverse(m.id)}
                      className="px-3 py-1.5 bg-aiio-800 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all"
                      title="Reverse decision back to pending review"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reverse Decision
                    </button>
                  </div>
                )}
              </div>

              {/* Audit Trail toggle & history list */}
              {m.review_history && m.review_history.length > 0 && (
                <div className="pt-2 border-t border-aiio-800">
                  <button
                    onClick={() => setSelectedAuditHistory(selectedAuditHistory === m.id ? null : m.id)}
                    className="text-[11px] text-aiio-400 hover:text-indigo-300 flex items-center gap-1 font-mono transition-colors"
                  >
                    <History className="w-3 h-3 text-indigo-400" />
                    <span>Audit Trail ({m.review_history.length} log entries)</span>
                  </button>

                  {selectedAuditHistory === m.id && (
                    <div className="mt-2 p-2 bg-aiio-900/80 rounded-lg border border-aiio-800 space-y-1 font-mono text-[10px]">
                      {m.review_history.map((log) => (
                        <div key={log.id} className="flex items-center justify-between text-aiio-300 border-b border-aiio-800/60 pb-1">
                          <span className="font-bold text-indigo-300">{log.action}</span>
                          <span>By: {log.performed_by}</span>
                          <span className="text-aiio-500">{new Date(log.performed_at).toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

