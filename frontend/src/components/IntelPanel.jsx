import { useState, useEffect } from 'react';
import { AlertTriangle, GitCommit, Search, ShieldAlert, DollarSign, ExternalLink, ArrowRight } from 'lucide-react';
import { fetchBridges, fetchCrossCase, fetchGaps, fetchFinancialAnomalies } from '../api';

export default function IntelPanel({ onShowEvidence }) {
  const [activeTab, setActiveTab] = useState('bridges');
  const [bridges, setBridges] = useState([]);
  const [crossCase, setCrossCase] = useState([]);
  const [gaps, setGaps] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadIntel();
  }, []);

  const loadIntel = async () => {
    setLoading(true);
    try {
      const [bRes, cRes, gRes, aRes] = await Promise.all([
        fetchBridges(),
        fetchCrossCase(),
        fetchGaps(),
        fetchFinancialAnomalies(),
      ]);
      setBridges(bRes.data.bridges || []);
      setCrossCase(cRes.data.cross_case_connections || []);
      setGaps(gRes.data.gaps || []);
      setAnomalies(aRes.data.anomalies || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-400" /> Investigative Intelligence Center
        </h2>
        <p className="text-xs text-aiio-400 mt-1">
          Automated structural network detection: hidden bridges, cross-case links, information gaps, and financial anomalies.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-aiio-700 gap-4 text-xs font-semibold">
        <button
          onClick={() => setActiveTab('bridges')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'bridges' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          <GitCommit className="w-4 h-4 text-orange-400" /> Hidden Bridges ({bridges.length})
        </button>

        <button
          onClick={() => setActiveTab('cross-case')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'cross-case' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          <Search className="w-4 h-4 text-cyan-400" /> Cross-Case Connections ({crossCase.length})
        </button>

        <button
          onClick={() => setActiveTab('gaps')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'gaps' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          <ShieldAlert className="w-4 h-4 text-red-400" /> Investigation Gaps ({gaps.length})
        </button>

        <button
          onClick={() => setActiveTab('financial')}
          className={`pb-2 flex items-center gap-1.5 ${
            activeTab === 'financial' ? 'text-indigo-400 border-b-2 border-indigo-500' : 'text-aiio-400 hover:text-aiio-200'
          }`}
        >
          <DollarSign className="w-4 h-4 text-emerald-400" /> Financial Anomalies ({anomalies.length})
        </button>
      </div>

      {/* Hidden Bridges */}
      {activeTab === 'bridges' && (
        <div className="space-y-4">
          {bridges.map((b, i) => (
            <div key={i} className="glass-card p-5 border border-orange-500/30">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-orange-500/20 text-orange-300 border border-orange-500/30 bridge-pulse">
                    ⚡ Hidden Bridge Node
                  </span>
                  <span className="text-base font-bold text-white">{b.value}</span>
                  <span className="text-xs text-aiio-400 font-mono">({b.entity_type})</span>
                </div>
                <span className="text-xs font-mono text-cyan-400 font-bold">
                  Betweenness: {b.betweenness_centrality}
                </span>
              </div>
              <p className="text-xs text-aiio-300 bg-aiio-900/60 p-3 rounded-lg border border-aiio-800 leading-relaxed">
                {b.explanation}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Cross-case links */}
      {activeTab === 'cross-case' && (
        <div className="space-y-4">
          {crossCase.map((c, i) => (
            <div key={i} className="glass-card p-5 border border-cyan-500/30">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <span className="px-2.5 py-1 bg-purple-500/20 text-purple-300 rounded text-xs">{c.case_a}</span>
                  <ArrowRight className="w-4 h-4 text-aiio-500" />
                  <span className="px-2.5 py-1 bg-purple-500/20 text-purple-300 rounded text-xs">{c.case_b}</span>
                </div>
                <span className="text-xs text-aiio-400">{c.path_length} Hops Path</span>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto p-3 bg-aiio-900/60 rounded-lg border border-aiio-800 text-xs">
                {c.path.map((p, idx) => (
                  <div key={idx} className="flex items-center gap-2 shrink-0">
                    <span className={`px-2 py-1 rounded text-[11px] font-mono ${p.entity_type === 'CASE' ? 'bg-purple-900/50 text-purple-300' : 'bg-aiio-800 text-indigo-300'}`}>
                      {p.value} ({p.entity_type})
                    </span>
                    {idx < c.path.length - 1 && <span className="text-aiio-600">→</span>}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Investigation Gaps */}
      {activeTab === 'gaps' && (
        <div className="space-y-4">
          {gaps.map((g, i) => (
            <div key={i} className="glass-card p-5 border border-red-500/30">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-red-500/20 text-red-300">
                    {g.gap_type}
                  </span>
                  <span className="text-base font-bold text-white">{g.value}</span>
                </div>
                <span className="text-xs text-amber-400 font-bold">{g.degree} Unlinked Connections</span>
              </div>
              <p className="text-xs text-aiio-300">{g.description}</p>
            </div>
          ))}
        </div>
      )}

      {/* Financial Anomalies */}
      {activeTab === 'financial' && (
        <div className="space-y-4">
          {anomalies.map((a, i) => (
            <div key={i} className="glass-card p-5 border border-emerald-500/30">
              <div className="flex items-center justify-between mb-2">
                <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-emerald-500/20 text-emerald-300">
                  {a.type}
                </span>
                {a.amount && (
                  <span className="text-sm font-bold text-emerald-400">
                    ₹{a.amount.toLocaleString()}
                  </span>
                )}
              </div>
              <p className="text-xs text-aiio-300">{a.description}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
