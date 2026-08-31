import { useState, useEffect } from 'react';
import { BarChart3, Building2, Eye, Shield, Activity, RefreshCw } from 'lucide-react';
import { fetchCaseLeaderboard } from '../api';

export default function CaseLeaderboard({ currentAgency, showAllAgencies, onSelectCase }) {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('relationship_count'); // 'relationship_count' | 'max_priority_score'

  useEffect(() => {
    loadCases();
  }, [currentAgency, showAllAgencies]);

  const loadCases = async () => {
    setLoading(true);
    try {
      const agencyId = currentAgency ? currentAgency.id : null;
      const res = await fetchCaseLeaderboard(agencyId, showAllAgencies);
      setCases(res.data);
    } catch (err) {
      console.error("Failed to load case leaderboard:", err);
    } finally {
      setLoading(false);
    }
  };

  const sortedCases = [...cases].sort((a, b) => {
    if (sortBy === 'max_priority_score') {
      return (b.max_priority_score || 0) - (a.max_priority_score || 0);
    }
    return (b.relationship_count || 0) - (a.relationship_count || 0);
  });

  const maxVal = Math.max(
    1,
    ...sortedCases.map(c => sortBy === 'max_priority_score' ? (c.max_priority_score || 0) : (c.relationship_count || 0))
  );

  return (
    <div className="flex-1 p-6 overflow-y-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 glass-card p-5">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-400 uppercase tracking-wider mb-1">
            <BarChart3 className="w-4 h-4" /> Case Triage Engine
          </div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            Case Leaderboard & Triage
          </h2>
          <p className="text-xs text-aiio-400 mt-1">
            Ranked view of active cases by graph connections and Investigation Priority Scores. Click any case bar to launch its scoped local network view.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 bg-aiio-800/80 p-1 rounded-lg border border-aiio-700">
            <button
              onClick={() => setSortBy('relationship_count')}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                sortBy === 'relationship_count'
                  ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40'
                  : 'text-aiio-400 hover:text-aiio-200'
              }`}
            >
              By Link Count
            </button>
            <button
              onClick={() => setSortBy('max_priority_score')}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                sortBy === 'max_priority_score'
                  ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-500/40'
                  : 'text-aiio-400 hover:text-aiio-200'
              }`}
            >
              By Max Priority Score
            </button>
          </div>

          <button
            onClick={loadCases}
            className="p-2 rounded-lg bg-aiio-800 text-aiio-300 hover:text-white border border-aiio-700 transition-colors"
            title="Refresh Leaderboard"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Main Leaderboard List */}
      <div className="glass-card p-6 space-y-4">
        {loading ? (
          <div className="text-center py-12 text-aiio-400 text-sm flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" /> Loading case triage data...
          </div>
        ) : sortedCases.length === 0 ? (
          <div className="text-center py-12 text-aiio-400 text-sm">
            No active cases found for this station filter.
          </div>
        ) : (
          sortedCases.map((item, idx) => {
            const barVal = sortBy === 'max_priority_score' ? (item.max_priority_score || 0) : (item.relationship_count || 0);
            const barPercentage = Math.min(100, Math.max(8, (barVal / maxVal) * 100));

            return (
              <div
                key={item.id}
                onClick={() => onSelectCase(item)}
                className="group p-4 bg-aiio-800/50 hover:bg-aiio-800 border border-aiio-700/60 hover:border-indigo-500/50 rounded-xl transition-all cursor-pointer relative overflow-hidden"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 mb-3 relative z-10">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-indigo-500/20 text-indigo-300 text-xs font-bold flex items-center justify-center border border-indigo-500/30 shrink-0">
                      #{idx + 1}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold font-mono text-white group-hover:text-indigo-300 transition-colors">
                          {item.fir_number}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                          {item.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-aiio-400 mt-0.5">
                        <Building2 className="w-3.5 h-3.5 text-aiio-500" />
                        <span>{item.station}</span>
                        <span>•</span>
                        <span>Opened: {item.opened_date || 'N/A'}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 text-xs shrink-0">
                    <div className="text-right">
                      <span className="text-[10px] text-aiio-400 block uppercase">Links</span>
                      <span className="font-bold text-indigo-300 font-mono">{item.relationship_count}</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-aiio-400 block uppercase">Entities</span>
                      <span className="font-bold text-cyan-300 font-mono">{item.entity_count}</span>
                    </div>
                    <div className="text-right pl-2 border-l border-aiio-700">
                      <span className="text-[10px] text-aiio-400 block uppercase">Max Priority Score</span>
                      <span className="font-bold text-amber-400 font-mono text-sm">{item.max_priority_score} / 100</span>
                    </div>
                    <button className="px-3 py-1.5 rounded-lg bg-indigo-600/30 group-hover:bg-indigo-600 text-indigo-200 group-hover:text-white border border-indigo-500/40 text-xs font-medium flex items-center gap-1.5 transition-all">
                      <Eye className="w-3.5 h-3.5" /> Scoped Graph
                    </button>
                  </div>
                </div>

                {/* Progress Bar representation */}
                <div className="w-full bg-aiio-900/80 rounded-full h-3 overflow-hidden p-0.5 border border-aiio-700/50">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 via-cyan-500 to-amber-400 transition-all duration-500"
                    style={{ width: `${barPercentage}%` }}
                  />
                </div>

                {/* Inline score why breakdown if available */}
                {item.max_priority_breakdown && (
                  <div className="mt-2 text-[11px] text-aiio-400 flex items-center gap-2 font-mono">
                    <Activity className="w-3 h-3 text-amber-400 shrink-0" />
                    <span>
                      Highest risk driver: {item.max_priority_breakdown.join(' | ')}
                    </span>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
